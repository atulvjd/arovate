"""AroVate API. Run with uvicorn backend.server:app --port 8001.

SOS endpoints record events only. They do not contact emergency services.
"""
from __future__ import annotations

from contextlib import asynccontextmanager, contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Optional
import asyncio
import hashlib
import logging
import re
import hmac
import json
import os
import secrets
import sqlite3
import time
import uuid

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import AwareDatetime, BaseModel, Field, JsonValue, field_validator

if __package__:
    from .backup_service import run_backups, validate_backup_config
    from .runtime import Guard, hosted, validate
    from .arrival_alerts import migrate_journeys, worker_ready, sms_enabled, public_origin
    from .account_recovery import email_enabled
    from .private_records import load_cipher, seal, unseal, migrate
    from .account_recovery import init_recovery, router_for as recovery_router
    from .arrival_alerts import init_arrivals, router_for, run_arrivals
    from .public_pages import router as public_pages_router
else:
    from backup_service import run_backups, validate_backup_config
    from runtime import Guard, hosted, validate
    from arrival_alerts import migrate_journeys, worker_ready, sms_enabled, public_origin
    from account_recovery import email_enabled
    from private_records import load_cipher, seal, unseal, migrate
    from account_recovery import init_recovery, router_for as recovery_router
    from arrival_alerts import init_arrivals, router_for, run_arrivals
    from public_pages import router as public_pages_router

DB_PATH = os.environ.get("AROVATE_DB_PATH", str(Path(__file__).with_name("data") / "arovate.sqlite3"))
SESSION_SECONDS = 60 * 60 * 24 * 7


@contextmanager
def database():
    Path(DB_PATH).parent.mkdir(parents=True, exist_ok=True)
    connection = sqlite3.connect(DB_PATH, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA secure_delete = ON")
    try:
        with connection:
            yield connection
    finally:
        connection.close()


def init_database():
    with database() as db:
        if db.execute('PRAGMA user_version').fetchone()[0] > 11:
            raise RuntimeError('Newer database version detected')
        db.executescript("""
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          expires REAL NOT NULL);
        CREATE TABLE IF NOT EXISTS backups (
          user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
          revision INTEGER NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS reports (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          id TEXT NOT NULL, data TEXT NOT NULL, created_at TEXT NOT NULL,
          PRIMARY KEY(user_id, id));
        CREATE TABLE IF NOT EXISTS sos (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          id TEXT NOT NULL, data TEXT NOT NULL, active INTEGER NOT NULL,
          PRIMARY KEY(user_id, id));
        CREATE TABLE IF NOT EXISTS auth_attempts (
          client TEXT PRIMARY KEY, attempts INTEGER NOT NULL, reset_at REAL NOT NULL);
        CREATE INDEX IF NOT EXISTS sos_by_owner_and_state ON sos(user_id, active);
        """)
        init_arrivals(db)
        init_recovery(db)
        db.execute('BEGIN IMMEDIATE')
        cipher = load_cipher(DB_PATH)
        migrate(db, cipher)
        migrate_journeys(db, cipher)
        if 'started' not in {row[1] for row in db.execute('PRAGMA table_info(sos)')}:
            db.execute('ALTER TABLE sos ADD COLUMN started TEXT')
        for row in db.execute('SELECT * FROM sos'):
            context = 'sos:' + row['user_id'] + ':' + row['id']
            event = unseal(cipher, row['data'], context)
            if row['started'] is None:
                db.execute('UPDATE sos SET data=?, started=? WHERE user_id=? AND id=?',
                           (seal(cipher,event,context), event['timestamp'], row['user_id'], row['id']))
        db.execute('CREATE INDEX IF NOT EXISTS sos_history ON sos(user_id,started,id)')
        db.execute('DELETE FROM worker_health')
        db.execute('PRAGMA user_version=11')


@asynccontextmanager
async def lifespan(app):
    logging.getLogger('uvicorn.access').disabled = True
    validate()
    validate_backup_config()
    if hosted():
        os.umask(0o077)
    init_database()
    stop = asyncio.Event()
    snapshots = asyncio.create_task(run_backups(DB_PATH, stop))
    worker = asyncio.create_task(run_arrivals(database, stop))
    app.state.worker = worker
    try:
        yield
    finally:
        stop.set()
        await asyncio.gather(worker, snapshots)


app = FastAPI(title="AroVate API", version="2.1.0", lifespan=lifespan, docs_url=None if hosted() else "/docs", redoc_url=None, openapi_url=None if hosted() else "/openapi.json")
app.include_router(public_pages_router)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in os.environ.get("AROVATE_CORS_ORIGINS", "" if hosted() else "http://localhost:8081,http://localhost:3000").split(",") if origin.strip()],
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
@app.exception_handler(RequestValidationError)
async def validation_error(request, exception):
    # Validation responses must never echo passwords, recovery codes, or medical data.
    return JSONResponse(status_code=422, content={"detail": "Check the required fields and their formats."})


