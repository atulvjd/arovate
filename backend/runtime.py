"""Fail closed for hosted configurations and keep request metadata out of logs."""
import ipaddress
import json
import logging
import os
import re
from urllib.parse import urlsplit
from uuid import UUID

from cryptography.fernet import Fernet
from starlette.responses import JSONResponse

HOSTED = ('staging', 'production')


def hosted():
    return os.getenv('AROVATE_ENV') in HOSTED


def public_https(value):
    try:
        url = urlsplit(value)
        host = url.hostname
        if not host or url.scheme != 'https' or url.path not in ('', '/') or url.query or url.fragment or '@' in value or url.port == 0:
            return False
        try:
            return ipaddress.ip_address(host).is_global
        except ValueError:
            return bool(re.fullmatch(r'[a-z0-9.-]+\.[a-z]{2,}', host)) and not host.endswith(('.localhost', '.local'))
    except ValueError:
        return False


def validate():
    env = os.getenv('AROVATE_ENV', 'development')
    sms = os.getenv('AROVATE_SMS_MODE', 'disabled')
    email = os.getenv('AROVATE_EMAIL_MODE', 'disabled')
    if env not in (*HOSTED, 'development', 'test'):
        raise ValueError('Unknown AROVATE_ENV')
    if sms not in ('disabled', 'twilio') or email not in ('disabled', 'smtp', 'memory'):
        raise ValueError('Unsupported provider mode')
    if not hosted() and (sms == 'twilio' or email == 'smtp'):
        raise ValueError('Live transports require a hosted environment')
    if hosted():
        if email == 'memory' or not os.path.isabs(os.getenv('AROVATE_DB_PATH', '')):
            raise ValueError('Hosted API requires absolute database path and no memory email')
        if not public_https(os.getenv('AROVATE_PUBLIC_ORIGIN', '')):
            raise ValueError('Set a public HTTPS API origin')
        for item in os.getenv('AROVATE_CORS_ORIGINS', '').split(','):
            if item.strip() and not public_https(item.strip()):
                raise ValueError('Only explicit HTTPS web origins are supported')
        Fernet(os.getenv('AROVATE_DATA_KEY', '').encode())
    if sms == 'twilio':
        if not (re.fullmatch('AC[0-9a-fA-F]{32}', os.getenv('TWILIO_ACCOUNT_SID','')) and
                os.getenv('TWILIO_AUTH_TOKEN','').strip() and
                re.fullmatch(r'\+[1-9][0-9]{7,14}', os.getenv('TWILIO_FROM_NUMBER',''))):
            raise ValueError('Invalid Twilio settings')
        for pair in os.getenv('AROVATE_ARRIVAL_RECIPIENTS','').split(','):
            owner, _, phone = pair.strip().partition(':')
            if str(UUID(owner)) != owner or not re.fullmatch(r'\+[1-9][0-9]{7,14}', phone):
                raise ValueError('Invalid recipient entry')
    if email == 'smtp':
        if not (os.getenv('AROVATE_SMTP_HOST','').strip() and
                re.fullmatch(r'[^\s@,<>;]+@[^\s@,<>;]+\.[^\s@,<>;]+', os.getenv('AROVATE_MAIL_FROM','')) and
                0 < int(os.getenv('AROVATE_SMTP_PORT','465')) <= 65535 and
                bool(os.getenv('AROVATE_SMTP_USER')) == bool(os.getenv('AROVATE_SMTP_PASSWORD'))):
            raise ValueError('Invalid SMTP settings')


class Guard:
    """Bound incoming data including chunked requests before parsing."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope['type'] != 'http':
            return await self.app(scope, receive, send)
        limit = 1100000 if scope['path'] == '/api/backup' else 32768
        body = bytearray()
        while True:
            chunk = await receive()
            if chunk['type'] == 'http.disconnect':
                return
            if len(body) + len(chunk.get('body', b'')) > limit:
                return await JSONResponse({'detail':'Request too large'}, 413)(scope, receive, send)
            body.extend(chunk.get('body', b''))
            if not chunk.get('more_body'):
                break
        consumed = False
        async def replay():
            nonlocal consumed
            if consumed:
                return await receive()
            consumed = True
            return {'type':'http.request', 'body':bytes(body), 'more_body':False}
        started = False
        async def emit(message):
            nonlocal started
            if message['type'] == 'http.response.start':
                started = True
                if hosted():
                    message['headers'].append((b'strict-transport-security', b'max-age=31536000'))
                logging.getLogger('uvicorn.error').info(json.dumps({
                    'event':'http_response', 'status':message['status'],
                    'route':getattr(scope.get('route'), 'path', 'unknown')
                }))
            await send(message)
        try:
            await self.app(scope, replay, emit)
        except Exception:
            logging.getLogger('uvicorn.error').error('{"event":"request_error"}')
            if not started:
                await JSONResponse({'detail':'Service unavailable'},503)(scope, receive, send)
            else:
                raise RuntimeError('Response interrupted') from None
