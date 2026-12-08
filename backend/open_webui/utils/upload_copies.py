"""Local copies of uploads that outlived their file.

With cloud storage every node keeps a copy of each upload it has handled. Deleting a
file removes the stored object and the copy on the node that served the request; a
copy on another node would stay on its disk for good. Once a day each node removes
the copies whose file no longer exists.
"""
import asyncio
import logging
import os
import re
import time

from sqlalchemy import select

from open_webui.internal.db import get_async_db
from open_webui.models.files import File

log = logging.getLogger(__name__)

# An upload is kept as '<file id>_<original name>'. Anything else in the folder is left alone.
UPLOAD_NAME = re.compile(r'^([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})_')
# The copy is written before the file is registered: give an upload time to finish.
SETTLE_SECONDS = 3600
FIRST_PASS_SECONDS = 120


def _storage():
    from open_webui.config import STORAGE_PROVIDER, UPLOAD_DIR
    return STORAGE_PROVIDER, UPLOAD_DIR


async def remove_orphaned_copies(directory, now: float | None = None) -> tuple[int, int]:
    """Delete the local copies whose file is gone. Returns (copies looked at, copies removed)."""
    now = now or time.time()
    copies: dict[str, list[str]] = {}
    for entry in os.scandir(directory):
        named = UPLOAD_NAME.match(entry.name)
        if named and entry.is_file(follow_symlinks=False) and now - entry.stat().st_mtime > SETTLE_SECONDS:
            copies.setdefault(named[1], []).append(entry.path)
    ids = list(copies)
    alive = set()
    async with get_async_db() as db:
        for start in range(0, len(ids), 500):
            alive.update((await db.execute(select(File.id).where(File.id.in_(ids[start:start + 500])))).scalars())
    removed = 0
    for file_id in ids:
        if file_id in alive:
            continue
        for path in copies[file_id]:
            try:
                os.remove(path)
                removed += 1
            except FileNotFoundError:
                pass  # Another worker on this node got there first.
    return sum(len(paths) for paths in copies.values()), removed


async def orphaned_copy_sweep_loop(interval_seconds: int = 86400) -> None:
    provider, directory = _storage()
    if provider == 'local':
        return  # There the folder is the storage itself, not a copy of it.
    delay = FIRST_PASS_SECONDS
    while True:
        try:
            await asyncio.sleep(delay)
            delay = interval_seconds
            seen, removed = await remove_orphaned_copies(directory)
            log.info('local upload copies: %d checked, %d removed because their file was deleted', seen, removed)
        except asyncio.CancelledError:
            raise
        except Exception:
            log.warning('local upload copy sweep failed', exc_info=True)
