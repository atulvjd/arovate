"""Local backend setup and operations. No shell evaluation of configuration."""
import argparse
import importlib.util
import os
from pathlib import Path
import re
import subprocess
import sys
import venv

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / 'backend'
ENV = BACKEND / '.env'
PYTHON = BACKEND / '.venv' / 'bin' / 'python'


def load_environment():
    if not ENV.exists():
        raise ValueError('Run setup first to create backend/.env.')
    # Simple KEY=value format, with optional matching quotes. Never execute it.
    for number, line in enumerate(ENV.read_text().splitlines(), 1):
        line = line.strip()
        if not line or line.startswith('#'):
            continue
        key, separator, value = line.partition('=')
        key, value = key.strip(), value.strip()
        if not separator or not re.fullmatch(r'[A-Z][A-Z0-9_]*', key):
            raise ValueError(f'Invalid configuration at backend/.env line {number}.')
        if value.startswith(('"', "'")):
            if len(value) < 2 or value[-1] != value[0]:
                raise ValueError(f'Unclosed quote at backend/.env line {number}.')
            value = value[1:-1]
        os.environ.setdefault(key, value)
    path = Path(os.environ.get('AROVATE_DB_PATH') or 'backend/data/arovate.sqlite3')
    os.environ['AROVATE_DB_PATH'] = str(path if path.is_absolute() else ROOT / path)


def setup(dev=False):
    if sys.version_info < (3, 12):
        raise ValueError('Use Python 3.12 or newer for setup.')
    if not ENV.exists():
        with open(ENV, 'x', opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
            file.write((BACKEND / '.env.example').read_text())
    if not PYTHON.exists():
        venv.EnvBuilder(with_pip=True).create(BACKEND / '.venv')
    requirements = BACKEND / ('requirements-dev.txt' if dev else 'requirements.txt')
    subprocess.run([str(PYTHON), '-m', 'pip', 'install', '-r', str(requirements)], check=True)
    print('Backend environment ready. Edit backend/.env, then run backend/manage.py check or run.')


def check(require_providers=False):
    from runtime import validate
    from backup_service import validate_backup_config
    from account_recovery import email_enabled
    from arrival_alerts import public_origin, sms_config, sms_enabled
    validate()
    validate_backup_config()
    from cryptography.fernet import Fernet
    errors = []
    sms_keys = ('TWILIO_ACCOUNT_SID', 'TWILIO_AUTH_TOKEN', 'TWILIO_FROM_NUMBER')
    sms_present = any(os.getenv(key) for key in sms_keys)
    sms_ready = bool(sms_config())
    print('SMS: ' + ('configured (delivery unverified)' if sms_enabled() else 'unavailable'))
    if sms_present and not sms_ready:
        errors.append('Complete the Twilio account, token and E.164 sender settings.')
    recipients = [pair.strip() for pair in os.getenv('AROVATE_ARRIVAL_RECIPIENTS', '').split(',') if pair.strip()]
    from uuid import UUID
    for pair in recipients:
        owner, _, phone = pair.partition(':')
        try:
            UUID(owner)
            if not re.fullmatch(r'\+[1-9][0-9]{7,14}', phone):
                raise ValueError()
        except ValueError:
            errors.append('Recipient entries must be ACCOUNT_UUID:+COUNTRYCODEPHONENUMBER.')
            break
    print('Approved recipient entries: ' + str(len(recipients)))
    origin_ready = bool(public_origin())
    print('Acknowledgement / backup escalation: ' + ('configured' if origin_ready else 'unavailable'))
    if os.getenv('AROVATE_PUBLIC_ORIGIN') and not origin_ready:
        errors.append('Public origin must be an HTTPS origin without a path, credentials or query.')
    host, sender = os.getenv('AROVATE_SMTP_HOST'), os.getenv('AROVATE_MAIL_FROM')
    email_ready = bool(host and sender)
    print('Email: ' + ('configured (delivery unverified)' if email_enabled() else 'unavailable'))
    if bool(host) != bool(sender):
        errors.append('Set both SMTP host and mail sender.')
    if bool(os.getenv('AROVATE_SMTP_USER')) != bool(os.getenv('AROVATE_SMTP_PASSWORD')):
        errors.append('Set both SMTP username and password, or leave both empty.')
    try:
        if not 1 <= int(os.getenv('AROVATE_SMTP_PORT', '465')) <= 65535:
            raise ValueError()
    except ValueError:
        errors.append('SMTP port must be between 1 and 65535.')
    key = os.getenv('AROVATE_DATA_KEY')
    support = os.getenv('AROVATE_SUPPORT_EMAIL', '').strip()
    if support and not re.fullmatch(r'[A-Za-z0-9._+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}', support):
        errors.append('Support email must be a valid contact address, or left empty.')
    if key:
        try:
            Fernet(key.encode())
        except (ValueError, TypeError):
            errors.append('Data encryption key must be a valid Fernet key.')
    print('Encryption key: ' + ('environment' if key else 'persistent database sidecar; preserve it for restores'))
    if require_providers and not (sms_enabled() and recipients and origin_ready and email_ready and email_enabled()):
        errors.append('Provider readiness requires SMS, approved recipients, HTTPS origin and email.')
    for error in errors:
        print('Configuration error: ' + error, file=sys.stderr)
    return not errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest='command', required=True)
    install = commands.add_parser('setup', help='Create an isolated environment and install pinned dependencies')
    install.add_argument('--dev', action='store_true')
    doctor = commands.add_parser('check', help='Validate configuration without sending messages')
    doctor.add_argument('--require-providers', action='store_true')
    run = commands.add_parser('run', help='Validate, initialize storage and start the API and alert worker')
    run.add_argument('--host', default='127.0.0.1')
    run.add_argument('--port', type=int, default=8001)
    snapshot = commands.add_parser('backup', help='Create an integrity-checked SQLite snapshot')
    snapshot.add_argument('destination', type=Path)
    args = parser.parse_args()
    if args.command == 'setup':
        setup(args.dev)
        return
    if PYTHON.exists() and Path(sys.prefix).resolve() != PYTHON.parent.parent.resolve():
        os.execv(str(PYTHON), [str(PYTHON), str(Path(__file__).resolve()), *sys.argv[1:]])
    load_environment()
    if args.command in {'check', 'run'} and any(importlib.util.find_spec(name) is None for name in ('fastapi', 'uvicorn', 'cryptography')):
        raise ValueError('Backend dependencies are missing. Run setup with Python 3.12 or newer.')
    if args.command == 'backup':
        from backup_db import backup
        backup(Path(os.environ['AROVATE_DB_PATH']), args.destination)
        print('Snapshot created. Preserve the matching encryption key separately.')
    elif check(getattr(args, 'require_providers', False)):
        if args.command == 'run':
            if not 1 <= args.port <= 65535:
                raise ValueError('Port must be between 1 and 65535.')
            os.chdir(ROOT)
            os.execv(sys.executable, [sys.executable, '-m', 'uvicorn', 'backend.server:app',
                                    '--host', args.host, '--port', str(args.port), '--no-proxy-headers', '--no-access-log', '--limit-concurrency', '64'])
    else:
        return 1
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        # Avoid exposing provider secrets or configuration values in errors.
        print(f'Backend command failed ({type(error).__name__}). ' +
              (str(error) if isinstance(error, ValueError) else 'Check dependencies, permissions and connectivity.'), file=sys.stderr)
        sys.exit(1)
