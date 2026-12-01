"""Signed USDT checkout. Durable intents precede external calls; only verified PAID grants access."""
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
import uuid
from datetime import datetime
from decimal import Decimal, InvalidOperation
from urllib.parse import quote, urlsplit

import aiohttp
from fastapi import HTTPException
from fastapi.responses import PlainTextResponse

log = logging.getLogger(__name__)
OPEN_STATUSES = ('CREATING', 'PENDING', 'EXPIRED_CHECKING', 'PAID', 'PAID_REQUIRES_ADMIN')
PAYMENT_IN_PROGRESS = ('PAID', 'PAID_REQUIRES_ADMIN', 'EXPIRED_CHECKING')
# Unpaid states a buyer may release early. CANCELLED frees the stock hold only: the issued
# address can still receive USDT, so the order stays reconcilable (see cancel_checkout).
CANCELLABLE = ('CREATING', 'PENDING', 'EXPIRED_CHECKING')
MAX_ORDER_SECONDS = 48 * 3600


class VerifiedMerchantError(HTTPException):
    """An authenticated remote error, distinguishable from transport failure."""



def credentials():
    app_id = os.getenv('SUBSCRIPTION_PAYMENT_APP_ID', '')
    secret = os.getenv('SUBSCRIPTION_PAYMENT_SECRET', '')
    if not app_id or not secret:
        raise HTTPException(503, 'USDT 收银暂不可用，请稍后再试')
    return app_id, secret


def signature(secret, *parts):
    return hmac.new(secret.encode(), '\n'.join(parts).encode(), hashlib.sha256).hexdigest()


def verify_signature(secret, kind, timestamp, nonce, body, provided):
    if not timestamp or not timestamp.isdigit() or abs(time.time() - int(timestamp)) > 300:
        raise HTTPException(502, '支付响应时间校验失败')
    expected = signature(secret, kind, timestamp, nonce, hashlib.sha256(body).hexdigest())
    if not isinstance(provided, str) or not hmac.compare_digest(expected, provided.lower()):
        raise HTTPException(502, '支付响应签名校验失败')


async def merchant_request(request, method, suffix, payload=None):
    app_id, secret = credentials()
    base = str(request.app.state.config.PAYMENT_SERVICE_URL).rstrip('/')
    url = base + '/payment/v2/' + suffix
    parts = urlsplit(url)
    if parts.scheme != 'https' or parts.hostname != 'payment.kividas.com':
        raise HTTPException(503, '支付服务地址配置无效')
    body = json.dumps(payload, separators=(',', ':'), ensure_ascii=False).encode() if payload is not None else b''
    timestamp, nonce = str(int(time.time())), secrets.token_hex(16)
    headers = {'Content-Type': 'application/json', 'X-App-Id': app_id, 'X-Timestamp': timestamp, 'X-Nonce': nonce,
               'X-Signature': signature(secret, method, parts.path, timestamp, nonce, hashlib.sha256(body).hexdigest())}
    async with aiohttp.ClientSession(timeout=aiohttp.ClientTimeout(total=25)) as session:
        async with session.request(method, url, data=body or None, headers=headers, allow_redirects=False) as response:
            raw = await response.read()
            verify_signature(secret, 'RESPONSE', response.headers.get('X-Timestamp', ''), nonce, raw, response.headers.get('X-Signature'))
            result = json.loads(raw)
            if response.status == 404 or result.get('code') == 404:
                raise VerifiedMerchantError(404, '支付平台未找到此订单')
            if response.status != 200 or result.get('code') != 200 or not isinstance(result.get('data'), dict):
                raise HTTPException(502, '支付服务暂时无法处理订单，请稍后重试')
            return result['data']


def validate_order(order, data):
    if (data.get('orderId') != order.id or data.get('merchantOrderId') != order.logical_order_id
            or str(data.get('chainId')) != order.chain_id or data.get('token') != 'USDT'):
        raise HTTPException(502, '支付订单身份校验失败')
    try:
        if Decimal(str(data.get('amount'))) != Decimal(order.amount):
            raise ValueError('amount')
        if data.get('status') == 'PAID' and (Decimal(str(data.get('paidAmount'))) < Decimal(order.amount)
                or not data.get('txHash') or not (data.get('finalStatus') is True or data.get('final') is True)):
            raise ValueError('payment')
    except (InvalidOperation, ValueError, TypeError):
        raise HTTPException(502, '支付金额或到账状态校验失败')
    if data.get('status') not in ('PENDING', 'PAID', 'EXPIRED', 'FAILED'):
        raise HTTPException(502, '未知支付状态')
    address = data.get('address')
    if not isinstance(address, str) or not address or len(address) > 200:
        raise HTTPException(502, '无效收款地址')
    try:
        expires = int(datetime.fromisoformat(data['expiresAt'].replace('Z', '+00:00')).timestamp())
    except (ValueError, KeyError, TypeError):
        raise HTTPException(502, '无效订单到期时间')
    if expires > order.created_at + MAX_ORDER_SECONDS - 3600:
        raise HTTPException(502, '订单付款期限无效')
    return expires