@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
    return response


app.add_middleware(Guard)

security = HTTPBearer(auto_error=False)


def now():
    return datetime.now(timezone.utc).isoformat()


def token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def password_hash(password, salt=None):
    salt = salt or secrets.token_hex(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode(), bytes.fromhex(salt), 600_000).hex()
    return f"{salt}:{digest}"


def current_user(credentials: Optional[HTTPAuthorizationCredentials] = Depends(security)):
    if credentials is None:
        raise HTTPException(401, "Sign in to use cloud features.")
    with database() as db:
        row = db.execute("SELECT user_id FROM sessions WHERE token_hash = ? AND expires > ?", (token_hash(credentials.credentials), time.time())).fetchone()
    if row is None:
        raise HTTPException(401, "Session expired. Please sign in again.")
    return row["user_id"]


app.include_router(router_for(database, current_user))


def auth_limit(request: Request):
    # Use the direct peer address; do not trust arbitrary forwarded headers.
    client = request.client.host if request.client else "local"
    timestamp = time.time()
    with database() as db:
        db.execute("DELETE FROM auth_attempts WHERE reset_at < ?", (timestamp,))
        db.execute("INSERT INTO auth_attempts VALUES (?, 1, ?) ON CONFLICT(client) DO UPDATE SET attempts = attempts + 1", (client, timestamp + 60))
        attempts = db.execute("SELECT attempts FROM auth_attempts WHERE client = ?", (client,)).fetchone()[0]
    if attempts > 20:
        raise HTTPException(429, "Too many sign-in attempts. Try again in one minute.")


class Credentials(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=10, max_length=128)

    @field_validator("email")
    @classmethod
    def valid_email(cls, value):
        value = value.strip().lower()
        if not re.fullmatch(r"[a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,}", value):
            raise ValueError("Enter a valid email address")
        return value


def create_session(user_id, email, expected_password):
    token = secrets.token_urlsafe(32)
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        current = db.execute("SELECT password FROM users WHERE id = ?", (user_id,)).fetchone()
        if current is None or not hmac.compare_digest(current["password"], expected_password):
            raise HTTPException(401, "Account credentials changed. Please sign in again.")
        db.execute("DELETE FROM sessions WHERE expires <= ?", (time.time(),))
        db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (token_hash(token), user_id, time.time() + SESSION_SECONDS))
    return {"token": token, "user": {"id": user_id, "email": email}, "expires_in": SESSION_SECONDS}


app.include_router(recovery_router(database, current_user, auth_limit, password_hash))


@app.post("/api/auth/register", status_code=201, dependencies=[Depends(auth_limit)])
def register(credentials: Credentials):
    if hosted():
        invited = {item.strip().lower() for item in os.getenv('AROVATE_PILOT_EMAILS', '').split(',')}
        if credentials.email not in invited:
            raise HTTPException(403, 'Registration is limited to pilot accounts.')
    user_id = str(uuid.uuid4())
    hashed = password_hash(credentials.password)
    try:
        with database() as db:
            db.execute("INSERT INTO users VALUES (?, ?, ?)", (user_id, credentials.email, hashed))
    except sqlite3.IntegrityError:
        raise HTTPException(409, "An account with this email already exists.")
    return create_session(user_id, credentials.email, hashed)


@app.post("/api/auth/login", dependencies=[Depends(auth_limit)])
def login(credentials: Credentials):
    with database() as db:
        row = db.execute("SELECT * FROM users WHERE email = ?", (credentials.email,)).fetchone()
    # Perform the expensive hash even when the account does not exist.
    salt = row["password"].split(":")[0] if row else "0" * 32
    candidate = password_hash(credentials.password, salt)
    if row is None or not hmac.compare_digest(candidate, row["password"]):
        raise HTTPException(401, "Email or password is incorrect.")
    return create_session(row["id"], row["email"], row["password"])


