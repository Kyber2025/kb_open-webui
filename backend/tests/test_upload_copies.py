"""A node removes the local copies of uploads whose file was deleted, and nothing else. Real PostgreSQL."""
import asyncio
import os
import tempfile
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch
from urllib.parse import urlparse

assert urlparse(os.environ.get('DATABASE_URL', '')).path == '/owui_subscription_test', 'Disposable database required'
from open_webui.internal.db import Base, engine, get_async_db
from open_webui.models.files import File
from open_webui.utils import upload_copies

KEPT = '11111111-1111-4111-8111-111111111111'
DELETED = '22222222-2222-4222-8222-222222222222'
ARRIVING = '33333333-3333-4333-8333-333333333333'
SHOUTED = 'ABCDEF12-ABCD-4ABC-8ABC-ABCDEF123456'


class UploadCopyTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        Base.metadata.drop_all(engine)
        Base.metadata.create_all(engine, tables=[File.__table__])
        self.now = time.time()
        async with get_async_db() as db:
            db.add(File(id=KEPT, user_id='someone', filename='report.pdf', path=f's3://uploads/{KEPT}_report.pdf',
                created_at=int(self.now), updated_at=int(self.now)))
            await db.commit()
        self.folder = tempfile.TemporaryDirectory()
        self.uploads = Path(self.folder.name)
        day = 86400
        for name, age in [
                (f'{KEPT}_report.pdf', 40 * day),           # its file still exists
                (f'{DELETED}_photo.png', 40 * day),         # its file was deleted, perhaps on the other node
                (f'{DELETED}_photo (1).png', 2 * day),      # a second copy under another name
                (f'{ARRIVING}_big.zip', 60),                # written a minute ago: the upload has not registered yet
                ('notes.txt', 40 * day),                    # not an upload name
                (f'{SHOUTED}_shout.txt', 40 * day)]:        # file ids are lower case; this is not one of ours
            path = self.uploads / name
            path.write_bytes(b'x')
            os.utime(path, (self.now - age, self.now - age))
        (self.uploads / f'{DELETED}_folder').mkdir()
        os.utime(self.uploads / f'{DELETED}_folder', (self.now - 40 * day, self.now - 40 * day))

    async def asyncTearDown(self):
        self.folder.cleanup()
        Base.metadata.drop_all(engine)

    def left(self):
        return sorted(p.name for p in self.uploads.iterdir())

    async def test_only_settled_copies_of_deleted_files_go(self):
        everything = self.left()
        self.assertEqual(await upload_copies.remove_orphaned_copies(self.uploads, self.now), (3, 2))
        self.assertEqual(self.left(), sorted(set(everything) - {f'{DELETED}_photo.png', f'{DELETED}_photo (1).png'}))
        # Nothing more to do on the next pass, and a copy vanishing under it is not an error.
        self.assertEqual(await upload_copies.remove_orphaned_copies(self.uploads, self.now), (1, 0))
        real_remove = os.remove
        (self.uploads / f'{DELETED}_again.png').write_bytes(b'x')
        os.utime(self.uploads / f'{DELETED}_again.png', (self.now - 7200, self.now - 7200))
        def other_worker_first(path):
            real_remove(path)
            raise FileNotFoundError(path)
        with patch.object(upload_copies.os, 'remove', other_worker_first):
            self.assertEqual(await upload_copies.remove_orphaned_copies(self.uploads, self.now), (2, 0))
        # Once the upload has had its hour and still has no file, it goes too.
        self.assertEqual(await upload_copies.remove_orphaned_copies(self.uploads, self.now + 2 * 3600), (2, 1))
        self.assertNotIn(f'{ARRIVING}_big.zip', self.left())

    async def test_the_loop_never_touches_local_storage_and_survives_a_failed_pass(self):
        everything = self.left()
        # With local storage the folder is the only place the files are.
        with patch.object(upload_copies, '_storage', lambda: ('local', self.uploads)):
            await asyncio.wait_for(upload_copies.orphaned_copy_sweep_loop(), 1)
        self.assertEqual(self.left(), everything)
        waits, real_sweep, calls = [], upload_copies.remove_orphaned_copies, []
        async def no_wait(seconds):
            waits.append(seconds)
            if len(waits) == 4:
                raise asyncio.CancelledError
        async def sweep(directory):
            calls.append(directory)
            if len(calls) == 1:
                raise OSError('disk hiccup')
            return await real_sweep(directory)
        with patch.object(upload_copies, '_storage', lambda: ('s3', self.uploads)), \
                patch.object(upload_copies, 'asyncio', SimpleNamespace(sleep=no_wait, CancelledError=asyncio.CancelledError)), \
                patch.object(upload_copies, 'remove_orphaned_copies', sweep), self.assertLogs(upload_copies.log, 'INFO') as logged:
            with self.assertRaises(asyncio.CancelledError):
                await upload_copies.orphaned_copy_sweep_loop(interval_seconds=500)
        # Soon after start, then on the interval; the first pass failed and the next one still ran.
        self.assertEqual(waits, [upload_copies.FIRST_PASS_SECONDS, 500, 500, 500])
        self.assertEqual(len(calls), 3)
        self.assertNotIn(f'{DELETED}_photo.png', self.left())
        self.assertIn(f'{KEPT}_report.pdf', self.left())
        self.assertTrue(any('sweep failed' in line for line in logged.output) and any('3 checked, 2 removed' in line for line in logged.output))


if __name__ == '__main__':
    unittest.main()