async def purchase_capacity(request, user_id, kyber_user_id, db=None):
    from open_webui.internal.db import get_async_db
    from open_webui.utils.commerce_inventory import held_counts
    if db is None:
        async with get_async_db() as session:
            return await purchase_capacity(request, user_id, kyber_user_id, session)
    from open_webui.models.subscriptions import GiftCards, UserSubscriptions
    from open_webui.utils.claude_allocation import resource_call
    capacity = await resource_call(request, 'capacity', {'userId': kyber_user_id})
    issued = await GiftCards.available_counts_by_tier(db=db)
    holds = await held_counts(db)
    current = await UserSubscriptions.get_active_for_user(user_id, db=db)
    result = {}
    for tier_id, stock in capacity.items():
        remaining = max(0, stock['remaining'] - issued.get(tier_id, 0) - holds.get(tier_id, 0))
        # Same-tier renewal reuses the subscriber's seat. Keep the gateway's
        # permission check for pending switches and unavailable allocations.
        renewal = bool(current and current.tier_id == tier_id)
        result[tier_id] = {**stock, 'remaining': remaining,
            'can_purchase': bool(stock.get('can_purchase')) and (remaining > 0 or renewal)}
    return result


async def plans_with_capacity(request, user):
    from open_webui.models.subscriptions import SubscriptionTiers
    from open_webui.models.kyber_accounts import UserKyberAccounts
    tiers = await SubscriptionTiers.list_tiers(enabled_only=True)
    capacity = {}
    linked = False
    try:
        credentials()
        link = await UserKyberAccounts.get_by_user_id(user.id)
        linked = bool(link and link.kyber_user_id)
        # Unlinked local administrators can see stock, but cannot buy.
        capacity = await purchase_capacity(request, user.id,
            link.kyber_user_id if linked else 'unlinked-web:' + user.id)
    except Exception:
        log.warning('Subscription checkout capacity unavailable')
    return [{**tier.model_dump(), 'remaining': capacity.get(tier.id, {}).get('remaining'),
             'can_purchase': linked and bool(capacity.get(tier.id, {}).get('can_purchase')),
             'merchant_name': 'Kividas 订阅'} for tier in tiers]


