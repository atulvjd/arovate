"""Isolated SMS integration checks. The HTTP transport is replaced before any configuration."""
import base64
import hmac
import io
import json
import os
import sqlite3
import tempfile
import threading
import time
import unittest
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.parse import parse_qs, urlencode

from fastapi import FastAPI
from fastapi.testclient import TestClient
from backend import arrival_alerts as alerts


class ArrivalTests(unittest.TestCase):
    @contextmanager
    def db(self):
        db = sqlite3.connect(self.path)
        db.row_factory = sqlite3.Row
        db.execute("PRAGMA foreign_keys=ON")
        try:
            with db:
                yield db
        finally:
            db.close()

    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.path = Path(temp.name) / "test.sqlite3"
        self.transport = self.enterContext(patch.object(alerts, "urlopen", side_effect=AssertionError("No network")))
        self.enterContext(patch.dict(os.environ, {
            "AROVATE_ENV": "staging", "AROVATE_SMS_MODE": "twilio",
            "TWILIO_ACCOUNT_SID": "AC" + "a"*32, "TWILIO_AUTH_TOKEN": "example",
            "TWILIO_FROM_NUMBER": "+12025550100", "AROVATE_PUBLIC_ORIGIN": "https://pilot.example.test",
            "AROVATE_ARRIVAL_RECIPIENTS": "one:+12025550101,one:+12025550102,two:+12025550103",
        }))
        self.deadline = int(time.time()) + 3600
        self.due = self.deadline + alerts.GRACE_SECONDS
        self.sid = "SM" + "a"*32
        with self.db() as db:
            db.executescript("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('one'),('two');")
            alerts.init_arrivals(db)
        alerts.record_heartbeat(self.db)
        app = FastAPI()
        app.include_router(alerts.router_for(self.db, lambda: "one"))
        self.client = self.enterContext(TestClient(app))

    def schedule(self, name="trip", **changes):
        body = dict(id=name, phone="+12025550101", backup_phone="+12025550102", consent=True,
                    traveler="Test traveller", stop="Example stop",
                    deadline=datetime.fromtimestamp(self.deadline, timezone.utc).isoformat())
        return self.client.put("/api/arrivals/"+name, json={**body, **changes})

    def current(self):
        return self.client.get("/api/arrivals").json()["arrivals"][0]

    def test_expired_backup_is_audited_and_never_sent(self):
        from backend.retention import clean
        self.assertEqual(self.schedule().status_code, 200)
        alerts.process_next(self.db, lambda *_: 'delivered', self.due)
        cutoff = self.due + alerts.MAX_SEND_DELAY_SECONDS
        with patch('time.time', return_value=cutoff + 86401):
            self.assertEqual(clean(self.path, 1), 0)
        send = Mock()
        self.assertFalse(alerts.process_backup(self.db, send, cutoff))
        self.assertFalse(alerts.process_backup(self.db, send, cutoff + 1))
        send.assert_not_called()
        self.assertEqual(self.current()['backup_status'], 'expired')
        with self.db() as db:
            count = db.execute("SELECT count(*) FROM arrival_events WHERE channel='backup' AND status='expired'").fetchone()[0]
            self.assertEqual(count, 1)
        with patch('time.time', return_value=cutoff + 86401):
            self.assertEqual(clean(self.path, 1, apply=True), 1)

    def test_authority_and_readiness(self):
        self.assertEqual(self.client.get("/api/arrivals").json()["approved_phones"], ["+12025550101", "+12025550102"])
        for changes, code in [({"phone": "123"}, 422), ({"consent": False}, 403), ({"consent": "true"}, 422),
                              ({"cab": "car\nhttps://example.test"}, 422), ({"backup_phone": "+12025550103"}, 403),
                              ({"backup_phone": "+12025550101"}, 422), ({"latitude": 2}, 422)]:
            self.assertEqual(self.schedule(**changes).status_code, code)
        with self.db() as db:
            db.execute("UPDATE worker_health SET heartbeat=0")
        self.assertFalse(self.client.get("/api/arrivals").json()["worker_ready"])
        self.assertEqual(self.schedule().status_code, 503)
        alerts.record_heartbeat(self.db)
        for i in range(10):
            self.assertEqual(self.schedule(str(i)).status_code, 200)
        self.assertEqual(self.schedule().status_code, 429)

    def test_local_mode_cannot_send(self):
        with patch.dict(os.environ, {"AROVATE_ENV": "development"}):
            self.assertEqual(self.schedule().status_code, 503)
            self.assertEqual(alerts.submit_sms({}, alerts.sms_config())[0], "failed")
            self.transport.assert_not_called()

    def test_provider_errors_are_audited_and_never_retried(self):
        for i, (problem, expected, reason) in enumerate([
            (HTTPError("", 403, "", {}, None), "failed", "provider_auth"),
            (HTTPError("", 429, "", {}, None), "failed", "provider_throttled"),
            (HTTPError("", 503, "", {}, None), "unconfirmed", "provider_unavailable"),
            (TimeoutError(), "unconfirmed", "timeout"),
            (io.BytesIO(b'{"status":"queued", "sid":null}'), "unconfirmed", "invalid_response"),
        ]):
            self.assertEqual(self.schedule(str(i)).status_code, 200)
            self.transport.side_effect = [problem]
            self.assertTrue(alerts.process_next(self.db, timestamp=self.due))
            self.assertFalse(alerts.process_next(self.db, timestamp=self.due+1))
            with self.db() as db:
                row = db.execute("SELECT status,reason FROM arrival_events WHERE arrival_id=? ORDER BY rowid DESC", (str(i),)).fetchone()
                self.assertEqual(tuple(row), (expected, reason))
            self.assertEqual(self.transport.call_count, i+1)

    def callback(self, sid, status, valid=True):
        fields = {"MessageStatus": status, "MessageSid": sid, "AccountSid": "AC"+"a"*32, "FutureParam": "an extra + field"}
        signed = "https://pilot.example.test/api/arrivals/twilio/status" + "".join(k + fields[k] for k in sorted(fields))
        signature = base64.b64encode(hmac.digest(b"example", signed.encode(), "sha1")).decode()
        if not valid:
            fields["FutureParam"] = "tampered"
        return self.client.post(alerts.CALLBACK_PATH, data=fields, headers={"X-Twilio-Signature": signature})

    def test_callback_authentication_replay_and_backup(self):
        self.schedule()
        secondary = "SM" + "b"*32
        self.transport.side_effect = [io.BytesIO(json.dumps({"sid": sid, "status": "queued"}).encode()) for sid in (self.sid, secondary)]
        alerts.process_next(self.db, timestamp=self.due)
        fields = parse_qs(self.transport.call_args.args[0].data.decode())
        self.assertEqual(fields["StatusCallback"], ["https://pilot.example.test/api/arrivals/twilio/status"])
        self.assertEqual(self.callback(self.sid, "delivered", False).status_code, 403)
        self.assertEqual(self.current()["status"], "submitted")
        for status in ("delivered", "delivered", "failed"):
            self.assertEqual(self.callback(self.sid, status).status_code, 204)
        self.assertEqual(self.current()["status"], "delivered")
        alerts.process_backup(self.db, timestamp=self.due+600)
        self.assertEqual(self.callback(secondary, "undelivered").status_code, 204)
        self.assertEqual(self.current()["backup_failure_reason"], "delivery_failed")
        with self.db() as db:
            self.assertEqual(db.execute("SELECT count(*) FROM arrival_events WHERE status='delivered'").fetchone()[0], 1)
            db.execute("DELETE FROM users")
            self.assertEqual(db.execute("SELECT count(*) FROM arrival_events").fetchone()[0], 0)

    def test_restart_inflight_and_expired_ack(self):
        self.schedule()
        with self.db() as db:
            db.execute("UPDATE arrival_checks SET status='submitting', claimed_at=?", (self.due,))
            alerts.init_arrivals(db)
        self.assertFalse(alerts.process_next(self.db, timestamp=self.due+121))
        self.assertEqual(self.current()["status"], "unconfirmed")
        send = Mock(return_value=("submitted", self.sid))
        self.assertTrue(alerts.process_backup(self.db, send, self.due+600))
        with self.db() as db:
            db.execute("UPDATE arrival_checks SET deadline=0")
        url = send.call_args.args[0]["ack_url"]
        self.assertEqual(self.client.post(url).status_code, 404)
        self.assertIsNone(self.current()["acknowledged_at"])

    def test_mutations_during_primary_and_backup_claims(self):
        self.schedule()
        started, release = threading.Event(), threading.Event()

        def slow_send(payload, config):
            started.set()
            self.assertTrue(release.wait(10))
            return "submitted"

        with ThreadPoolExecutor(max_workers=2) as pool:
            first = pool.submit(alerts.process_next, self.db, slow_send, self.due)
            try:
                self.assertTrue(started.wait(5))
                for action in ("arrive", "cancel"):
                    self.assertEqual(self.client.post("/api/arrivals/trip/"+action).status_code, 409)
                change = dict(previous_deadline=self.deadline, deadline=self.deadline+1800)
                self.assertEqual(self.client.patch("/api/arrivals/trip/deadline", json=change).status_code, 409)
            finally:
                release.set()
            self.assertTrue(first.result())
            release.clear()
            started.clear()
            send = Mock(side_effect=slow_send)
            second = pool.submit(alerts.process_backup, self.db, send, self.due+600)
            try:
                self.assertTrue(started.wait(5))
                self.assertEqual(self.client.post(send.call_args.args[0]["ack_url"]).status_code, 200)
                self.assertFalse(alerts.process_backup(self.db, send, self.due+601))
            finally:
                release.set()
            self.assertTrue(second.result())
            self.assertEqual(self.current()["backup_status"], "submitted")
            self.assertIsNotNone(self.current()["acknowledged_at"])
            send.assert_called_once()
