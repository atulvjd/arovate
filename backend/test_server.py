"""Integration tests against a temporary SQLite database, never user data."""
from datetime import datetime, timezone, timedelta
from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from fastapi.testclient import TestClient
from backend import account_recovery, arrival_alerts, private_records, server


class ApiTests(unittest.TestCase):
    def test_public_help_pages_need_no_account_and_escape_operator_contact(self):
        with patch.dict('os.environ', {'AROVATE_SUPPORT_EMAIL': 'support@example.com'}):
            for path, heading in [('/privacy', 'Privacy and your data'), ('/support', 'AroVate support')]:
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(heading, response.text)
                self.assertIn('mailto:support@example.com', response.text)
                self.assertIn("frame-ancestors 'none'", response.headers['content-security-policy'])
                self.assertEqual(response.headers['cache-control'], 'no-store')
                self.assertNotIn('TWILIO_AUTH_TOKEN', response.text)
        with patch.dict('os.environ', {'AROVATE_SUPPORT_EMAIL': '<script>alert(1)</script>'}):
            response = self.client.get('/support')
            self.assertNotIn('<script>', response.text)
            self.assertNotIn('mailto:', response.text)

    def setUp(self):
        env = patch.dict('os.environ', {'AROVATE_ENV':'test'}, clear=True)
        env.start()
        self.addCleanup(env.stop)
        for module, name, check in [
            (arrival_alerts, 'sms_enabled', lambda: bool(arrival_alerts.sms_config())),
            (server, 'sms_enabled', lambda: bool(arrival_alerts.sms_config())),
            (account_recovery, 'email_enabled', lambda: bool(os.getenv('AROVATE_SMTP_HOST'))),
            (server, 'email_enabled', lambda: bool(os.getenv('AROVATE_SMTP_HOST'))),
        ]:
            adapter = patch.object(module, name, side_effect=check)
            adapter.start()
            self.addCleanup(adapter.stop)
        transport = patch.object(arrival_alerts, 'urlopen', side_effect=AssertionError('Unexpected network request'))
        transport.start()
        self.addCleanup(transport.stop)
        self.directory = tempfile.TemporaryDirectory()
        self.previous_path = server.DB_PATH
        server.DB_PATH = str(Path(self.directory.name) / 'test.sqlite3')
        self.client = TestClient(server.app)
        self.client.__enter__()
        self.a = self.account('first@example.com')
        self.b = self.account('second@example.com')

    def tearDown(self):
        self.client.__exit__(None, None, None)
        server.DB_PATH = self.previous_path
        self.directory.cleanup()

    def account(self, email):
        response = self.client.post('/api/auth/register', json={'email': email, 'password': 'test-password-123'})
        self.assertEqual(response.status_code, 201, response.text)
        return {'Authorization': 'Bearer ' + response.json()['token']}

    def test_service_capabilities_expose_availability_without_secrets(self):
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': '', 'TWILIO_AUTH_TOKEN': '', 'TWILIO_FROM_NUMBER': '',
            'AROVATE_SMTP_HOST': '', 'AROVATE_MAIL_FROM': '', 'AROVATE_PUBLIC_ORIGIN': '',
        }):
            response = self.client.get('/api/capabilities')
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.headers['cache-control'], 'no-store')
            self.assertTrue(response.json()['accounts'])
            self.assertFalse(response.json()['email'])
            self.assertFalse(response.json()['arrival_sms'])
            self.assertFalse(response.json()['emergency_dispatch'])
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32, 'TWILIO_AUTH_TOKEN': 'private-provider-secret',
            'TWILIO_FROM_NUMBER': '+15551234567', 'AROVATE_SMTP_HOST': 'smtp.example.com',
            'AROVATE_MAIL_FROM': 'private-sender@example.com', 'AROVATE_PUBLIC_ORIGIN': 'https://example.com',
        }):
            response = self.client.get('/api/capabilities')
            self.assertTrue(response.json()['email'])
            self.assertTrue(response.json()['arrival_sms'])
            self.assertTrue(response.json()['contact_acknowledgement'])
            self.assertTrue(all(isinstance(value, bool) for value in response.json().values()))
            self.assertNotIn('private-provider-secret', response.text)
            self.assertNotIn('private-sender@example.com', response.text)

    def test_missed_arrival_sends_once_and_completed_stops_do_not_alert(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = ?", ('first@example.com',)).fetchone()[0]
        phone = '+15551234567'
        deadline = datetime.now(timezone.utc) + timedelta(hours=1)
        payload = {
            'stop': 'Example restaurant', 'traveler': 'Example Traveler',
            'deadline': deadline.isoformat(), 'phone': phone, 'consent': True,
        }
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32,
            'TWILIO_AUTH_TOKEN': 'test-token', 'TWILIO_FROM_NUMBER': '+15551234568',
            'AROVATE_ARRIVAL_RECIPIENTS': f'{owner}:{phone}',
        }):
            for name in ('arrived', 'cancelled', 'missed'):
                path = f'/api/arrivals/{name}'
                first = self.client.put(path, headers=self.a, json={**payload, 'id': name})
                self.assertEqual(first.status_code, 200, first.text)
                self.assertEqual(first.json()['status'], 'scheduled')
                self.assertEqual(self.client.put(path, headers=self.a, json={**payload, 'id': name}).json(), first.json())
            self.assertEqual(self.client.put('/api/arrivals/abuse', headers=self.b, json={**payload, 'id': 'abuse'}).status_code, 403)
            self.assertEqual(self.client.get('/api/arrivals', headers=self.b).json()['arrivals'], [])
            self.assertEqual(self.client.post('/api/arrivals/missed/arrive', headers=self.b).status_code, 404)
            self.assertEqual(self.client.post('/api/arrivals/arrived/arrive', headers=self.a).json()['status'], 'arrived')
            self.assertEqual(self.client.post('/api/arrivals/cancelled/cancel', headers=self.a).json()['status'], 'cancelled')
            send = Mock(return_value='submitted')
            before_grace = deadline.timestamp() + arrival_alerts.GRACE_SECONDS - 1
            self.assertFalse(arrival_alerts.process_next(server.database, send, before_grace))
            send.assert_not_called()
            self.assertTrue(arrival_alerts.process_next(server.database, send, before_grace + 1))
            self.assertFalse(arrival_alerts.process_next(server.database, send, before_grace + 2))
            send.assert_called_once()
            self.assertEqual(send.call_args.args[0]['id'], 'missed')
            self.assertEqual(self.client.post('/api/arrivals/missed/arrive', headers=self.a).status_code, 409)
            statuses = {item['id']: item['status'] for item in self.client.get('/api/arrivals', headers=self.a).json()['arrivals']}
            self.assertEqual(statuses, {'arrived': 'arrived', 'cancelled': 'cancelled', 'missed': 'submitted'})

    def test_arrival_extension_and_stale_alert_expiration(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = ?", ('first@example.com',)).fetchone()[0]
        phone = '+15551234567'
        deadline = datetime.now(timezone.utc) + timedelta(hours=1)
        later = deadline + timedelta(minutes=30)
        payload = {
            'stop': 'Example restaurant', 'traveler': 'Example Traveler',
            'deadline': deadline.isoformat(), 'phone': phone, 'consent': True,
        }
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32,
            'TWILIO_AUTH_TOKEN': 'test-token', 'TWILIO_FROM_NUMBER': '+15551234568',
            'AROVATE_ARRIVAL_RECIPIENTS': f'{owner}:{phone}',
        }):
            for name in ('extended', 'stale'):
                result = self.client.put(f'/api/arrivals/{name}', headers=self.a, json={**payload, 'id': name})
                self.assertEqual(result.status_code, 200, result.text)
            path = '/api/arrivals/extended/deadline'
            change = {'previous_deadline': deadline.isoformat(), 'deadline': later.isoformat()}
            self.assertEqual(self.client.patch(path, headers=self.b, json=change).status_code, 404)
            saved = self.client.patch(path, headers=self.a, json=change)
            self.assertEqual(saved.status_code, 200, saved.text)
            self.assertEqual(saved.json()['deadline'], later.isoformat())
            self.assertEqual(self.client.patch(path, headers=self.a, json=change).json(), saved.json())
            changed_again = {**change, 'deadline': (later + timedelta(minutes=30)).isoformat()}
            self.assertEqual(self.client.patch(path, headers=self.a, json=changed_again).status_code, 409)
            with server.database() as db:
                db.execute("UPDATE arrival_checks SET deadline = ? WHERE id = 'stale'", (deadline.timestamp() - 7200,))
            send = Mock(return_value='submitted')
            self.assertFalse(arrival_alerts.process_next(server.database, send, deadline.timestamp() + arrival_alerts.GRACE_SECONDS))
            send.assert_not_called()
            self.assertTrue(arrival_alerts.process_next(server.database, send, later.timestamp() + arrival_alerts.GRACE_SECONDS))
            send.assert_called_once()
            self.assertEqual(send.call_args.args[0]['id'], 'extended')
            self.assertEqual(self.client.patch(path, headers=self.a, json=change).status_code, 409)
            statuses = {item['id']: item['status'] for item in self.client.get('/api/arrivals', headers=self.a).json()['arrivals']}
            self.assertEqual(statuses, {'extended': 'submitted', 'stale': 'expired'})

    def test_email_codes_are_private_single_use_and_reset_revokes_sessions(self):
        with patch.dict('os.environ', {'AROVATE_SMTP_HOST': 'example.test', 'AROVATE_MAIL_FROM': 'app@example.test'}):
            with patch.object(account_recovery, 'send_code') as mail:
                response = self.client.post('/api/auth/request-verification', headers=self.a)
                self.assertEqual(response.status_code, 200)
                code = mail.call_args.args[1]
                self.assertNotIn(code, response.text)
                self.assertEqual(self.client.post('/api/auth/verify-email', headers=self.b, json={'code': code}).status_code, 400)
                self.assertEqual(self.client.post('/api/auth/verify-email', headers=self.a, json={'code': code}).status_code, 200)
                self.assertTrue(self.client.get('/api/auth/email-status', headers=self.a).json()['verified'])
                self.assertEqual(self.client.post('/api/auth/verify-email', headers=self.a, json={'code': code}).status_code, 400)
                existing = self.client.post('/api/auth/request-reset', json={'email': 'first@example.com'})
                reset_code = mail.call_args.args[1]
                missing = self.client.post('/api/auth/request-reset', json={'email': 'missing@example.com'})
                self.assertEqual(existing.json(), missing.json())
                result = self.client.post('/api/auth/reset-password', json={'code': reset_code, 'password': 'new-test-password-123'})
                self.assertEqual(result.status_code, 200)
                self.assertEqual(self.client.get('/api/backup', headers=self.a).status_code, 401)
                self.assertEqual(self.client.post('/api/auth/reset-password', json={'code': reset_code, 'password': 'another-password-123'}).status_code, 400)
                self.assertEqual(self.client.post('/api/auth/login', json={'email': 'first@example.com', 'password': 'new-test-password-123'}).status_code, 200)
                invalid = self.client.post('/api/auth/login', json={'email': 'bad', 'password': 'secret'})
                self.assertNotIn('secret', invalid.text)

    def test_expired_reset_code_cannot_change_password(self):
        with patch.dict('os.environ', {'AROVATE_SMTP_HOST': 'example.test', 'AROVATE_MAIL_FROM': 'app@example.test'}):
            with patch.object(account_recovery, 'send_code') as mail:
                self.client.post('/api/auth/request-reset', json={'email': 'first@example.com'})
                code = mail.call_args.args[1]
        with server.database() as db:
            db.execute('UPDATE email_codes SET expires = 1')
        response = self.client.post('/api/auth/reset-password', json={'code': code, 'password': 'replacement-password'})
        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.client.get('/api/backup', headers=self.a).status_code, 200)

    def test_sms_receipt_updates_only_matching_submission(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = 'first@example.com'").fetchone()[0]
            db.execute(
                "INSERT INTO arrival_checks (owner,id,stop,traveler,deadline,phone,status,message_sid) VALUES (?,?,?,?,?,?,?,?)",
                (owner, 'receipt', 'Example', 'Traveler', 1, '+15551234567', 'submitted', 'SM' + '1' * 32),
            )
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32, 'TWILIO_AUTH_TOKEN': 'test',
            'TWILIO_FROM_NUMBER': '+15551234568',
        }):
            response = Mock()
            response.read.return_value = b'{"status":"delivered"}'
            context = Mock()
            context.__enter__ = Mock(return_value=response)
            context.__exit__ = Mock(return_value=False)
            with patch.object(arrival_alerts, 'urlopen', return_value=context):
                arrival_alerts.check_receipt(server.database, 1000)
        result = self.client.get('/api/arrivals', headers=self.a).json()
        self.assertEqual(result['arrivals'][0]['status'], 'delivered')
        self.assertEqual(self.client.get('/api/arrivals', headers=self.b).json()['arrivals'], [])

    def test_private_backup_encryption_migration_and_context(self):
        data = {'userProfile': {'name': 'Private Traveler'}}
        self.assertEqual(self.client.put('/api/backup', headers=self.a, json={'revision': 0, 'data': data}).status_code, 200)
        with server.database() as db:
            row = db.execute('SELECT user_id, data FROM backups').fetchone()
            self.assertNotIn('Private Traveler', row['data'])
            self.assertTrue(row['data'].startswith(private_records.PREFIX))
            cipher = private_records.load_cipher(server.DB_PATH)
            with self.assertRaises(ValueError):
                private_records.unseal(cipher, row['data'], 'backup:another-owner')
            db.execute('UPDATE backups SET data = ?', (json.dumps(data),))
        server.init_database()
        self.assertEqual(self.client.get('/api/backup', headers=self.a).json()['data'], data)
        with server.database() as db:
            self.assertTrue(db.execute('SELECT data FROM backups').fetchone()[0].startswith(private_records.PREFIX))
        self.assertEqual(self.client.get('/api/backup', headers=self.b).json()['data'], None)

    def test_session_creation_rechecks_password_after_reset(self):
        with server.database() as db:
            row = db.execute("SELECT * FROM users WHERE email = 'first@example.com'").fetchone()
            db.execute("UPDATE users SET password = ? WHERE id = ?", (server.password_hash('new-password-123'), row['id']))
        from fastapi import HTTPException
        with self.assertRaises(HTTPException) as failure:
            server.create_session(row['id'], row['email'], row['password'])
        self.assertEqual(failure.exception.status_code, 401)

    def test_concurrent_arrival_workers_submit_only_once(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = 'first@example.com'").fetchone()[0]
            db.execute(
                "INSERT INTO arrival_checks (owner,id,stop,traveler,deadline,phone,status) VALUES (?,?,?,?,?,?,?)",
                (owner, 'concurrent', 'Example', 'Traveler', 1000, '+15551234567', 'scheduled'),
            )
        send = Mock(return_value='submitted')
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32, 'TWILIO_AUTH_TOKEN': 'test',
            'TWILIO_FROM_NUMBER': '+15551234568',
            'AROVATE_ARRIVAL_RECIPIENTS': f'{owner}:+15551234567',
        }):
            with ThreadPoolExecutor(max_workers=4) as pool:
                results = list(pool.map(lambda _: arrival_alerts.process_next(server.database, send, 1600), range(4)))
        self.assertEqual(sum(results), 1)
        send.assert_called_once()

    def test_cab_acknowledgement_suppresses_backup_without_confirming_arrival(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = 'first@example.com'").fetchone()[0]
        deadline = datetime.now(timezone.utc) + timedelta(hours=1)
        primary, backup = '+15551234567', '+15551234569'
        payload = {
            'id': 'cab', 'stop': 'Restaurant Example', 'traveler': 'Example Traveler',
            'phone': primary, 'backup_phone': backup, 'cab': 'Example cab 123',
            'latitude': 12.0, 'longitude': 77.0, 'deadline': deadline.isoformat(), 'consent': True,
        }
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32, 'TWILIO_AUTH_TOKEN': 'test',
            'TWILIO_FROM_NUMBER': '+15551234568', 'AROVATE_PUBLIC_ORIGIN': 'https://example.test',
            'AROVATE_ARRIVAL_RECIPIENTS': f'{owner}:{primary},{owner}:{backup}',
        }):
            created = self.client.put('/api/arrivals/cab', headers=self.a, json=payload)
            self.assertEqual(created.status_code, 200, created.text)
            self.assertEqual(created.json()['cab'], 'Example cab 123')
            self.assertEqual(self.client.put('/api/arrivals/cab', headers=self.a, json=payload).json(), created.json())
            self.assertEqual(self.client.put('/api/arrivals/cab', headers=self.a, json={**payload, 'cab': 'different'}).status_code, 409)
            send = Mock(return_value=('submitted', 'SM' + '1' * 32))
            due = deadline.timestamp() + 600
            self.assertTrue(arrival_alerts.process_next(server.database, send, due))
            url = send.call_args.args[0]['ack_url']
            token = url.split('/')[-1]
            page = self.client.get('/api/arrivals/ack/' + token)
            self.assertEqual(page.status_code, 200)
            self.assertNotIn('Example Traveler', page.text)
            self.assertIn("no-referrer", page.headers['referrer-policy'])
            before = self.client.get('/api/arrivals', headers=self.a).json()['arrivals'][0]
            self.assertIsNone(before['acknowledged_at'])
            self.assertEqual(self.client.post('/api/arrivals/ack/' + token).status_code, 200)
            self.assertFalse(arrival_alerts.process_backup(server.database, send, due + 600))
            self.assertEqual(send.call_count, 1)
            after = self.client.get('/api/arrivals', headers=self.a).json()['arrivals'][0]
            self.assertTrue(after['acknowledged_at'])
            self.assertEqual(after['status'], 'submitted')
            self.assertEqual(self.client.get('/api/arrivals', headers=self.b).json()['arrivals'], [])
            self.assertEqual(self.client.get('/api/arrivals/ack/' + 'x' * 43).status_code, 404)
            self.client.delete('/api/account', headers=self.a)
            self.assertEqual(self.client.get('/api/arrivals/ack/' + token).status_code, 404)

    def test_backup_escalation_waits_and_sends_once(self):
        with server.database() as db:
            owner = db.execute("SELECT id FROM users WHERE email = 'first@example.com'").fetchone()[0]
            db.execute(
                """INSERT INTO arrival_checks (owner,id,stop,traveler,deadline,phone,status,claimed_at,backup_phone)
                   VALUES (?,?,?,?,?,?,?,?,?)""",
                (owner, 'backup', 'Example', 'Traveler', 1000, '+15551234567', 'submitted', 1600, '+15551234569'),
            )
        send = Mock(return_value=('submitted', 'SM' + '2' * 32))
        with patch.dict('os.environ', {
            'TWILIO_ACCOUNT_SID': 'AC' + '1' * 32, 'TWILIO_AUTH_TOKEN': 'test',
            'TWILIO_FROM_NUMBER': '+15551234568',
            'AROVATE_ARRIVAL_RECIPIENTS': f'{owner}:+15551234569',
        }):
            self.assertFalse(arrival_alerts.process_backup(server.database, send, 2199))
            self.assertTrue(arrival_alerts.process_backup(server.database, send, 2200))
            self.assertFalse(arrival_alerts.process_backup(server.database, send, 2201))
        send.assert_called_once()
        self.assertEqual(send.call_args.args[0]['phone'], '+15551234569')

    def test_authentication_and_revocation(self):
        self.assertEqual(self.client.get('/api/backup').status_code, 401)
        self.assertEqual(self.client.post('/api/auth/login', json={'email': 'first@example.com', 'password': 'incorrect-password'}).status_code, 401)
        login = self.client.post('/api/auth/login', json={'email': 'FIRST@example.com', 'password': 'test-password-123'})
        self.assertEqual(login.status_code, 200)
        with server.database() as db:
            password = db.execute('SELECT password FROM users LIMIT 1').fetchone()[0]
            self.assertNotIn('test-password', password)
            self.assertNotIn(login.json()['token'], [row[0] for row in db.execute('SELECT token_hash FROM sessions')])
        self.assertEqual(self.client.post('/api/auth/logout', headers=self.a).status_code, 200)
        self.assertEqual(self.client.get('/api/backup', headers=self.a).status_code, 401)

    def test_backup_persistence_isolation_and_conflicts(self):
        payload = {'revision': 0, 'data': {'trips': [{'city': 'Delhi'}]}}
        self.assertEqual(self.client.put('/api/backup', headers=self.a, json=payload).status_code, 200)
        self.assertEqual(self.client.put('/api/backup', headers=self.a, json=payload).status_code, 409)
        self.assertIsNone(self.client.get('/api/backup', headers=self.b).json()['data'])
        # Reinitialize the application against the same database to simulate restart.
        server.init_database()
        with TestClient(server.app) as restarted:
            saved = restarted.get('/api/backup', headers=self.a).json()
            self.assertEqual(saved['data'], payload['data'])
            self.assertEqual(saved['revision'], 1)
        self.assertEqual(self.client.put('/api/backup', headers=self.a, json={'revision': 1, 'data': {'token': 'secret'}}).status_code, 422)

    def test_report_is_idempotent_private_and_pending(self):
        report = {'id': 'incident-1', 'category': 'theft', 'location': 'Example square', 'description': 'Example report for testing', 'timestamp': '2026-11-27T10:00:00Z'}
        for _ in range(2):
            response = self.client.put('/api/reports/incident-1', headers=self.a, json=report)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()['status'], 'pending')
        self.assertEqual(len(self.client.get('/api/reports', headers=self.a).json()['reports']), 1)
        self.assertEqual(self.client.get('/api/reports', headers=self.b).json()['reports'], [])
        self.assertEqual(self.client.put('/api/reports/incident-1', headers=self.a, json={**report, 'category': 'invalid'}).status_code, 422)
        self.assertEqual(self.client.put('/api/reports/wrong-id', headers=self.a, json=report).status_code, 422)

    def test_sos_does_not_claim_delivery_and_enforces_ownership(self):
        payload = {'id': 'alert-1', 'latitude': 28.6, 'longitude': 77.2}
        response = self.client.put('/api/sos/alert-1', headers=self.a, json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['delivery'], 'recorded_only')
        self.client.put('/api/sos/alert-1', headers=self.a, json=payload)
        self.assertEqual(len(self.client.get('/api/sos/active', headers=self.a).json()['active_alerts']), 1)
        self.assertEqual(self.client.get('/api/sos/active', headers=self.b).json()['active_alerts'], [])
        self.assertEqual(self.client.post('/api/sos/deactivate/alert-1', headers=self.b).status_code, 404)
        self.assertEqual(self.client.post('/api/sos/deactivate/alert-1', headers=self.a).status_code, 200)
        retried = self.client.put('/api/sos/alert-1', headers=self.a, json=payload)
        self.assertEqual(retried.json()['status'], 'resolved')
        self.assertEqual(self.client.get('/api/sos/active', headers=self.a).json()['active_alerts'], [])
        self.assertEqual(self.client.put('/api/sos/alert-1', headers=self.a, json={**payload, 'latitude': 100}).status_code, 422)

    def test_offline_resolved_sos_cannot_reopen_and_is_private(self):
        payload = {
            'id': 'offline-1', 'started_at': '2026-12-01T08:00:00+05:30',
            'status': 'resolved',
        }
        path = '/api/sos/offline-1'
        resolved = self.client.put(path, headers=self.a, json=payload).json()
        self.assertEqual(resolved['status'], 'resolved')
        self.assertEqual(resolved['timestamp'], '2026-12-01T02:30:00+00:00')
        self.assertTrue(resolved['resolved_at'])
        retry = self.client.put(path, headers=self.a, json={**payload, 'status': 'active'}).json()
        self.assertEqual(retry['status'], 'resolved')
        self.assertEqual(retry['resolved_at'], resolved['resolved_at'])
        self.assertEqual(self.client.get('/api/sos/active', headers=self.a).json()['active_alerts'], [])
        self.assertEqual(self.client.get('/api/sos', headers=self.b).json()['events'], [])

        self.client.put('/api/sos/current', headers=self.a, json={'id': 'current'})
        first = self.client.get('/api/sos?limit=1', headers=self.a)
        self.assertEqual(first.headers['cache-control'], 'no-store')
        self.assertEqual(first.json()['events'][0]['id'], 'current')
        self.assertEqual(first.json()['next_offset'], 1)
        last = self.client.get('/api/sos?limit=1&offset=1', headers=self.a).json()
        self.assertEqual(last['events'][0]['id'], 'offline-1')
        self.assertIsNone(last['next_offset'])
        close_path = '/api/sos/deactivate/current'
        close = self.client.post(close_path, headers=self.a).json()
        self.assertTrue(close['resolved_at'])
        self.assertEqual(self.client.post(close_path, headers=self.a).json(), close)

    def test_account_deletion_removes_private_data(self):
        self.client.put('/api/backup', headers=self.a, json={'revision': 0, 'data': {'trips': []}})
        self.assertEqual(self.client.delete('/api/account', headers=self.a).status_code, 200)
        self.assertEqual(self.client.get('/api/backup', headers=self.a).status_code, 401)
        with server.database() as db:
            self.assertEqual(db.execute('SELECT count(*) FROM backups').fetchone()[0], 0)
        self.assertEqual(self.client.get('/api/backup', headers=self.b).status_code, 200)

    def test_health_advertises_actual_capabilities(self):
        response = self.client.get('/api/health').json()
        self.assertEqual(response['status'], 'healthy')
        self.assertFalse(response['emergency_dispatch'])
        self.assertFalse(response['automatic_sms'])


if __name__ == '__main__':
    unittest.main()