async def create_checkout(request, user, tier_id, chain_id, *, renewal_id=None, expected_expiry=None):
    from sqlalchemy import select
    from open_webui.internal.db import get_async_db
    from open_webui.models.users import User
    from open_webui.models.subscriptions import SubscriptionOrder, SubscriptionTier
    from open_webui.models.kyber_accounts import UserKyberAccounts
    from open_webui.models.commerce import CommerceTransaction
    from open_webui.models.subscriptions import UserSubscriptions
    from open_webui.utils.commerce_inventory import hold_stock
    credentials()
    chains = {str(c['id']) for c in request.app.state.config.SUBSCRIPTION_CHAINS or []}
    if chain_id not in chains:
        raise HTTPException(400, '请选择支持的 USDT 网络')
    async with get_async_db() as db:
        await db.execute(select(User).where(User.id == user.id).with_for_update())
        tier = (await db.execute(select(SubscriptionTier).where(SubscriptionTier.id == tier_id).with_for_update())).scalar_one_or_none()
        if tier_id not in ('pro', 'ultra') or not tier or not tier.enabled or tier.price_usd <= 0:
            raise HTTPException(404, '此订阅档位已停用')
        now = int(time.time())
        current_amount = Decimal(str(tier.price_usd))
        current = await UserSubscriptions.get_active_for_user(user.id, db=db)
        if renewal_id and (not current or current.id != renewal_id or current.tier_id != tier_id or
                current.expires_at != expected_expiry):
            raise HTTPException(409, '当前订阅或到期时间已变更，请刷新后确认')
        orders = (await db.execute(select(SubscriptionOrder).where(SubscriptionOrder.user_id == user.id,
            SubscriptionOrder.tier_id == tier_id,
            SubscriptionOrder.status.in_(OPEN_STATUSES), SubscriptionOrder.activated == False)
            .order_by(SubscriptionOrder.created_at.desc()))).scalars().all()
        # Preserve payments being settled, even if the user selected another network.
        # Unpaid orders remain queryable, but old prices/expired intents never set a new quote.
        existing = next((order for order in orders if order.status in PAYMENT_IN_PROGRESS), None)
        if existing is None:
            existing = next((order for order in orders
                if order.chain_id == chain_id and order.status in ('CREATING', 'PENDING')
                and order.expires_at > now and Decimal(order.amount) == current_amount), None)
        if existing:
            if renewal_id:
                quote = await db.get(CommerceTransaction, existing.id)
                if not quote or quote.renewal_subscription_id != renewal_id:
                    raise HTTPException(409, '请先处理已有订阅订单')
            order_id = existing.id
        else:
            logical = 'kvs-' + uuid.uuid4().hex
            order_id = logical + '_' + chain_id
            link = await UserKyberAccounts.get_by_user_id(user.id)
            if not link or not link.kyber_user_id:
                raise HTTPException(409, '用户尚未关联平台账号，请联系管理员处理')
            capacity = await purchase_capacity(request, user.id, link.kyber_user_id, db=db)
            if not capacity.get(tier_id, {}).get('can_purchase'):
                raise HTTPException(409, '当前套餐暂无可购买名额')
            await hold_stock(request, db, order_id, user.id, tier_id,
                0 if current and current.tier_id == tier_id else 1, now+900)
            db.add(CommerceTransaction(id=order_id, source='subscription', logical_order_id=logical,
                user_id=user.id, tier_id=tier_id, tier_name=tier.name, quantity=1,
                renewal_subscription_id=renewal_id, duration_days=30 if renewal_id else tier.duration_days,
                unit_price=current_amount, amount=current_amount, chain_id=chain_id, status='CREATING', fulfilled=False, stock_backed=True,
                expires_at=now+900, created_at=now, updated_at=now))
            db.add(SubscriptionOrder(id=order_id, logical_order_id=logical, user_id=user.id, tier_id=tier_id,
                chain_id=chain_id, amount=format(current_amount, 'f'), address=None,
                status='CREATING', activated=False, expires_at=now + 900, created_at=now, updated_at=now))
            await db.commit()
    # A crash or timeout leaves the same durable intent for idempotent recovery.
    return await sync_checkout(request, user, order_id)


