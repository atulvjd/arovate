"""Synthetic SQLite data only. No provider connections or environment files."""
import asyncio
from contextlib import closing
import os
from pathlib import Path
import sqlite3
import tempfile
import unittest
from unittest.mock import patch

from cryptography.fernet import Fernet, InvalidToken

from backend import backup_service as service


class BackupServiceTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.source = Path(tmp.name) / 'pilot.sqlite3'
        self.directory = Path(tmp.name) / 'archives'
        self.target = Path(tmp.name) / 'new.sqlite3'
        env = patch.dict(os.environ, {
            'AROVATE_BACKUP_DIR': str(self.directory),
            'AROVATE_BACKUP_KEY': Fernet.generate_key().decode(),
            'AROVATE_DATA_KEY': Fernet.generate_key().decode(),
            'AROVATE_BACKUP_INTERVAL_SECONDS': '300', 'AROVATE_BACKUP_KEEP': '2',
        })
        env.start()
        self.addCleanup(env.stop)
        with closing(sqlite3.connect(self.source)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.execute('CREATE TABLE users(id TEXT PRIMARY KEY, payload BLOB)')
            payload = Fernet(os.environ['AROVATE_DATA_KEY'].encode()).encrypt(b'synthetic profile')
            db.execute('INSERT INTO users VALUES (?, ?)', ('synthetic-account', payload))
            db.commit()

    def test_round_trip_and_exclusive_destination(self):
        archive = service.snapshot(self.source, self.directory)
        self.assertNotIn(b'synthetic-account', archive.read_bytes())
        self.assertEqual(archive.stat().st_mode & 0o777, 0o600)
        service.restore(archive, self.target)
        with closing(sqlite3.connect(self.target)) as db:
            record = db.execute('SELECT payload FROM users WHERE id = ?', ('synthetic-account',)).fetchone()
            self.assertEqual(Fernet(os.environ['AROVATE_DATA_KEY'].encode()).decrypt(record[0]), b'synthetic profile')
        with self.assertRaises(FileExistsError):
            service.restore(archive, self.source)

    def test_restore_drops_stale_access_without_mutating_live_database(self):
        tables = ('sessions', 'email_codes', 'arrival_ack_tokens', 'worker_health')
        with closing(sqlite3.connect(self.source)) as db, db:
            for table in tables:
                db.execute(f'CREATE TABLE {table}(value TEXT)')
                db.execute(f"INSERT INTO {table} VALUES ('synthetic')")
        service.restore(service.snapshot(self.source, self.directory), self.target)
        for path, expected in ((self.source, 1), (self.target, 0)):
            with closing(sqlite3.connect(path)) as db:
                for table in tables:
                    self.assertEqual(db.execute(f'SELECT count(*) FROM {table}').fetchone()[0], expected)

    def test_wrong_keys_and_corrupt_archive_leave_no_destination(self):
        archive = service.snapshot(self.source, self.directory)
        for key in ('AROVATE_DATA_KEY', 'AROVATE_BACKUP_KEY'):
            with patch.dict(os.environ, {key: Fernet.generate_key().decode()}):
                with self.assertRaises(InvalidToken):
                    service.restore(archive, self.target)
        archive.write_bytes(archive.read_bytes()[:80])
        with self.assertRaises(InvalidToken):
            service.restore(archive, self.target)
        self.assertFalse(self.target.exists())

    def test_restart_respects_interval_and_rotation(self):
        service.validate_backup_config()
        service.scheduled_snapshot(self.source, self.directory)
        first = next(self.directory.iterdir())
        service.scheduled_snapshot(self.source, self.directory)
        self.assertEqual(list(self.directory.iterdir()), [first])
        for _ in range(2):
            for path in self.directory.iterdir():
                os.utime(path, (1, 1))
            service.scheduled_snapshot(self.source, self.directory)
        self.assertFalse(first.exists())
        self.assertEqual(len(list(self.directory.iterdir())), 2)
        with patch.dict(os.environ, {'AROVATE_BACKUP_KEY': os.environ['AROVATE_DATA_KEY']}):
            with self.assertRaises(ValueError):
                service.validate_backup_config()

    def test_worker_shutdown_and_failure_logging(self):
        async def exercise():
            stop = asyncio.Event()
            with self.assertLogs(service.logger, level='ERROR') as capture:
                task = asyncio.create_task(service.run_backups(self.target, stop))
                try:
                    for _ in range(100):
                        if capture.output:
                            break
                        await asyncio.sleep(0.01)
                finally:
                    stop.set()
                    await asyncio.wait_for(task, 3)
            self.assertIn('backup_failed', capture.output[0])
            self.assertNotIn(str(self.target), capture.output[0])
        asyncio.run(exercise())
