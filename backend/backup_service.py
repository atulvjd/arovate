"""Small-pilot encrypted SQLite snapshots. Uses the standard Fernet format."""
import argparse
import asyncio
from contextlib import closing
from datetime import datetime, timezone
import json
import logging
import os
from pathlib import Path
import sqlite3
import tempfile
import time

from cryptography.fernet import Fernet

logger = logging.getLogger('uvicorn.error')
# Bound transient RAM for the in-memory SQLite snapshot and Fernet encoding.
MAX_BYTES = 32 * 1024 * 1024
PATTERN = 'arovate-????????T??????-??????Z.fernet'


def keys():
    backup = os.getenv('AROVATE_BACKUP_KEY', '')
    data = os.getenv('AROVATE_DATA_KEY', '')
    if not backup or not data or backup.strip() == data.strip():
        raise ValueError('Set independent AROVATE_BACKUP_KEY and AROVATE_DATA_KEY')
    return Fernet(backup.encode()), Fernet(data.encode())


def validate_backup_config():
    directory = os.getenv('AROVATE_BACKUP_DIR')
    if not directory:
        return
    keys()
    if not Path(directory).is_absolute():
        raise ValueError('An absolute backup directory is required')
    if not 300 <= int(os.getenv('AROVATE_BACKUP_INTERVAL_SECONDS', '86400')) <= 604800:
        raise ValueError('Backup interval must be 300 to 604800 seconds')
    if not 2 <= int(os.getenv('AROVATE_BACKUP_KEEP', '7')) <= 90:
        raise ValueError('Keep 2 to 90 encrypted snapshots')


def verify(conn):
    if conn.execute('PRAGMA integrity_check').fetchall() != [('ok',)] or conn.execute('PRAGMA foreign_key_check').fetchone():
        raise ValueError('Snapshot failed integrity checks')
    conn.execute('SELECT id FROM users LIMIT 1')


def publish(destination, content):
    # Publish only complete, private files. Even an interrupted restore cannot replace a live DB.
    with tempfile.NamedTemporaryFile(dir=destination.parent, delete=False) as output:
        temp = Path(output.name)
        try:
            output.write(content)
            output.flush()
            os.fsync(output.fileno())
            os.link(temp, destination)
        finally:
            temp.unlink(missing_ok=True)


def snapshot(source, directory):
    outer, inner = keys()
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    if source.stat().st_size > MAX_BYTES:
        raise ValueError('Database exceeds pilot backup limit')
    with closing(sqlite3.connect(source.resolve().as_uri() + '?mode=ro', uri=True)) as live, closing(sqlite3.connect(':memory:')) as db:
        deadline = time.monotonic() + 25
        def limit(status, remaining, total):
            if time.monotonic() >= deadline:
                raise TimeoutError('Snapshot exceeded pilot time budget')
            if total * page_size > MAX_BYTES:
                raise ValueError('Database exceeds pilot backup limit')
        page_size = live.execute('PRAGMA page_size').fetchone()[0]
        live.backup(db, pages=128, progress=limit)
        verify(db)
        # Bind each archive to the correct application key without storing it.
        token = outer.encrypt(inner.encrypt(b'arovate:v1') + b'\n' + db.serialize())
    destination = directory / datetime.now(timezone.utc).strftime('arovate-%Y%m%dT%H%M%S-%fZ.fernet')
    publish(destination, token)
    return destination


def restore(source, destination):
    outer, inner = keys()
    if source.stat().st_size > 2 * MAX_BYTES:
        raise ValueError('Archive exceeds pilot limit')
    proof, payload = outer.decrypt(source.read_bytes()).split(b'\n', 1)
    if inner.decrypt(proof) != b'arovate:v1':
        raise ValueError('Incorrect archive format')
    # A serialized WAL database needs the regular file-backed SQLite reader.
    with tempfile.TemporaryDirectory(dir=destination.parent) as tmp:
        candidate = Path(tmp) / 'restored.sqlite3'
        publish(candidate, payload)
        with closing(sqlite3.connect(candidate)) as db:
            verify(db)
            # Never resurrect authentication or acknowledgement links from a snapshot.
            tables = {row[0] for row in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
            with db:
                for table in ('sessions', 'email_codes', 'arrival_ack_tokens', 'worker_health'):
                    if table in tables:
                        db.execute(f'DELETE FROM {table}')
            # Publish a standalone file even for archives captured in WAL mode.
            if db.execute('PRAGMA journal_mode=DELETE').fetchone()[0] != 'delete':
                raise ValueError('Cannot finalize restored database')
            verify(db)
        os.link(candidate, destination)


def scheduled_snapshot(source, directory):
    interval = int(os.getenv('AROVATE_BACKUP_INTERVAL_SECONDS', '86400'))
    previous = sorted(directory.glob(PATTERN))
    if previous and 0 <= time.time() - previous[-1].stat().st_mtime < interval:
        return
    snapshot(source, directory)
    keep = int(os.getenv('AROVATE_BACKUP_KEEP', '7'))
    for old in previous[:max(0, len(previous) + 1 - keep)]:
        old.unlink()
    logger.info(json.dumps({'event': 'backup_complete'}))


async def run_backups(database_path, stop):
    directory = os.getenv('AROVATE_BACKUP_DIR')
    if not directory:
        return
    while not stop.is_set():
        try:
            await asyncio.to_thread(scheduled_snapshot, Path(database_path), Path(directory))
        except Exception:
            logger.error(json.dumps({'event': 'backup_failed'}))
        try:
            await asyncio.wait_for(stop.wait(), timeout=60)
        except asyncio.TimeoutError:
            pass


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('action', choices=['snapshot', 'restore'])
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    if args.action == 'snapshot':
        print(snapshot(args.source, args.destination).name)
    else:
        restore(args.source, args.destination)
        print('Restored to a new file. Reconcile alerts before enabling providers.')