async def sync_checkout(request, user, order_id):
    from sqlalchemy import select
    from open_webui.internal.db import get_async_db
    from open_webui.models.subscriptions import SubscriptionOrder, SubscriptionTiers, SubscriptionOrders
    from open_webui.models.commerce import CommerceTransaction
    from open_webui.utils.claude_allocation import change_subscription, cancel_reservation, propagate
    from open_webui.utils.subscription import get_subscription_state, sync_user_rate_limits_to_kyber
    data = {}
    async with get_async_db() as db:
        order = (await db.execute(select(SubscriptionOrder).where(SubscriptionOrder.id == order_id).with_for_update())).scalar_one_or_none()
        if not order or order.user_id != user.id or not order.logical_order_id.startswith('kvs-'):
            raise HTTPException(404, 'Order not found')
        quote_row = await db.get(CommerceTransaction, order.id)
        duration = quote_row.duration_days if quote_row else None
        renewal_id = quote_row.renewal_subscription_id if quote_row else None
        cancelled = order.status == 'CANCELLED'
        if not order.activated and order.status in (*OPEN_STATUSES, 'EXPIRED', 'FAILED', 'CANCELLED') and order.status != 'PAID_REQUIRES_ADMIN':
            stalled = order.status == 'CREATING' and order.expires_at <= int(time.time())
            try:
                if order.status == 'CREATING' and not stalled:
                    data = await merchant_request(request, 'POST', 'create', {'orderId': order.logical_order_id,
                        'chainId': order.chain_id, 'amount': order.amount,
                        'expiresInSeconds': 900, 'notifyUrl': 'https://chat.kividas.com/api/v1/subscriptions/payment/notify'})
                else:
                    data = await merchant_request(request, 'GET', 'status/' + quote(order.id, safe=''))
            except VerifiedMerchantError:
                # Signed absence proves no address was issued. A cancelled intent simply stays cancelled.
                if not stalled and not cancelled: raise
                if not cancelled: order.status = 'FAILED'
            if data:
                expires = validate_order(order, data)
                order.address, order.expires_at = data['address'], expires
                # The buyer released a cancelled invoice. Only verified money may reopen it;
                # PENDING or EXPIRED from the payment platform must not undo the cancellation.
                if not cancelled or data['status'] == 'PAID':
                    order.status = 'EXPIRED_CHECKING' if data['status'] == 'EXPIRED' and not (data.get('finalStatus') is True or data.get('final') is True) else data['status']
                order.tx_hash = data.get('txHash')
            order.updated_at = int(time.time())
            await db.commit()
    from open_webui.utils.commerce_reports import record_subscription_order
    await record_subscription_order(order_id, data)
    order = await SubscriptionOrders.get(order_id)
    fulfilled = order.activated
    if order.status in ('PAID', 'PAID_REQUIRES_ADMIN'):
        fulfilled = False
        tier = await SubscriptionTiers.get_tier(order.tier_id)
        if not tier:
            raise HTTPException(409, '付款已确认，订阅开通待处理，请联系管理员')
        try:
            if not order.activated:
                # Only confirmed money may reserve a seat. A sold-out race keeps
                # the verified payment for administrator handling without granting access.
                await change_subscription(request, user.id, order.tier_id, duration_days=duration or tier.duration_days,
                    operation_id=order.logical_order_id, order_id=order.id)
            await propagate(request, order.logical_order_id)
            needs_sync = not renewal_id or getattr(request.app.state.config, 'ENABLE_KYBER_TOKEN_BILLING', False)
            if needs_sync and not await sync_user_rate_limits_to_kyber(request, user.id):
                raise HTTPException(503, '付款已确认，订阅正在同步，请稍后刷新')
            fulfilled = True
            if order.status == 'PAID_REQUIRES_ADMIN':
                await SubscriptionOrders.update_status(order.id, 'PAID')
        except HTTPException as exc:
            if exc.status_code not in (409, 503):
                raise
            if exc.status_code == 409:
                await SubscriptionOrders.update_status(order.id, 'PAID_REQUIRES_ADMIN')
            log.warning('Paid subscription requires %s: %s', 'administrator' if exc.status_code == 409 else 'sync retry', order.id)
        order = await SubscriptionOrders.get(order_id)
    elif order.status in ('EXPIRED', 'FAILED'):
        await cancel_reservation(request, user.id, order.logical_order_id)
        from sqlalchemy import delete
        from open_webui.models.commerce import CommerceHold
        async with get_async_db() as db:
            await db.execute(delete(CommerceHold).where(CommerceHold.id == order.id))
            await db.commit()
    await record_subscription_order(order_id, fulfilled=bool(order.activated and fulfilled))
    tier = await SubscriptionTiers.get_tier(order.tier_id)
    qr = data.get('qrCodeImage')
    if not isinstance(qr, str) or not qr.startswith('data:image/png;base64,') or len(qr) > 300000:
        qr = None
    return {'order_id': order.id, 'tier_id': order.tier_id, 'tier_name': tier.name if tier else '',
        'renewal_subscription_id': renewal_id, 'duration_days': duration,
        'merchant_name': 'Kividas 订阅', 'chain_id': order.chain_id, 'amount': order.amount,
        'address': order.address, 'qr_code_image': qr, 'status': order.status,
        'expires_at': order.expires_at, 'activated': order.activated and fulfilled, 'tx_hash': order.tx_hash,
        'subscription_state': await get_subscription_state(user.id, is_admin=user.role == 'admin')}


