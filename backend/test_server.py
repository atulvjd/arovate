"""Integration tests against a temporary SQLite database, never user data."""
import json
from pathlib import Path
import tempfile
import unittest
from fastapi.testclient import TestClient
from backend import server


class ApiTests(unittest.TestCase):
    def setUp(self):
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
