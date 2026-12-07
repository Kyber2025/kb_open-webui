"""Deleting a user ends the plan, the seat and the keys first. Real PostgreSQL, mocked account service."""
import logging
import unittest
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

from fastapi import Depends, HTTPException, status
from sqlalchemy import func, select

from test_subscription_payments import PaymentTests
from test_admin_user_link import lift
# Tables the deletion walks through. Loaded up front so each test's drop/create sees all of them,
# including the one the chat model only imports when it is first used.
import open_webui.models.chats  # noqa: F401
import open_webui.models.groups  # noqa: F401
import open_webui.models.shared_chats  # noqa: F401
from open_webui.constants import ERROR_MESSAGES
from open_webui.internal.db import Base, engine, get_async_db
from open_webui.models.auths import Auth, Auths
from open_webui.models.commerce import CommerceTransaction, ResellerAccount
from open_webui.models.kyber_accounts import UserKyberAccount
from open_webui.models.reseller_invites import ResellerCustomer, ResellerInvite, ResellerRegistration
from open_webui.models.subscription_changes import SubscriptionChange
from open_webui.models.subscriptions import UserSubscription
from open_webui.models.users import ApiKey, User, Users
from open_webui.utils import account_removal, claude_allocation as allocation, subscription

SIDE_TABLES = (User, Auth, UserKyberAccount, ResellerCustomer, ApiKey)


class UserDeletionTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        await PaymentTests.asyncSetUp(self)  # tiers, 'checkout-user' linked to the gateway account 'gateway-test'
        self.admin = SimpleNamespace(id='admin-user', role='admin', email='admin@test.invalid')
        async with get_async_db() as db:
            db.add(User(id=self.admin.id, email=self.admin.email, name='Admin', role='admin',
                created_at=1, updated_at=1, last_active_at=1))
            customer = await db.get(User, self.user.id)
            customer.created_at = customer.updated_at = customer.last_active_at = self.now
            db.add(Auth(id=self.user.id, email='checkout@test.invalid', password='not-a-real-hash', active=True))
            db.add(ResellerInvite(id='invite-1', name='Agent', token='t' * 40, short_code='short-1', enabled=True, created_at=self.now))
            db.add(ResellerCustomer(user_id=self.user.id, invite_id='invite-1', created_at=self.now))
            db.add(ResellerRegistration(email='checkout@test.invalid', invite_id='invite-1', created_at=self.now))
            db.add(ApiKey(id='key_' + self.user.id, user_id=self.user.id, key='sk-chat-test', created_at=self.now, updated_at=self.now))
            await db.commit()
        # The account service as this feature sees it: desktop keys, plus the seat calls PaymentTests already answers.
        self.events = []
        self.keys = [{'id': 'live-key', 'revokedAt': None}, {'id': 'old-key', 'revokedAt': '2026-11-01T00:00:00Z'}]
        self.key_list_status = self.revoke_status = 200
        self.key_list_code = 'user_not_found'
        self.commit_status = 200
        async def gateway(request, method, path, payload=None):
            if method == 'GET' and path == '/internal/users/gateway-test/desktop-keys':
                self.events.append('list-keys')
                return self.key_list_status, ({'keys': [dict(key) for key in self.keys]} if self.key_list_status == 200
                    else {'code': self.key_list_code})
            if method == 'POST' and path.startswith('/internal/users/gateway-test/desktop-keys/') and path.endswith('/revoke'):
                key_id = path.split('/')[-2]
                self.events.append(('revoke', key_id, payload))
                if self.revoke_status == 200:
                    next(key for key in self.keys if key['id'] == key_id)['revokedAt'] = 'now'
                return self.revoke_status, {'ok': self.revoke_status == 200}
            raise AssertionError('unexpected account service call ' + method + ' ' + path)
        seats = allocation._internal_request
        async def seat_service(request, method, path, payload=None):
            if path.endswith('/commit'):
                self.events.append(('commit', payload['tier'], payload['userId']))
                if self.commit_status != 200:
                    return self.commit_status, {}
            return await seats(request, method, path, payload)
        async def caps(request, user_id):
            self.events.append(('free-caps', user_id))
            return self.caps_ok
        self.caps_ok = True
        self.disconnect = AsyncMock()
        mine = [patch.object(account_removal, '_gateway', gateway), patch.object(allocation, '_internal_request', seat_service),
            patch.object(subscription, 'sync_user_rate_limits_to_kyber', caps),
            # Never import open_webui.config here: loading it empties the checkout's static directory.
            patch.object(account_removal, '_account_service_configured', lambda: True)]
        for p in mine:
            p.start()
        self.patches.extend(mine)
        self.route = lift('routers/users.py', {'delete_user_by_id'}, dict(
            Depends=Depends, get_admin_user=lambda: None, get_async_session=lambda: None, HTTPException=HTTPException,
            status=status, ERROR_MESSAGES=ERROR_MESSAGES, log=logging.getLogger('test'), Users=Users, Auths=Auths,
            disconnect_user_sessions=self.disconnect, end_entitlements=account_removal.end_entitlements,
            forget_account=account_removal.forget_account))

    async def asyncTearDown(self):
        await PaymentTests.asyncTearDown(self)
        # Leave the shared disposable database empty: the other suites do not know the chat tables
        # and could not drop their own tables from under them.
        Base.metadata.drop_all(engine)

    async def delete(self, user_id=None, actor=None):
        async with get_async_db() as db:
            return await self.route.delete_user_by_id(request=self.request, user_id=user_id or self.user.id,
                user=actor or self.admin, db=db)

    async def refused(self, code, user_id=None):
        with self.assertRaises(HTTPException) as caught:
            await self.delete(user_id)
        self.assertEqual(caught.exception.status_code, code, caught.exception.detail)
        return caught.exception.detail

    async def rows(self, user_id=None):
        """Which side tables still hold a row for the account."""
        user_id = user_id or self.user.id
        async with get_async_db() as db:
            return [table.__tablename__ for table in SIDE_TABLES if (await db.execute(select(func.count()).select_from(table)
                .where((table.id if table in (User, Auth) else table.user_id) == user_id))).scalar()]

    async def plan(self, user_id=None):
        async with get_async_db() as db:
            return [(s.tier_id, s.status) for s in (await db.execute(select(UserSubscription)
                .where(UserSubscription.user_id == (user_id or self.user.id)).order_by(UserSubscription.created_at))).scalars()]

    async def open_plan(self):
        await subscription.change_subscription(self.request, self.user.id, 'ultra', operation_id='admin:open-ultra', duration_days=30)
        self.events.clear()

    async def test_delete_ends_the_plan_the_seat_and_the_keys_before_any_row_goes(self):
        await self.open_plan()
        self.assertTrue(await self.delete())
        # In this order: confirm the account service answers, release the seat, drop the caps, revoke the live key.
        self.assertEqual(self.events, ['list-keys', ('commit', 'free', 'gateway-test'), ('free-caps', self.user.id),
            ('revoke', 'live-key', {'actorId': self.admin.id})])
        self.assertEqual(await self.plan(), [('ultra', 'cancelled')])
        self.assertEqual(await self.rows(), [])
        self.disconnect.assert_awaited_once_with(self.user.id)
        async with get_async_db() as db:
            # Grant history and the e-mail's reseller reservation outlive the account; the administrator is untouched.
            self.assertEqual((await db.execute(select(func.count()).select_from(SubscriptionChange))).scalar(), 2)
            self.assertIsNotNone(await db.get(ResellerRegistration, 'checkout@test.invalid'))
            self.assertIsNotNone(await db.get(User, self.admin.id))
            self.assertFalse((await db.execute(select(SubscriptionChange.synced))).scalars().all().count(False))

    async def test_nothing_is_deleted_until_the_account_service_confirms_each_step(self):
        await self.open_plan()
        everything = ['user', 'auth', 'user_kyber_account', 'reseller_customer', 'api_key']
        # It does not answer at all: the plan is not even touched.
        self.key_list_status = 502
        self.assertIn('没有被删除', await self.refused(503))
        self.assertEqual((await self.plan(), await self.rows(), self.events), ([('ultra', 'active')], everything, ['list-keys']))
        # A 404 that is not "no such account" (a missing route, say) proves nothing either.
        self.key_list_status, self.key_list_code = 404, None
        await self.refused(503)
        self.assertEqual((await self.plan(), await self.rows()), ([('ultra', 'active')], everything))
        self.key_list_status, self.key_list_code = 200, 'user_not_found'
        self.events.clear()
        # It refuses the release: the cancellation is kept as a pending change, the account stays.
        self.commit_status = 503
        await self.refused(503)
        self.assertEqual((await self.plan(), await self.rows()), ([('ultra', 'cancelled')], everything))
        # Still failing on a retry, now from the pending change alone.
        self.events.clear()
        await self.refused(503)
        self.assertEqual(self.events, ['list-keys', ('commit', 'free', 'gateway-test')])
        self.commit_status = 200
        # The caps do not land.
        self.caps_ok = False
        self.assertIn('免费档额度', await self.refused(503))
        self.assertEqual(await self.rows(), everything)
        self.caps_ok = True
        # A key cannot be revoked.
        self.revoke_status = 500
        self.assertIn('桌面 Key', await self.refused(503))
        self.assertEqual(await self.rows(), everything)
        self.disconnect.assert_not_awaited()
        self.revoke_status = 200
        self.events.clear()
        self.assertTrue(await self.delete())
        # Already released and confirmed, so only the caps and the key are repeated.
        self.assertEqual(self.events, ['list-keys', ('free-caps', self.user.id), ('revoke', 'live-key', {'actorId': self.admin.id})])
        self.assertEqual(await self.rows(), [])

    async def test_a_reseller_or_an_open_order_blocks_the_delete(self):
        await self.open_plan()
        async with get_async_db() as db:
            db.add(ResellerAccount(user_id=self.user.id, invite_id='invite-1', enabled=False, created_by=self.admin.id,
                created_at=self.now, updated_at=self.now))
            await db.commit()
        self.assertIn('代理商', await self.refused(409))
        async with get_async_db() as db:
            await db.delete(await db.get(ResellerAccount, self.user.id))
            db.add(CommerceTransaction(id='kvs-open_56', source='subscription', user_id=self.user.id, tier_id='pro', quantity=1,
                status='PENDING', fulfilled=False, created_at=self.now, updated_at=self.now))
            db.add(CommerceTransaction(id='kvs-done_56', source='subscription', user_id=self.user.id, tier_id='pro', quantity=1,
                status='PAID', fulfilled=True, created_at=self.now, updated_at=self.now))
            await db.commit()
        self.assertIn('kvs-open_56', await self.refused(409))
        async with get_async_db() as db:
            (await db.get(CommerceTransaction, 'kvs-open_56')).status = 'PAID_REQUIRES_ADMIN'
            await db.commit()
        self.assertIn('kvs-open_56', await self.refused(409))
        self.assertEqual((await self.plan(), self.events, len(await self.rows())), ([('ultra', 'active')], [], 5))
        async with get_async_db() as db:
            (await db.get(CommerceTransaction, 'kvs-open_56')).status = 'EXPIRED'
            await db.commit()
        self.assertTrue(await self.delete())
        async with get_async_db() as db:
            # Finished orders are the payment record and stay.
            self.assertEqual((await db.execute(select(func.count()).select_from(CommerceTransaction))).scalar(), 2)

    async def test_without_an_account_at_the_service_the_plan_ends_locally(self):
        await self.open_plan()
        # The account was removed there first: nothing is left to release or revoke.
        self.key_list_status = 404
        self.assertTrue(await self.delete())
        self.assertEqual((self.events, await self.plan(), await self.rows()), (['list-keys'], [('ultra', 'cancelled')], []))
        # Never linked at all.
        async with get_async_db() as db:
            db.add(User(id='local-only', email='local@test.invalid', name='Local', role='user',
                created_at=self.now, updated_at=self.now, last_active_at=self.now))
            db.add(Auth(id='local-only', email='local@test.invalid', password='not-a-real-hash', active=True))
            db.add(UserSubscription(id='local-plan', user_id='local-only', tier_id='pro', status='active', started_at=self.now,
                expires_at=self.now + 86400, created_at=self.now, updated_at=self.now))
            await db.commit()
        self.events.clear()
        self.assertTrue(await self.delete('local-only'))
        self.assertEqual((self.events, await self.plan('local-only'), await self.rows('local-only')), ([], [('pro', 'cancelled')], []))

    async def test_leftovers_of_an_account_deleted_the_old_way_are_cleaned_by_the_same_call(self):
        await self.open_plan()
        async with get_async_db() as db:  # What the old delete left behind: no user, no auth, everything else.
            await db.delete(await db.get(User, self.user.id))
            await db.delete(await db.get(Auth, self.user.id))
            await db.commit()
        self.assertEqual(await self.rows(), ['user_kyber_account', 'reseller_customer', 'api_key'])
        self.assertTrue(await self.delete())
        self.assertEqual(self.events[:2], ['list-keys', ('commit', 'free', 'gateway-test')])
        self.assertEqual((await self.plan(), await self.rows()), ([('ultra', 'cancelled')], []))

    async def test_the_first_administrator_and_oneself_stay_protected(self):
        with self.assertRaises(HTTPException) as primary:
            await self.delete(self.admin.id, actor=SimpleNamespace(id=self.user.id))
        with self.assertRaises(HTTPException) as own:
            await self.delete(self.user.id, actor=SimpleNamespace(id=self.user.id))
        self.assertEqual((primary.exception.status_code, own.exception.status_code), (403, 403))
        self.assertEqual((self.events, len(await self.rows())), ([], 5))


if __name__ == '__main__':
    unittest.main()