@app.post("/api/auth/logout")
def logout(user_id=Depends(current_user), credentials: HTTPAuthorizationCredentials = Depends(security)):
    with database() as db:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash(credentials.credentials),))
    return {"message": "Signed out"}


@app.delete("/api/account")
def delete_account(user_id=Depends(current_user)):
    with database() as db:
        db.execute(
            "DELETE FROM email_request_limits WHERE email = (SELECT email FROM users WHERE id = ?)",
            (user_id,),
        )
        db.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return {"message": "Cloud account and associated data deleted"}


class Backup(BaseModel):
    revision: int = Field(ge=0)
    data: dict[str, JsonValue]

    @field_validator("data")
    @classmethod
    def bounded_data(cls, value):
        if len(json.dumps(value).encode()) > 1_000_000:
            raise ValueError("Backup exceeds 1 MB")
        allowed = {"userProfile", "trips", "trustedContacts", "incidentReports", "savedPlaces", "sosSettings", "language", "theme"}
        if set(value) - allowed:
            raise ValueError("Unsupported backup fields")
        return value


@app.get("/api/backup")
def get_backup(user_id=Depends(current_user)):
    with database() as db:
        row = db.execute("SELECT * FROM backups WHERE user_id = ?", (user_id,)).fetchone()
    if not row:
        return {"revision": 0, "data": None, "updated_at": None}
    return {"revision": row["revision"], "data": unseal(load_cipher(DB_PATH), row["data"], "backup:" + user_id), "updated_at": row["updated_at"]}


@app.put("/api/backup")
def save_backup(backup: Backup, user_id=Depends(current_user)):
    updated_at = now()
    with database() as db:
        # Compare and write within the same transaction, including first insert.
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT revision FROM backups WHERE user_id = ?", (user_id,)).fetchone()
        revision = row[0] if row else 0
        if backup.revision != revision:
            raise HTTPException(409, "Cloud data changed. Reload cloud status before uploading again.")
        db.execute("INSERT INTO backups VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET revision=excluded.revision, data=excluded.data, updated_at=excluded.updated_at", (user_id, revision + 1, seal(load_cipher(DB_PATH), backup.data, "backup:" + user_id), updated_at))
    return {"revision": revision + 1, "updated_at": updated_at}


