"""What has to end, and what has to go, before an account's rows may be removed.

Removing only the user and auth rows used to leave a paid plan running: the account
service kept the seat and the desktop keys, the reseller kept counting the customer,
the user's uploads stayed in storage, and no administrator could reach any of it again.
Everything here either finishes or raises, and the caller deletes nothing after a raise.
"""
import asyncio
import logging
from urllib.parse import quote

from fastapi import HTTPException
from sqlalchemy import and_, delete, or_, select

from open_webui.internal.db import get_async_db
from open_webui.models.access_grants import AccessGrant
from open_webui.models.calendar import Calendar, CalendarEvent, CalendarEventAttendee
from open_webui.models.commerce import CommerceTransaction, ResellerAccount
from open_webui.models.files import File
from open_webui.models.folders import Folder
from open_webui.models.knowledge import KnowledgeFile
from open_webui.models.kyber_accounts import UserKyberAccount, UserKyberAccounts
from open_webui.models.memories import Memory
from open_webui.models.notes import Note, PinnedNote
from open_webui.models.reseller_invites import ResellerCustomer
from open_webui.models.subscription_changes import SubscriptionChange
from open_webui.models.subscriptions import UserSubscriptions
from open_webui.models.tags import Tag
from open_webui.models.users import ApiKey
from open_webui.utils.subscription_payments import OPEN_STATUSES

log = logging.getLogger(__name__)


def _account_service_configured() -> bool:
    from open_webui.config import KYBER_INTERNAL_SECRET
    return bool(KYBER_INTERNAL_SECRET)


async def _gateway(request, method, path, payload=None):
    from open_webui.utils.kyber import _internal_request
    return await _internal_request(request, method, path, payload)


async def _delete_stored(path: str) -> None:
    from open_webui.storage.provider import Storage
    await asyncio.to_thread(Storage.delete_file, path)


def _search_index():
    from open_webui.retrieval.vector.async_client import ASYNC_VECTOR_DB_CLIENT
    return ASYNC_VECTOR_DB_CLIENT


async def end_entitlements(request, user_id: str, actor_id: str) -> None:
    """Cancel the plan, have the account service confirm the release, and revoke the desktop keys."""
    from open_webui.utils.claude_allocation import change_subscription, propagate
    from open_webui.utils.subscription import sync_user_rate_limits_to_kyber

    async with get_async_db() as db:
        if await db.get(ResellerAccount, user_id):
            raise HTTPException(409, '该用户是代理商，邀请链接和名下客户都挂在这个账号上，不能删除。停止合作请在「代理管理」里停用采购。')
        # An unpaid address can still receive money, and a paid order still owes a delivery.
        open_order = await db.scalar(select(CommerceTransaction.id).where(CommerceTransaction.user_id == user_id,
            CommerceTransaction.fulfilled.is_(False), CommerceTransaction.status.in_(OPEN_STATUSES)).limit(1))
        if open_order:
            raise HTTPException(409, f'该用户还有未结束的订单 {open_order}（待支付或已到账待处理）。请先在「交易明细」里处理完，再删除用户。')

    link = await UserKyberAccounts.get_by_user_id(user_id)
    account = quote(link.kyber_user_id, safe='') if link and link.kyber_user_id and _account_service_configured() else None
    live_keys = []
    if account:
        # One read says whether the account service answers, whether the account still exists there, and which keys are live.
        status, data = await _gateway(request, 'GET', f'/internal/users/{account}/desktop-keys')
        if status == 404 and data.get('code') == 'user_not_found':
            account = None
        elif status != 200:
            raise HTTPException(503, '账号服务暂时无法确认，用户没有被删除。请稍后重试。')
        else:
            live_keys = [key['id'] for key in data.get('keys') or [] if not key.get('revokedAt')]
    if account is None:
        # Nothing is held for this user at the account service, so ending the plan is a local matter.
        await UserSubscriptions.revoke_for_user(user_id)
        return

    if await UserSubscriptions.get_active_for_user(user_id):
        await change_subscription(request, user_id, 'free')
    async with get_async_db() as db:
        unconfirmed = (await db.execute(select(SubscriptionChange.id).where(SubscriptionChange.user_id == user_id,
            SubscriptionChange.synced.is_(False)).order_by(SubscriptionChange.version))).scalars().all()
    for change_id in unconfirmed:
        await propagate(request, change_id)
    # The release above ends the seat; the caps are a separate record there and must drop to the free plan too.
    if getattr(request.app.state.config, 'ENABLE_KYBER_TOKEN_BILLING', False) and not await sync_user_rate_limits_to_kyber(request, user_id):
        raise HTTPException(503, '订阅已取消，但免费档额度还没有同步到账号服务，用户没有被删除。请稍后重试。')
    for key_id in live_keys:
        status, _ = await _gateway(request, 'POST', f'/internal/users/{account}/desktop-keys/{quote(key_id, safe="")}/revoke',
            {'actorId': actor_id})
        if status not in (200, 404):
            raise HTTPException(503, '订阅已取消，但桌面 Key 还没有全部吊销，用户没有被删除。请稍后重试。')


