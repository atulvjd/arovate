"""Authenticated encryption for cloud backups and private report payloads."""
import json
import os
import tempfile
from pathlib import Path

from cryptography.fernet import Fernet

PREFIX = 'fernet:v1:'


def load_cipher(database_path):
    configured = os.getenv('AROVATE_DATA_KEY')
    if configured:
        return Fernet(configured.encode())
    path = Path(database_path + '.key')
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as key_file:
            temporary = Path(key_file.name)
            key_file.write(Fernet.generate_key())
            key_file.flush()
            os.fsync(key_file.fileno())
        try:
            # Publish only a fully written key, without replacing a concurrent writer.
            try:
                os.link(temporary, path)
            except FileExistsError:
                pass
        finally:
            temporary.unlink()
    return Fernet(path.read_bytes())


def seal(cipher, value, context):
    envelope = json.dumps({'context': context, 'value': value}).encode()
    return PREFIX + cipher.encrypt(envelope).decode()


def unseal(cipher, value, context):
    if not value.startswith(PREFIX):
        return json.loads(value)
    envelope = json.loads(cipher.decrypt(value[len(PREFIX):].encode()))
    if envelope.get('context') != context:
        raise ValueError('Encrypted record ownership does not match')
    return envelope['value']


def migrate(db, cipher):
    for row in db.execute('SELECT user_id, data FROM backups').fetchall():
        context = 'backup:' + row['user_id']
        value = unseal(cipher, row['data'], context)
        if not row['data'].startswith(PREFIX):
            db.execute('UPDATE backups SET data = ? WHERE user_id = ?',
                       (seal(cipher, value, context), row['user_id']))
    for row in db.execute('SELECT user_id, id, data FROM reports').fetchall():
        context = 'report:' + row['user_id'] + ':' + row['id']
        value = unseal(cipher, row['data'], context)
        if not row['data'].startswith(PREFIX):
            db.execute('UPDATE reports SET data = ? WHERE user_id = ? AND id = ?',
                       (seal(cipher, value, context), row['user_id'], row['id']))
