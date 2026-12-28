"""Read-only local pilot health summary. Never print individual records."""
import argparse
from contextlib import closing
import json
import os

if __package__:
    from .backup_service import PATTERN, MAX_BYTES
else:
    from backup_service import PATTERN, MAX_BYTES
from pathlib import Path
import sqlite3
import time


def report(path):
    now = time.time()
    archive_ok = None
    directory = os.getenv('AROVATE_BACKUP_DIR')
    if directory:
        latest = max(Path(directory).glob(PATTERN), default=None)
        interval = int(os.getenv('AROVATE_BACKUP_INTERVAL_SECONDS', '86400'))
        archive_ok = bool(latest and latest.is_file() and latest.stat().st_size
                          and 0 <= now - latest.stat().st_mtime <= interval + 120)
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
        size = db.execute('PRAGMA page_count').fetchone()[0] * db.execute('PRAGMA page_size').fetchone()[0]
        stalled = db.execute('''SELECT count(*) FROM arrival_checks WHERE
            (status='submitting' AND claimed_at < ?) OR (backup_status='submitting' AND backup_claimed_at < ?)
            OR (status='submitted' AND claimed_at < ?) OR (backup_status='submitted' AND backup_claimed_at < ?)''',
            (now-120, now-120, now-3600, now-3600)).fetchone()[0]
        heartbeat = db.execute('SELECT heartbeat FROM worker_health WHERE id=1').fetchone()
        recent = dict(db.execute("""SELECT status,count(*) FROM arrival_events
                       WHERE occurred_at >= ? AND status IN ('failed','unconfirmed','expired','delivered')
                       GROUP BY status""",(now-3600,)))
        overdue = db.execute("""SELECT count(*) FROM arrival_checks WHERE
          (status='scheduled' AND deadline<?) OR
          (backup_status IS NULL AND backup_phone IS NOT NULL AND acknowledged_at IS NULL
           AND status IN ('submitted','delivered','failed','unconfirmed') AND claimed_at<?)""",
          (now-660,now-660)).fetchone()[0]
        return {'heartbeat_ok':bool(heartbeat and 0<=now-heartbeat[0]<90),
                'archive_ok':archive_ok, 'capacity_ok':size < MAX_BYTES * 3 // 4,
                'stalled':stalled, 'overdue':overdue,'last_hour':recent}


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database',type=Path)
    summary=report(parser.parse_args().database)
    print(json.dumps(summary))
    if (not summary['heartbeat_ok'] or summary['overdue'] or summary['stalled']
            or summary['archive_ok'] is False or not summary['capacity_ok']
            or any(summary['last_hour'].get(s) for s in ('failed','expired','unconfirmed'))):
        raise SystemExit(1)