async def forget_account(user_id: str) -> None:
    """Remove the rows that only mean something beside the account.

    Committed here, before the account itself goes: the model helpers open their own
    sessions unless session sharing is switched on, so the two cannot share a
    transaction. If the account's own delete then fails it is still listed and the
    administrator can repeat the delete; the other order would strand these rows unseen.
    """
    async with get_async_db() as db:
        for table in (ResellerCustomer, UserKyberAccount, ApiKey):
            await db.execute(delete(table).where(table.user_id == user_id))
        await db.commit()


async def remove_content(user_id: str) -> None:
    """Remove what the user kept here: uploads, notes, calendars, tags, folders and memories.

    What the user built for the workspace (models, knowledge bases, prompts, tools,
    channels) stays, because others may be using it, and so does the payment and plan
    history. Chats go with the account itself.
    """
    if user_id == '*':
        # In access grants this id means everyone; removing "its" grants would close every public resource.
        raise HTTPException(400, '这不是一个用户账号。')
    async with get_async_db() as db:
        files = (await db.execute(select(File.id, File.path, File.hash).where(File.user_id == user_id))).all()
        file_ids = [file.id for file in files]
        in_knowledge = (await db.execute(select(KnowledgeFile.knowledge_id, KnowledgeFile.file_id)
            .where(KnowledgeFile.file_id.in_(file_ids)))).all() if file_ids else []
    # The stored object goes before its row: a row without an object can be deleted again,
    # an object without a row is never found again.
    for file in files:
        if not file.path:
            continue
        try:
            await _delete_stored(file.path)
        except Exception:
            log.exception('stored file %s of %s could not be removed', file.id, user_id)
            raise HTTPException(503, '用户上传的文件还没有全部从存储中删除，用户没有被删除。请稍后重试。')

    async with get_async_db() as db:
        notes = select(Note.id).where(Note.user_id == user_id)
        calendars = select(Calendar.id).where(Calendar.user_id == user_id)
        events = select(CalendarEvent.id).where(CalendarEvent.calendar_id.in_(calendars))
        doomed = [
            # What the user was given, and what was given out on the things removed below.
            delete(AccessGrant).where(or_(
                and_(AccessGrant.principal_type == 'user', AccessGrant.principal_id == user_id),
                and_(AccessGrant.resource_type == 'note', AccessGrant.resource_id.in_(notes)),
                and_(AccessGrant.resource_type == 'calendar', AccessGrant.resource_id.in_(calendars)),
                and_(AccessGrant.resource_type == 'file', AccessGrant.resource_id.in_(file_ids)))),
            delete(CalendarEventAttendee).where(or_(CalendarEventAttendee.user_id == user_id,
                CalendarEventAttendee.event_id.in_(events))),
            delete(CalendarEvent).where(CalendarEvent.calendar_id.in_(calendars)),
            delete(PinnedNote).where(or_(PinnedNote.user_id == user_id, PinnedNote.note_id.in_(notes))),
            # Only the rows whose objects were just removed; an upload that arrived meanwhile keeps its row and stays findable.
            delete(File).where(File.id.in_(file_ids)),
            *(delete(table).where(table.user_id == user_id) for table in (Note, Calendar, Tag, Folder, Memory)),
        ]
        for statement in doomed:
            await db.execute(statement.execution_options(synchronize_session=False))
        await db.commit()

    # Search indexes are derived copies held on one node. Nothing reads them once the rows are gone, so a miss is not a reason to stop.
    try:
        index = _search_index()
        for collection in [f'file-{file_id}' for file_id in file_ids] + [f'user-memory-{user_id}']:
            if await index.has_collection(collection_name=collection):
                await index.delete_collection(collection_name=collection)
        hashes = {file.id: file.hash for file in files}
        for knowledge_id, file_id in in_knowledge:
            await index.delete(collection_name=knowledge_id, filter={'file_id': file_id})
            if hashes[file_id]:
                await index.delete(collection_name=knowledge_id, filter={'hash': hashes[file_id]})
    except Exception:
        log.warning('search index of %s was not fully removed', user_id, exc_info=True)