class IncidentReport(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    category: Literal["theft", "harassment", "danger", "unsafe-feeling", "other"]
    location: str = Field(min_length=2, max_length=300)
    description: str = Field(min_length=5, max_length=3000)
    timestamp: datetime
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @field_validator("location", "description")
    @classmethod
    def not_blank(cls, value):
        if not value.strip():
            raise ValueError("Must not be blank")
        return value.strip()


@app.put("/api/reports/{report_id}")
def submit_report(report_id: str, report: IncidentReport, user_id=Depends(current_user)):
    if report_id != report.id:
        raise HTTPException(422, "Report ID does not match")
    payload = {**report.model_dump(mode="json"), "status": "pending", "received_at": now()}
    with database() as db:
        db.execute("INSERT OR IGNORE INTO reports VALUES (?, ?, ?, ?)", (user_id, report_id, seal(load_cipher(DB_PATH), payload, "report:" + user_id + ":" + report_id), now()))
        row = db.execute("SELECT id, data FROM reports WHERE user_id = ? AND id = ?", (user_id, report_id)).fetchone()
    return unseal(load_cipher(DB_PATH), row["data"], "report:" + user_id + ":" + report_id)


@app.get("/api/reports")
def get_reports(user_id=Depends(current_user)):
    with database() as db:
        rows = db.execute("SELECT id, data FROM reports WHERE user_id = ? ORDER BY created_at DESC LIMIT 100", (user_id,)).fetchall()
    return {"reports": [unseal(load_cipher(DB_PATH), row["data"], "report:" + user_id + ":" + row["id"]) for row in rows]}


class SOSAlert(BaseModel):
    id: str = Field(min_length=1, max_length=100)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    type: Literal["sos", "silent_sos"] = "sos"
    started_at: Optional[AwareDatetime] = None
    status: Literal["active", "resolved"] = "active"


def read_sos(row, owner):
    return unseal(load_cipher(DB_PATH), row['data'], 'sos:'+owner+':'+row['id'])


@app.put("/api/sos/{alert_id}")
def record_sos(alert_id: str, alert: SOSAlert, user_id=Depends(current_user)):
    if alert_id != alert.id:
        raise HTTPException(422, "Alert ID does not match")
    timestamp = now()
    active = alert.status == "active"
    payload = {
        **alert.model_dump(exclude={"started_at"}),
        "timestamp": alert.started_at.astimezone(timezone.utc).isoformat() if alert.started_at else timestamp,
        "delivery": "recorded_only",
    }
    if not active:
        payload["resolved_at"] = timestamp
    with database() as db:
        db.execute("INSERT OR IGNORE INTO sos(user_id,id,data,active) VALUES (?, ?, ?, ?)", (user_id, alert_id, seal(load_cipher(DB_PATH), payload, 'sos:'+user_id+':'+alert_id), int(active)))
        db.execute("UPDATE sos SET started=? WHERE user_id=? AND id=? AND started IS NULL", (payload['timestamp'],user_id,alert_id))
        row = db.execute("SELECT data, active, id FROM sos WHERE user_id = ? AND id = ?", (user_id, alert_id)).fetchone()
        if not active and row["active"]:
            previous = read_sos(row,user_id)
            previous.update(status="resolved", resolved_at=timestamp)
            db.execute("UPDATE sos SET active = 0, data = ? WHERE user_id = ? AND id = ?", (seal(load_cipher(DB_PATH), previous, 'sos:'+user_id+':'+alert_id), user_id, alert_id))
            return {**previous, "message": "Event saved. No emergency service or contact has been notified."}
    return {**read_sos(row,user_id), "status": "active" if row[1] else "resolved", "message": "Event saved. No emergency service or contact has been notified."}


@app.post("/api/sos/deactivate/{alert_id}")
def deactivate_sos(alert_id: str, user_id=Depends(current_user)):
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            "SELECT data, active, id FROM sos WHERE user_id = ? AND id = ?",
            (user_id, alert_id),
        ).fetchone()
        if row is None:
            raise HTTPException(404, "Alert not found")
        payload = read_sos(row,user_id)
        if row["active"]:
            payload["resolved_at"] = now()
            payload["status"] = "resolved"
            db.execute(
                "UPDATE sos SET active = 0, data = ? WHERE user_id = ? AND id = ?",
                (seal(load_cipher(DB_PATH), payload, 'sos:'+user_id+':'+alert_id), user_id, alert_id),
            )
    return {
        "id": alert_id, "status": "resolved", "delivery": "recorded_only",
        "resolved_at": payload.get("resolved_at"),
    }


@app.get("/api/sos")
def sos_history(
    response: Response,
    limit: int = Query(default=25, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    user_id=Depends(current_user),
):
    response.headers["Cache-Control"] = "no-store"
    with database() as db:
        rows = db.execute(
            """SELECT data, active, id FROM sos WHERE user_id = ?
               ORDER BY started DESC, id DESC
               LIMIT ? OFFSET ?""",
            (user_id, limit + 1, offset),
        ).fetchall()
    events = [
        {
            **read_sos(row,user_id),
            "status": "active" if row["active"] else "resolved",
        }
        for row in rows[:limit]
    ]
    return {"events": events, "next_offset": offset + limit if len(rows) > limit else None}


@app.get("/api/sos/active")
def active_sos(user_id=Depends(current_user)):
    with database() as db:
        rows = db.execute("SELECT data, id FROM sos WHERE user_id = ? AND active = 1", (user_id,)).fetchall()
    return {"active_alerts": [read_sos(row,user_id) for row in rows]}


@app.get("/api/health")
def health():
    with database() as db:
        # Opening a SQLite connection alone can silently create an empty database.
        db.execute("SELECT 1 FROM users LIMIT 1").fetchone()
    return {"status": "healthy", "service": "AroVate API", "emergency_dispatch": False, "automatic_sms": False}


@app.get("/api/capabilities")
def capabilities():
    # Configuration availability only: never imply that provider delivery was verified.
    return {
        "accounts": True, "backups": True, "private_reports": True, "sos_records": True,
        "email": email_enabled(),
        "arrival_sms": sms_enabled(), "contact_acknowledgement": bool(public_origin()),
        "emergency_dispatch": False,
    }


@app.get('/api/ready')
def readiness():
    with database() as db:
        ready = worker_ready(db) and not app.state.worker.done()
    return JSONResponse({'worker_ready':ready}, status_code=200 if ready else 503)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8001, access_log=False, limit_concurrency=64)
