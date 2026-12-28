"""Preview or remove completed arrival records older than an explicit retention period."""
import argparse
import sqlite3
import time
from contextlib import closing
from pathlib import Path


def clean(database_path, days, apply=False):
    if days < 1:
        raise ValueError('Retention must be at least one day')
    cutoff = time.time() - days * 86400
    terminal = ('arrived', 'cancelled', 'expired', 'failed', 'delivered')
    placeholders = ','.join('?' for _ in terminal)
    query = f"FROM arrival_checks WHERE deadline < ? AND status IN ({placeholders}) AND (backup_status IN ('delivered','failed','expired') OR (backup_status IS NULL AND (backup_phone IS NULL OR acknowledged_at IS NOT NULL OR status IN ('arrived','cancelled','expired'))))"
    with closing(sqlite3.connect(f"{Path(database_path).resolve().as_uri()}?mode=rw", uri=True)) as db:
        db.execute('PRAGMA foreign_keys = ON')
        with db:
            db.execute('BEGIN IMMEDIATE')
            count = db.execute('SELECT count(*) ' + query, (cutoff, *terminal)).fetchone()[0]
            if apply:
                db.execute('DELETE ' + query, (cutoff, *terminal))
    return count


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database')
    parser.add_argument('--days', type=int, required=True)
    parser.add_argument('--apply', action='store_true', help='Delete records. Without this flag only report a count.')
    args = parser.parse_args()
    count = clean(args.database, args.days, args.apply)
    print(f"{count} completed arrival records {'deleted' if args.apply else 'eligible for deletion'}")
