"""Single-use email verification and password recovery codes."""
import hashlib
from collections import deque
import logging
import os
import secrets
import smtplib
import ssl
import time
from email.message import EmailMessage

from fastapi import BackgroundTasks, APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

logger = logging.getLogger(__name__)


class RecoveryEmail(BaseModel):
    email: str = Field(min_length=3, max_length=254)


class EmailCode(BaseModel):
    code: str = Field(min_length=32, max_length=128)


class PasswordReset(EmailCode):
    password: str = Field(min_length=10, max_length=128)


def init_recovery(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS email_codes (
        digest TEXT PRIMARY KEY,
        owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        purpose TEXT NOT NULL, expires REAL NOT NULL
      );
      CREATE TABLE IF NOT EXISTS verified_emails (
        owner TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
      );
      CREATE TABLE IF NOT EXISTS email_request_limits (
        email TEXT NOT NULL, purpose TEXT NOT NULL, requested REAL NOT NULL,
        PRIMARY KEY(email, purpose)
      );
    """)


# Explicitly selected, process-local development mailbox, never exposed over HTTP.
mailbox = deque(maxlen=10)


def email_enabled():
    if os.getenv('AROVATE_ENV') in ('staging','production'):
        return bool(os.getenv('AROVATE_EMAIL_MODE') == 'smtp' and os.getenv('AROVATE_SMTP_HOST') and os.getenv('AROVATE_MAIL_FROM'))
    return os.getenv('AROVATE_EMAIL_MODE') == 'memory'


def send_code(email, code, purpose):
    if not email_enabled():
        raise OSError('Mail disabled')
    if os.getenv('AROVATE_EMAIL_MODE') == 'memory':
        mailbox.append((email,code,purpose))
        return

    message = EmailMessage()
    message['From'] = os.environ['AROVATE_MAIL_FROM']
    message['To'] = email
    message['Subject'] = 'AroVate email verification' if purpose == 'verify' else 'AroVate password reset'
    message.set_content(
        f"Your AroVate {purpose} code expires in 15 minutes:\n\n{code}\n\n"
        "Enter this single-use code in Account & backup. Never forward it. "
        "If you did not request it, you can ignore this email."
    )
    with smtplib.SMTP_SSL(os.environ['AROVATE_SMTP_HOST'],
                          int(os.getenv('AROVATE_SMTP_PORT', '465')),
                          context=ssl.create_default_context(), timeout=10) as smtp:
        if os.getenv('AROVATE_SMTP_USER'):
            smtp.login(os.environ['AROVATE_SMTP_USER'], os.environ['AROVATE_SMTP_PASSWORD'])
        smtp.send_message(message)


def router_for(database, current_user, auth_limit, password_hash):
    router = APIRouter(prefix='/api/auth')
    generic = {'message': 'If eligible, an email has been requested. Check your inbox for a code.'}

    def issue(email, owner, purpose, tasks):
        if not email_enabled():
            raise HTTPException(503, 'Email services are unavailable on this server.')
        code = secrets.token_urlsafe(32)
        digest = hashlib.sha256(code.encode()).hexdigest()
        now = time.time()
        with database() as db:
            db.execute('BEGIN IMMEDIATE')
            db.execute('DELETE FROM email_request_limits WHERE requested < ?', (now - 86400,))
            row = db.execute('SELECT requested FROM email_request_limits WHERE email = ? AND purpose = ?', (email, purpose)).fetchone()
            if row and now - row[0] < 60:
                return generic
            db.execute('INSERT OR REPLACE INTO email_request_limits VALUES (?, ?, ?)', (email, purpose, now))
            db.execute('DELETE FROM email_codes WHERE expires < ?', (now,))
            if owner:
                db.execute('DELETE FROM email_codes WHERE owner = ? AND purpose = ?', (owner, purpose))
                db.execute('INSERT INTO email_codes VALUES (?, ?, ?, ?)', (digest, owner, purpose, now + 900))
        if owner:
            tasks.add_task(deliver, email, code, purpose, digest)
        return generic

    def deliver(email, code, purpose, digest):
        try:
            send_code(email, code, purpose)
        except (OSError, ValueError, smtplib.SMTPException):
            with database() as db:
                db.execute('DELETE FROM email_codes WHERE digest = ?', (digest,))
            logger.warning('{"event":"email_submission_failed"}')

    @router.get('/email-status')
    def email_status(owner=Depends(current_user)):
        with database() as db:
            verified = db.execute('SELECT 1 FROM verified_emails WHERE owner = ?', (owner,)).fetchone()
        return {'verified': bool(verified)}

    @router.post('/request-verification', dependencies=[Depends(auth_limit)])
    def request_verification(tasks: BackgroundTasks, owner=Depends(current_user)):
        with database() as db:
            email = db.execute('SELECT email FROM users WHERE id = ?', (owner,)).fetchone()[0]
        return issue(email, owner, 'verify', tasks)

    @router.post('/request-reset', dependencies=[Depends(auth_limit)])
    def request_reset(body: RecoveryEmail, tasks: BackgroundTasks):
        email = body.email.strip().lower()
        with database() as db:
            row = db.execute('SELECT id FROM users WHERE email = ?', (email,)).fetchone()
        return issue(email, row[0] if row else None, 'reset', tasks)

    @router.post('/verify-email', dependencies=[Depends(auth_limit)])
    def verify_email(body: EmailCode, owner=Depends(current_user)):
        digest = hashlib.sha256(body.code.encode()).hexdigest()
        with database() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT owner FROM email_codes WHERE digest = ? AND purpose = 'verify' AND expires > ?", (digest, time.time())).fetchone()
            if not row or row[0] != owner:
                raise HTTPException(400, 'Code is invalid or expired.')
            db.execute('INSERT OR IGNORE INTO verified_emails VALUES (?)', (owner,))
            db.execute('DELETE FROM email_codes WHERE digest = ?', (digest,))
        return {'message': 'Email verified.'}

    @router.post('/reset-password', dependencies=[Depends(auth_limit)])
    def reset_password(body: PasswordReset):
        digest = hashlib.sha256(body.code.encode()).hexdigest()
        hashed = password_hash(body.password)
        with database() as db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute("SELECT owner FROM email_codes WHERE digest = ? AND purpose = 'reset' AND expires > ?", (digest, time.time())).fetchone()
            if not row:
                raise HTTPException(400, 'Code is invalid or expired.')
            owner = row[0]
            db.execute('UPDATE users SET password = ? WHERE id = ?', (hashed, owner))
            db.execute('DELETE FROM sessions WHERE user_id = ?', (owner,))
            db.execute('DELETE FROM email_codes WHERE owner = ?', (owner,))
        return {'message': 'Password changed. Sign in again on your devices.'}

    return router
