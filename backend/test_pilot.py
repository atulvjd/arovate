"""Local integration with synthetic records and no provider network access."""
import os
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from cryptography.fernet import Fernet, InvalidToken
from fastapi.testclient import TestClient
from backend import monitor, server, runtime, account_recovery as mail, arrival_alerts as alerts, backup_service


class Pilot(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.dict(os.environ, {
            'AROVATE_ENV':'test', 'AROVATE_EMAIL_MODE':'memory',
            'AROVATE_DATA_KEY':Fernet.generate_key().decode(),
            'AROVATE_BACKUP_KEY':Fernet.generate_key().decode(),
        }, clear=True))
        self.enterContext(patch.object(server, 'DB_PATH', str(self.root/'test.db')))
        self.enterContext(patch.object(mail.smtplib, 'SMTP_SSL', side_effect=AssertionError('Unexpected SMTP')))
        self.enterContext(patch.object(alerts, 'urlopen', side_effect=AssertionError('Unexpected SMS')))
        mail.mailbox.clear()
        self.addCleanup(mail.mailbox.clear)

    def test_monitor_detects_stale_archive_and_stuck_receipts(self):
        server.init_database()
        path = Path(server.DB_PATH)
        with server.database() as db:
            db.execute("INSERT INTO users VALUES ('tester','test@example.test','dummy')")
            db.execute("""INSERT INTO arrival_checks(owner,id,stop,traveler,deadline,phone,status,claimed_at)
                VALUES ('tester','a','stop','traveller',?,'+12025550100','submitted',?)""",
                (time.time()-5000, time.time()-4000))
        self.assertEqual(monitor.report(path)['stalled'], 1)
        self.assertIsNone(monitor.report(path)['archive_ok'])
        directory = self.root/'archives'
        with patch.dict(os.environ, {'AROVATE_BACKUP_DIR':str(directory)}):
            self.assertFalse(monitor.report(path)['archive_ok'])
            archive = backup_service.snapshot(path, directory)
            self.assertTrue(monitor.report(path)['archive_ok'])
            os.utime(archive, (1, 1))
            self.assertFalse(monitor.report(path)['archive_ok'])

    def test_memory_mail_throttle_and_failure(self):
        with TestClient(server.app) as c:
            email = 'example@example.test'
            c.post('/api/auth/register', json={'email':email,'password':'synthetic-password'})
            path = '/api/auth/request-reset'
            first = c.post(path,json={'email':email})
            self.assertEqual(first.json(), c.post(path,json={'email':'unused@example.test'}).json())
            self.assertEqual(first.json(), c.post(path,json={'email':email}).json())
            self.assertEqual(len(mail.mailbox),1)
            self.assertNotIn(mail.mailbox[0][1],first.text)
            with server.database() as db:
                db.execute('DELETE FROM email_request_limits')
            with patch.object(mail,'send_code',side_effect=TimeoutError), self.assertLogs(mail.logger) as logs:
                self.assertEqual(first.json(),c.post(path,json={'email':email}).json())
            self.assertNotIn(email,str(logs.output))
            with server.database() as db:
                self.assertEqual(db.execute('SELECT count(*) FROM email_codes').fetchone()[0],0)

    def test_rejection_and_log_privacy(self):
        with TestClient(server.app) as c:
            self.assertEqual(c.post('/api/auth/login',content=b'a'*32769).status_code,413)
            token = 'z'*43
            with self.assertLogs('uvicorn.error',level='INFO') as logs:
                self.assertEqual(c.get('/api/arrivals/ack/'+token).status_code,404)
            self.assertNotIn(token,str(logs.output))

    def test_startup_recovery_migration_and_restore(self):
        server.init_database()
        with server.database() as db:
            db.execute("INSERT INTO users VALUES ('tester','test@example.test','dummy')")
            db.execute("""INSERT INTO arrival_checks(owner,id,stop,traveler,deadline,phone,status)
                VALUES ('tester','a','Synthetic stop','Example',?,'+12025550100','scheduled')""",(time.time()+600,))
            db.execute("""INSERT INTO sos(user_id,id,data,active) VALUES ('tester','b',?,1)""",
                       ('{"timestamp":"2026-01-01","type":"sos"}',))
        for _ in range(2):
            with TestClient(server.app) as c:
                for attempt in range(50):
                    if c.get('/api/ready').is_success:
                        break
                    time.sleep(.02)
                self.assertEqual(c.get('/api/ready').status_code,200)
                with server.database() as db:
                    row=db.execute('SELECT * FROM arrival_checks').fetchone()
                    self.assertEqual(row['phone'],'')
                    self.assertNotIn('Synthetic',row['private_data'])
                    self.assertEqual(alerts.read_journey(db,row)['stop'],'Synthetic stop')
                    self.assertTrue(db.execute('SELECT data FROM sos').fetchone()[0].startswith('fernet:'))
                    db.execute('UPDATE worker_health SET heartbeat=1')
                self.assertEqual(c.get('/api/ready').status_code,503)
                self.assertFalse(monitor.report(Path(server.DB_PATH))['heartbeat_ok'])
        archive=backup_service.snapshot(Path(server.DB_PATH),self.root/'archives')
        target=self.root/'restore.db'
        backup_service.restore(archive,target)
        with patch.object(server,'DB_PATH',str(target)):
            server.init_database()
            self.assertEqual(server.active_sos('tester')['active_alerts'][0]['type'],'sos')
            with patch.dict(os.environ,{'AROVATE_DATA_KEY':Fernet.generate_key().decode()}):
                with self.assertRaises(InvalidToken):
                    server.init_database()

    def test_real_worker_loop_after_restart_with_fake_provider(self):
        import json
        import io
        import uuid
        owner = str(uuid.uuid4())
        server.init_database()
        with server.database() as db:
            db.execute("INSERT INTO users VALUES (?,'test@example.test','unused')",(owner,))
            db.execute("""INSERT INTO arrival_checks(owner,id,stop,traveler,deadline,phone,status)
                VALUES (?,'restart','Demo','Tester',?,'+12025550101','scheduled')""",
                       (owner,time.time()-620))
        sid='SM'+'3'*32
        transport=alerts.urlopen
        transport.side_effect=[io.BytesIO(json.dumps({'status':'delivered','sid':sid}).encode())]
        with patch.dict(os.environ,{'AROVATE_ENV':'staging','AROVATE_SMS_MODE':'twilio',
              'AROVATE_EMAIL_MODE':'disabled','AROVATE_PUBLIC_ORIGIN':'https://example.test',
              'AROVATE_DB_PATH':server.DB_PATH,'TWILIO_ACCOUNT_SID':'AC'+'1'*32,
              'TWILIO_FROM_NUMBER':'+12025550100','TWILIO_AUTH_TOKEN':'synthetic',
              'AROVATE_ARRIVAL_RECIPIENTS':owner+':+12025550101'}), patch('os.umask'):
            for _ in range(2):
                with TestClient(server.app) as client:
                    for attempt in range(100):
                        if client.get('/api/ready').is_success:
                            break
                        time.sleep(.02)
                    summary=monitor.report(Path(server.DB_PATH))
                    self.assertTrue(summary['heartbeat_ok'])
                    self.assertEqual(summary['last_hour'],{'delivered':1})
                    self.assertEqual(summary['overdue'],0)
        transport.assert_called_once()

    def test_invited_registration(self):
        with TestClient(server.app) as client, patch.dict(os.environ, {'AROVATE_ENV':'staging', 'AROVATE_PILOT_EMAILS':'pilot@example.test'}):
            for address, status in [('other@example.test',403),('pilot@example.test',201)]:
                response = client.post('/api/auth/register',json={'email':address,'password':'synthetic-password'})
                self.assertEqual(response.status_code,status)

    def test_modes(self):
        with patch.dict(os.environ,{'AROVATE_EMAIL_MODE':'smtp'}):
            with self.assertRaises(ValueError):
                runtime.validate()
        with patch.dict(os.environ,{'AROVATE_ENV':'production','AROVATE_EMAIL_MODE':'disabled',
                                   'AROVATE_DB_PATH':'/data/pilot.db','AROVATE_PUBLIC_ORIGIN':'https://pilot.example.test'}):
            runtime.validate()
            for key,value in [('AROVATE_CORS_ORIGINS','*'),('AROVATE_PUBLIC_ORIGIN','http://localhost'),
                              ('AROVATE_DATA_KEY',''),('AROVATE_SMS_MODE','twilio')]:
                with patch.dict(os.environ,{key:value}),self.assertRaises(ValueError):
                    runtime.validate()
