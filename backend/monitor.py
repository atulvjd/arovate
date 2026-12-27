"""Read-only local pilot health summary. Never print individual records."""
import argparse
from contextlib import closing
import json
from pathlib import Path
import sqlite3
import time


def report(path):
    now = time.time()
    with closing(sqlite3.connect(path.resolve().as_uri()+'?mode=ro',uri=True)) as db:
        heartbeat = db.execute('SELECT heartbeat FROM worker_health WHERE id=1').fetchone()
        recent = dict(db.execute("""SELECT status,count(*) FROM arrival_events
                       WHERE occurred_at >= ? AND status IN ('failed','unconfirmed','expired','delivered')
                       GROUP BY status""",(now-3600,)))
        overdue = db.execute("""SELECT count(*) FROM arrival_checks WHERE
          (status='scheduled' AND deadline<?) OR
          (backup_status IS NULL AND backup_phone IS NOT NULL AND acknowledged_at IS NULL
           AND status IN ('submitted','delivered','failed','unconfirmed') AND claimed_at<? AND deadline>?)""",
          (now-660,now-660,now-4200)).fetchone()[0]
        return {'heartbeat_ok':bool(heartbeat and 0<=now-heartbeat[0]<90),
                'overdue':overdue,'last_hour':recent}


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('database',type=Path)
    summary=report(parser.parse_args().database)
    print(json.dumps(summary))
    if not summary['heartbeat_ok'] or summary['overdue'] or any(summary['last_hour'].get(s) for s in ('failed','expired','unconfirmed')):
        raise SystemExit(1)