async def cancel_checkout(request, user, order_id):
    """Buyer-requested early release of an unpaid invoice, without waiting for the payment window.

    The issued address cannot be withdrawn and may still receive USDT. Cancelling therefore only
    frees the stock hold and lets the buyer place another order. The order remains reconcilable:
    money verified later is recorded and handed to an administrator, exactly like a payment that
    arrives after expiry. Money that has already arrived is never cancelled.
    """
    from sqlalchemy import select, delete
    from open_webui.internal.db import get_async_db
    from open_webui.models.users import User
    from open_webui.models.subscriptions import SubscriptionOrder
    from open_webui.models.commerce import CommerceHold, CommerceTransaction
    from open_webui.utils.claude_allocation import cancel_reservation
    paid = released = False
    async with get_async_db() as db:
        # Same lock order as create_checkout: the buyer row, then the order.
        await db.execute(select(User).where(User.id == user.id).with_for_update())
        order = (await db.execute(select(SubscriptionOrder).where(SubscriptionOrder.id == order_id).with_for_update())).scalar_one_or_none()
        if not order or order.user_id != user.id or not order.logical_order_id.startswith('kvs-'):
            raise HTTPException(404, 'Order not found')
        logical = order.logical_order_id
        if order.status != 'CANCELLED':
            if order.activated or order.status not in CANCELLABLE:
                raise HTTPException(409, '订单已到账或已结束，不能取消')
            data = None
            try:
                # Fresh signed evidence: a stale local PENDING must not cancel a paid invoice.
                data = await merchant_request(request, 'GET', 'status/' + quote(order.id, safe=''))
            except VerifiedMerchantError:
                if order.status != 'CREATING': raise  # Only an unissued intent may be absent.
            if data:
                validate_order(order, data)
                paid = data['status'] == 'PAID'
            if not paid:
                now = int(time.time())
                order.status, order.updated_at = 'CANCELLED', now
                await db.execute(delete(CommerceHold).where(CommerceHold.id == order.id))
                row = await db.get(CommerceTransaction, order.id)
                if row:
                    row.status, row.updated_at = 'CANCELLED', now
                    row.note = ((row.note or '') + f'\n用户于 {now} 取消未付款订单，库存预留已释放').strip()
                await db.commit()
                released = True
    if paid:
        # The payment won the race. Settle it instead of cancelling.
        await sync_checkout(request, user, order_id)
        raise HTTPException(409, '付款已到账，订单不能取消')
    if released:
        try:
            # Unpaid orders hold no gateway seat; this only clears a leftover reservation.
            await cancel_reservation(request, user.id, logical)
        except Exception:
            log.warning('Cancelled checkout reservation cleanup deferred: %s', order_id)
    return await sync_checkout(request, user, order_id)


async def latest_checkout(request, user, tier_id=None):
    from open_webui.models.subscriptions import SubscriptionOrders
    from open_webui.models.commerce import CommerceTransaction
    from open_webui.internal.db import get_async_db
    from sqlalchemy import select
    orders = await SubscriptionOrders.list_for_user(user.id)
    async with get_async_db() as db:
        unfinished = set((await db.execute(select(CommerceTransaction.id).where(
            CommerceTransaction.user_id == user.id, CommerceTransaction.source == 'subscription',
            CommerceTransaction.fulfilled.is_(False)))).scalars())
    candidates = [o for o in orders if o.logical_order_id.startswith('kvs-') and (not o.activated or o.id in unfinished) and o.status in OPEN_STATUSES
                  and (tier_id is None or o.tier_id == tier_id)]
    order = next((o for o in candidates if o.status in PAYMENT_IN_PROGRESS), candidates[0] if candidates else None)
    return await sync_checkout(request, user, order.id) if order else None


async def payment_notify(request):
    app_id, secret = credentials()
    raw = await request.body()
    if len(raw) > 50000 or request.headers.get('X-App-Id') != app_id:
        raise HTTPException(401, 'Invalid payment notification')
    try:
        verify_signature(secret, 'NOTIFY', request.headers.get('X-Timestamp', ''), request.headers.get('X-Nonce', ''), raw, request.headers.get('X-Signature'))
        payload = json.loads(raw)
    except Exception:
        raise HTTPException(401, 'Invalid payment notification')
    if not isinstance(payload, dict) or not isinstance(payload.get('data'), (dict, type(None))):
        raise HTTPException(401, 'Invalid payment notification')
    if payload.get('event') == 'PING':
        return PlainTextResponse('success')
    from open_webui.models.subscriptions import SubscriptionOrders
    from open_webui.models.users import Users
    order = await SubscriptionOrders.get((payload.get('data') or {}).get('orderId', ''))
    if not order or not order.logical_order_id.startswith('kvs-'):
        raise HTTPException(404, 'Order not found')
    user = await Users.get_user_by_id(order.user_id)
    if not user:
        raise HTTPException(404, 'User not found')
    # Fetch a fresh signed response; callback replay cannot manufacture paid status.
    if order.status != 'PAID_REQUIRES_ADMIN':
        await sync_checkout(request, user, order.id)
    return PlainTextResponse('success')
