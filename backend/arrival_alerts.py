"""Durable, opt-in missed arrival alerts for pilot accounts."""
import asyncio
import base64
import hashlib
import hmac
from http.client import HTTPException as TransportError
import secrets
import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.parse import parse_qsl, urlencode, urlparse
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException, Response, Request as IncomingRequest
from starlette.concurrency import run_in_threadpool
from fastapi.responses import HTMLResponse
from pydantic import AwareDatetime, BaseModel, Field, StrictBool, field_validator, model_validator

GRACE_SECONDS = 600
MAX_SEND_DELAY_SECONDS = 3600
CALLBACK_PATH = "/api/arrivals/twilio/status"
SENDER_ERRORS = {"failed", "undelivered", "canceled"}
logger = logging.getLogger(__name__)


class Arrival(BaseModel):
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,100}$")
    stop: str = Field(min_length=2, max_length=80)
    traveler: str = Field(min_length=2, max_length=60)
    deadline: AwareDatetime
    phone: str = Field(pattern=r"^\+[1-9][0-9]{7,14}$")
    consent: StrictBool
    cab: str = Field(default='', max_length=80)
    backup_phone: str | None = Field(default=None, pattern=r"^\+[1-9][0-9]{7,14}$")
    latitude: float | None = Field(default=None, ge=-90, le=90, allow_inf_nan=False)
    longitude: float | None = Field(default=None, ge=-180, le=180, allow_inf_nan=False)

    @field_validator("stop", "traveler", "cab")
    @classmethod
    def safe_sms_fields(cls, value):
        if (value and not value.isprintable()) or re.search(r"https?://|www\.", value, re.I):
            raise ValueError("Use plain text without links or control characters.")
        return value.strip()

    @model_validator(mode='after')
    def destination_coordinates(self):
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError('Enter both destination coordinates')
        if self.backup_phone == self.phone:
            raise ValueError('Choose a different backup contact')
        return self


class DeadlineChange(BaseModel):
    previous_deadline: AwareDatetime
    deadline: AwareDatetime


def sms_config():
    sid = os.getenv("TWILIO_ACCOUNT_SID", "")
    token = os.getenv("TWILIO_AUTH_TOKEN", "")
    sender = os.getenv("TWILIO_FROM_NUMBER", "")
    if re.fullmatch(r"AC[a-fA-F0-9]{32}", sid) and token and re.fullmatch(r"\+[1-9][0-9]{7,14}", sender):
        return sid, token, sender
    return None


def sms_enabled():
    return (os.getenv("AROVATE_SMS_MODE") == "twilio"
            and os.getenv("AROVATE_ENV") in {"staging", "production"} and bool(sms_config()))


def approved_phones(owner):
    pairs = os.getenv("AROVATE_ARRIVAL_RECIPIENTS", "").split(",")
    return sorted({phone for pair in pairs for account, _, phone in [pair.strip().partition(":")]
                   if account == owner and re.fullmatch(r"\+[1-9][0-9]{7,14}", phone)})


def approved_recipient(owner, phone):
    return phone in approved_phones(owner)


def worker_ready(db):
    row = db.execute("SELECT heartbeat FROM worker_health WHERE id = 1").fetchone()
    return bool(row and 0 <= time.time() - row[0] < 90)


def init_arrivals(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS arrival_checks (
        owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL, stop TEXT NOT NULL, traveler TEXT NOT NULL, deadline REAL NOT NULL, phone TEXT NOT NULL,
        status TEXT NOT NULL, claimed_at REAL,
        PRIMARY KEY(owner, id)
      );
      CREATE INDEX IF NOT EXISTS arrivals_due ON arrival_checks(status, deadline);
      CREATE TABLE IF NOT EXISTS worker_health (id INTEGER PRIMARY KEY, heartbeat REAL NOT NULL);
    """)


    columns = {row[1] for row in db.execute("PRAGMA table_info(arrival_checks)")}
    if "message_sid" not in columns:
        db.execute("ALTER TABLE arrival_checks ADD COLUMN message_sid TEXT")
    if "receipt_checked" not in columns:
        db.execute("ALTER TABLE arrival_checks ADD COLUMN receipt_checked REAL")

    for column, definition in {
        "cab": "TEXT NOT NULL DEFAULT ''", "backup_phone": "TEXT",
        "backup_status": "TEXT", "backup_message_sid": "TEXT", "backup_receipt_checked": "REAL", "backup_claimed_at": "REAL", "acknowledged_at": "REAL",
        "latitude": "REAL", "longitude": "REAL",
        "private_data": "TEXT", "failure_reason": "TEXT", "backup_failure_reason": "TEXT",
    }.items():
        if column not in columns:
            db.execute(f"ALTER TABLE arrival_checks ADD COLUMN {column} {definition}")
    db.execute("""CREATE TABLE IF NOT EXISTS arrival_ack_tokens (
        digest TEXT PRIMARY KEY, owner TEXT NOT NULL, arrival_id TEXT NOT NULL,
        FOREIGN KEY(owner, arrival_id) REFERENCES arrival_checks(owner, id) ON DELETE CASCADE
    )""")
    # A status change and its audit record commit together, including crash recovery.
    db.executescript("""
      CREATE TABLE IF NOT EXISTS arrival_events (
        owner TEXT NOT NULL, arrival_id TEXT NOT NULL, channel TEXT NOT NULL,
        status TEXT NOT NULL, occurred_at REAL NOT NULL DEFAULT (strftime('%s','now')), reason TEXT,
        FOREIGN KEY(owner, arrival_id) REFERENCES arrival_checks(owner, id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS event_history ON arrival_events(owner, arrival_id);
      CREATE INDEX IF NOT EXISTS event_time ON arrival_events(occurred_at);
      CREATE INDEX IF NOT EXISTS primary_receipt ON arrival_checks(message_sid) WHERE message_sid IS NOT NULL;
      CREATE INDEX IF NOT EXISTS secondary_receipt ON arrival_checks(backup_message_sid) WHERE backup_message_sid IS NOT NULL;
      CREATE TRIGGER IF NOT EXISTS arrival_schedule_event AFTER INSERT ON arrival_checks
        WHEN NEW.status = 'scheduled' BEGIN
          INSERT INTO arrival_events(owner,arrival_id,channel,status) VALUES(NEW.owner,NEW.id,'journey','scheduled');
        END;
      CREATE TRIGGER IF NOT EXISTS arrival_extend_event AFTER UPDATE OF deadline ON arrival_checks
        WHEN NEW.deadline > OLD.deadline BEGIN
          INSERT INTO arrival_events(owner,arrival_id,channel,status) VALUES(NEW.owner,NEW.id,'journey','extended');
        END;
      CREATE TRIGGER IF NOT EXISTS arrival_ack_event AFTER UPDATE OF acknowledged_at ON arrival_checks
        WHEN OLD.acknowledged_at IS NULL AND NEW.acknowledged_at IS NOT NULL BEGIN
          INSERT INTO arrival_events(owner,arrival_id,channel,status) VALUES(NEW.owner,NEW.id,'journey','acknowledged');
        END;
    """)
    for prefix, channel in (("", "primary"), ("backup_", "backup")):
        db.execute(f"""CREATE TRIGGER IF NOT EXISTS arrival_{channel}_event
            AFTER UPDATE OF {prefix}status ON arrival_checks
            WHEN OLD.{prefix}status IS NOT NEW.{prefix}status BEGIN
              INSERT INTO arrival_events(owner,arrival_id,channel,status,reason)
              VALUES(NEW.owner,NEW.id,'{channel}',NEW.{prefix}status,NEW.{prefix}failure_reason);
            END""")


if __package__:
    from .private_records import load_cipher, seal, unseal
else:
    from private_records import load_cipher, seal, unseal

PRIVATE_FIELDS = ('stop', 'traveler', 'phone', 'cab', 'backup_phone', 'latitude', 'longitude')


def journey_cipher(db):
    return load_cipher(db.execute('PRAGMA database_list').fetchone()[2])


def read_journey(db, row, cipher=None):
    if not row or row['private_data'] is None:
        return row
    context = 'journey:' + row['owner'] + ':' + row['id']
    details = unseal(cipher or journey_cipher(db), row['private_data'], context)
    return {**dict(row), **{key: details[key] for key in PRIVATE_FIELDS}}


def protect_journey(db, row, cipher=None):
    context = 'journey:' + row['owner'] + ':' + row['id']
    token = seal(cipher or journey_cipher(db), {key: row[key] for key in PRIVATE_FIELDS}, context)
    db.execute("""UPDATE arrival_checks SET stop='', traveler='', phone='', cab='', latitude=NULL,
                  longitude=NULL, backup_phone=?, private_data=? WHERE owner=? AND id=?""",
               ('enabled' if row['backup_phone'] else None, token, row['owner'], row['id']))


def migrate_journeys(db, cipher):
    for row in db.execute('SELECT * FROM arrival_checks'):
        if row['private_data'] is None:
            protect_journey(db, row, cipher)
        else:
            read_journey(db, row, cipher)


def public_status(row):
    return {
        "id": row["id"], "stop": row["stop"], "phone": row["phone"], "status": row["status"],
        "deadline": datetime.fromtimestamp(row["deadline"], timezone.utc).isoformat(),
        "cab": row["cab"], "backup_phone": row["backup_phone"],
        "backup_status": row["backup_status"], "acknowledged_at": row["acknowledged_at"],
        "failure_reason": row["failure_reason"], "backup_failure_reason": row["backup_failure_reason"],
        "claimed_at": row["claimed_at"], "backup_claimed_at": row["backup_claimed_at"],
        "latitude": row["latitude"], "longitude": row["longitude"],
        "alert_after": datetime.fromtimestamp(row["deadline"] + GRACE_SECONDS, timezone.utc).isoformat(),
    }


def router_for(database, current_user):
    router = APIRouter(prefix="/api/arrivals")

    @router.get("")
    def list_arrivals(response: Response, owner=Depends(current_user)):
        response.headers["Cache-Control"] = "no-store"
        with database() as db:
            rows = db.execute(
                """SELECT * FROM arrival_checks WHERE owner = ?
                   ORDER BY CASE status WHEN 'scheduled' THEN 0 WHEN 'submitting' THEN 0 ELSE 1 END,
                     deadline DESC LIMIT 50""", (owner,),
            ).fetchall()
            rows = [read_journey(db, row) for row in rows]
            ready = worker_ready(db)
        return {"arrivals": [public_status(row) for row in rows], "sms_configured": sms_enabled(),
                "acknowledgement_enabled": bool(public_origin()), "worker_ready": ready,
                "approved_phones": approved_phones(owner)}

    @router.put("/{arrival_id}")
    def schedule(arrival_id: str, arrival: Arrival, owner=Depends(current_user)):
        stop = " ".join(arrival.stop.split())
        traveler = " ".join(arrival.traveler.split())
        if arrival_id != arrival.id or len(stop) < 2 or len(traveler) < 2:
            raise HTTPException(422, "Enter a valid itinerary stop.")
        deadline = arrival.deadline.timestamp()
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            existing = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
            if existing:
                existing = read_journey(db, existing)
                if (existing["stop"], existing["traveler"], existing["deadline"], existing["phone"]) != (stop, traveler, deadline, arrival.phone):
                    raise HTTPException(409, "This request ID belongs to another stop.")
                if (existing["cab"], existing["backup_phone"], existing["latitude"], existing["longitude"]) != (arrival.cab.strip(), arrival.backup_phone, arrival.latitude, arrival.longitude):
                    raise HTTPException(409, "This request ID belongs to another journey.")
                return public_status(existing)
            if arrival.backup_phone and (not arrival.consent or not approved_recipient(owner, arrival.backup_phone)):
                raise HTTPException(403, "The backup contact must agree and be enabled for this account.")
            if arrival.backup_phone and not public_origin():
                raise HTTPException(503, "Contact acknowledgement must be configured before backup escalation.")
            if not arrival.consent or not approved_recipient(owner, arrival.phone):
                raise HTTPException(403, "Use a contact who has agreed and has been enabled for this account.")
            if not sms_enabled():
                raise HTTPException(503, "Automatic SMS is unavailable on this server.")
            if os.getenv("AROVATE_ENV") in {"staging", "production"} and not worker_ready(db):
                raise HTTPException(503, "The arrival worker is unavailable. No new alert was scheduled.")
            if not 60 <= deadline - time.time() <= 31 * 86400:
                raise HTTPException(422, "Choose an arrival time between one minute and 31 days from now.")
            count = db.execute(
                "SELECT count(*) FROM arrival_checks WHERE owner = ? AND deadline >= ?",
                (owner, time.time() - 86400),
            ).fetchone()[0]
            if count >= 10:
                raise HTTPException(429, "The pilot supports up to ten upcoming or recent stops per account.")
            db.execute("INSERT INTO arrival_checks (owner, id, stop, traveler, deadline, phone, status, claimed_at) VALUES (?, ?, ?, ?, ?, ?, 'scheduled', NULL)",
                       (owner, arrival_id, stop, traveler, deadline, arrival.phone))
            db.execute("UPDATE arrival_checks SET cab = ?, backup_phone = ?, latitude = ?, longitude = ? WHERE owner = ? AND id = ?",
                       (arrival.cab.strip(), arrival.backup_phone, arrival.latitude, arrival.longitude, owner, arrival_id))
            row = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
            protect_journey(db, row)
        return public_status(row)

    @router.patch("/{arrival_id}/deadline")
    def extend(arrival_id: str, change: DeadlineChange, owner=Depends(current_user)):
        deadline = change.deadline.timestamp()
        previous_deadline = change.previous_deadline.timestamp()
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
            row = read_journey(db, row)
            if row is None:
                raise HTTPException(404, "Arrival check not found.")
            now = time.time()
            if row["status"] != "scheduled" or row["deadline"] <= now - GRACE_SECONDS - MAX_SEND_DELAY_SECONDS:
                raise HTTPException(409, "This alert can no longer be extended. Refresh its status.")
            if row["deadline"] == deadline and deadline > previous_deadline:
                return public_status(row)
            if row["deadline"] != previous_deadline:
                raise HTTPException(409, "The deadline has changed. Refresh before extending it.")
            if deadline <= previous_deadline or not 60 <= deadline - now <= 31 * 86400:
                raise HTTPException(422, "Choose a later arrival time between one minute and 31 days from now.")
            db.execute("UPDATE arrival_checks SET deadline = ? WHERE owner = ? AND id = ?", (deadline, owner, arrival_id))
        return public_status({**dict(row), "deadline": deadline})

    def acknowledgement_row(token):
        if len(token) != 43 or not re.fullmatch(r"[A-Za-z0-9_-]+", token):
            raise HTTPException(404, "This acknowledgement link is unavailable.")
        with database() as db:
            row = db.execute(
                """SELECT a.* FROM arrival_ack_tokens t JOIN arrival_checks a
                   ON a.owner = t.owner AND a.id = t.arrival_id WHERE t.digest = ?""",
                (hashlib.sha256(token.encode()).hexdigest(),),
            ).fetchone()
        if row is None or time.time() > row["deadline"] + 172800:
            raise HTTPException(404, "This acknowledgement link is unavailable.")
        return row

    @router.get("/ack/{token}", response_class=HTMLResponse)
    def acknowledgement_page(token: str):
        row = acknowledgement_row(token)
        message = "Acknowledgement recorded." if row["acknowledged_at"] else "Confirm that you saw this alert and will contact the traveler."
        form = "" if row["acknowledged_at"] else '<form method="post"><button type="submit">I will contact the traveler</button></form>'
        return HTMLResponse(
            '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
            '<title>AroVate alert</title><body><main><h1>AroVate alert</h1><p>' + message + '</p>' + form +
            '<p>Acknowledging does not confirm the traveler is safe. Contact them directly.</p></main></body></html>',
            headers={"Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
                     "Content-Security-Policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'"},
        )

    @router.post("/ack/{token}", response_class=HTMLResponse)
    def acknowledge(token: str):
        row = acknowledgement_row(token)
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            now = time.time()
            if now > row["deadline"] + 172800:
                raise HTTPException(404, "This acknowledgement link is unavailable.")
            db.execute("UPDATE arrival_checks SET acknowledged_at = COALESCE(acknowledged_at, ?) WHERE owner = ? AND id = ?",
                       (now, row["owner"], row["id"]))
        return acknowledgement_page(token)

    @router.post("/twilio/status", status_code=204)
    async def twilio_status(request: IncomingRequest):
        config = sms_config()
        origin = public_origin()
        if not config or not origin or not sms_enabled():
            raise HTTPException(404, "Callback unavailable.")
        if request.url.query or request.headers.get("content-type", "").split(";")[0].lower() != "application/x-www-form-urlencoded":
            raise HTTPException(400, "Invalid callback format.")
        body = bytearray()
        async for chunk in request.stream():
            if len(body) + len(chunk) > 16384:
                raise HTTPException(413, "Callback too large.")
            body.extend(chunk)
        try:
            pairs = parse_qsl(body.decode("utf-8"), keep_blank_values=True, strict_parsing=True,
                              errors="strict", max_num_fields=100)
        except ValueError:
            raise HTTPException(400, "Malformed callback.") from None
        params = dict(pairs)
        if len(params) != len(pairs):
            raise HTTPException(400, "Duplicate callback field.")
        # Twilio's default form signature includes every field, including newly added ones.
        # Never use an incoming Host or forwarded header as the trusted canonical URL.
        signed = origin + CALLBACK_PATH + "".join(k + v for k, v in sorted(pairs))
        expected = base64.b64encode(hmac.digest(config[1].encode(), signed.encode(), "sha1"))
        if (not hmac.compare_digest(expected, request.headers.get("X-Twilio-Signature", "").encode())
                or params.get("AccountSid") != config[0]):
            raise HTTPException(403, "Invalid callback signature or account.")
        sid = params.get("MessageSid", "")
        if not re.fullmatch(r"SM[a-fA-F0-9]{32}", sid):
            raise HTTPException(400, "Invalid message identifier.")
        await run_in_threadpool(apply_receipt, database, sid, params.get("MessageStatus"))
        return Response(status_code=204)

    @router.post("/{arrival_id}/{action}")
    def finish(arrival_id: str, action: str, owner=Depends(current_user)):
        status = {"arrive": "arrived", "cancel": "cancelled"}.get(action)
        if status is None:
            raise HTTPException(404, "Unknown arrival action.")
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
            row = read_journey(db, row)
            if row is None:
                raise HTTPException(404, "Arrival check not found.")
            if row["status"] == status:
                return public_status(row)
            if row["status"] != "scheduled":
                raise HTTPException(409, "This alert is already being processed or completed. Refresh its status.")
            db.execute("UPDATE arrival_checks SET status = ? WHERE owner = ? AND id = ?", (status, owner, arrival_id))
        return public_status({**dict(row), "status": status})

    return router


def public_origin():
    value = os.getenv("AROVATE_PUBLIC_ORIGIN", "").rstrip("/")
    try:
        parsed = urlparse(value)
        port = parsed.port
    except ValueError:
        return None
    if (parsed.scheme == "https" and parsed.hostname and parsed.username is None and parsed.password is None
            and value == "https://" + parsed.netloc and not any(c.isspace() or c == "\\" for c in value)
            and port != 0):
        return value
    return None


def attach_acknowledgement(db, row):
    payload = dict(read_journey(db, row))
    origin = public_origin()
    if origin:
        token = secrets.token_urlsafe(32)
        db.execute("INSERT INTO arrival_ack_tokens VALUES (?, ?, ?)",
                   (hashlib.sha256(token.encode()).hexdigest(), row["owner"], row["id"]))
        payload["ack_url"] = f"{origin}/api/arrivals/ack/{token}"
    return payload


def submit_sms(row, config):
    if not sms_enabled() or config != sms_config() or not approved_recipient(row["owner"], row["phone"]):
        return "failed", None, "policy_blocked"
    sid, token, sender = config
    body = (
        f"AroVate pilot exercise: {row['traveler']} missed an arrival check-in. "
        f"Expected stop: {row['stop']}. Call them to check in. If you believe they are in immediate danger, "
        "call emergency services for their location."
    )
    if row.get("cab"):
        body += f" Cab details: {row['cab']}."
    if row.get("ack_url"):
        body += f" Acknowledge that you will contact them: {row['ack_url']}"
    authorization = base64.b64encode(f"{sid}:{token}".encode()).decode()
    fields = {"From": sender, "To": row["phone"], "Body": body}
    if origin := public_origin():
        fields["StatusCallback"] = origin + CALLBACK_PATH
    request = Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
        data=urlencode(fields).encode(),
        headers={"Authorization": f"Basic {authorization}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urlopen(request, timeout=8) as response:
            result = json.load(response)
        if not isinstance(result, dict) or not isinstance(result.get("status"), str):
            return "unconfirmed", None, "invalid_response"
        if result.get("status") in SENDER_ERRORS:
            return "failed", None, "provider_rejected"
        message_sid = result.get("sid", "")
        if not isinstance(message_sid, str) or not re.fullmatch(r"SM[a-fA-F0-9]{32}", message_sid):
            return "unconfirmed", None, "invalid_response"
        return ("delivered" if result.get("status") == "delivered" else "submitted", message_sid)
    except HTTPError as error:
        error.close()
        if error.code in (401, 403):
            return "failed", None, "provider_auth"
        if error.code == 429:
            return "failed", None, "provider_throttled"
        if 400 <= error.code < 500 and error.code != 408:
            return "failed", None, "provider_rejected"
        return "unconfirmed", None, "provider_unavailable"
    except TimeoutError:
        return "unconfirmed", None, "timeout"
    except (OSError, TransportError):
        return "unconfirmed", None, "transport_error"
    except ValueError:
        return "unconfirmed", None, "invalid_response"


def apply_receipt(database, sid, status):
    if not isinstance(status, str) or status not in SENDER_ERRORS | {"delivered"}:
        return
    outcome = "delivered" if status == "delivered" else "failed"
    reason = None if outcome == "delivered" else "delivery_failed"
    # Late, duplicate or contradictory callbacks cannot downgrade a terminal receipt.
    with database() as db:
        for prefix in ("", "backup_"):
            db.execute(f"""UPDATE arrival_checks SET {prefix}status=?, {prefix}failure_reason=?
                           WHERE {prefix}message_sid=? AND {prefix}status='submitted'""",
                       (outcome, reason, sid))


def check_receipt(database, timestamp):
    config = sms_config()
    if not config or not sms_enabled():
        return
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute(
            """SELECT owner, id, message_sid, receipt_checked AS checked, 0 AS backup FROM arrival_checks
               WHERE status = 'submitted' AND message_sid IS NOT NULL AND (receipt_checked IS NULL OR receipt_checked < ?)
               UNION ALL
               SELECT owner, id, backup_message_sid, backup_receipt_checked AS checked, 1 AS backup FROM arrival_checks
               WHERE backup_status = 'submitted' AND backup_message_sid IS NOT NULL
               AND (backup_receipt_checked IS NULL OR backup_receipt_checked < ?)
               ORDER BY checked LIMIT 1""",
            (timestamp - 60, timestamp - 60),
        ).fetchone()
        if row is None:
            return
        checked_column = "backup_receipt_checked" if row["backup"] else "receipt_checked"
        db.execute(f"UPDATE arrival_checks SET {checked_column} = ? WHERE owner = ? AND id = ?",
                   (timestamp, row["owner"], row["id"]))
    sid, token, _ = config
    authorization = base64.b64encode(f"{sid}:{token}".encode()).decode()
    request = Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages/{row['message_sid']}.json",
        headers={"Authorization": f"Basic {authorization}"},
    )
    try:
        with urlopen(request, timeout=8) as response:
            receipt = json.load(response)
        if not isinstance(receipt, dict) or receipt.get("sid", row["message_sid"]) != row["message_sid"]:
            logger.warning("Invalid SMS receipt")
            return
        apply_receipt(database, row["message_sid"], receipt.get("status"))
    except (OSError, ValueError, TransportError):
        logger.warning("Could not refresh SMS delivery status")


def process_next(database, send=submit_sms, timestamp=None):
    now = time.time() if timestamp is None else timestamp
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        # After an interrupted request we cannot tell whether the provider accepted it.
        db.execute("UPDATE arrival_checks SET status = 'unconfirmed', failure_reason = 'interrupted' WHERE status = 'submitting' AND claimed_at < ?", (now - 120,))
        db.execute(
            "UPDATE arrival_checks SET status = 'expired' WHERE status = 'scheduled' AND deadline <= ?",
            (now - GRACE_SECONDS - MAX_SEND_DELAY_SECONDS,),
        )
        row = db.execute(
            """SELECT * FROM arrival_checks WHERE status = 'scheduled' AND deadline <= ?
               ORDER BY deadline LIMIT 1""", (now - GRACE_SECONDS,),
        ).fetchone()
        if row is None:
            return False
        db.execute("UPDATE arrival_checks SET status = 'submitting', claimed_at = ? WHERE owner = ? AND id = ?",
                   (now, row["owner"], row["id"]))
        row = attach_acknowledgement(db, row)
    complete_claim(database, send, row, "")
    return True


def complete_claim(database, send, payload, prefix):
    config = sms_config()
    result = ("failed", None, "policy_blocked")
    if config and approved_recipient(payload["owner"], payload["phone"]):
        try:
            result = send(payload, config)
        except (OSError, ValueError, TransportError):
            result = ("unconfirmed", None, "transport_error")
    if isinstance(result, str):
        result = (result, None)
    status, message_sid, *details = result
    reason = details[0] if details else None
    with database() as db:
        changed = db.execute(f"""UPDATE arrival_checks SET {prefix}status = ?, {prefix}message_sid = ?,
                           {prefix}failure_reason = ? WHERE owner = ? AND id = ? AND {prefix}status = 'submitting'""",
                           (status, message_sid, reason, payload["owner"], payload["id"])).rowcount
    if changed and status in {"failed", "unconfirmed"}:
        logger.warning("SMS submission %s (%s)", status, reason or "unknown")


def process_backup(database, send=submit_sms, timestamp=None):
    now = time.time() if timestamp is None else timestamp
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("UPDATE arrival_checks SET backup_status = 'unconfirmed', backup_failure_reason = 'interrupted' WHERE backup_status = 'submitting' AND backup_claimed_at < ?", (now - 120,))
        db.execute("""UPDATE arrival_checks SET backup_status='expired', backup_failure_reason='window_elapsed'
                      WHERE backup_phone IS NOT NULL AND backup_status IS NULL AND acknowledged_at IS NULL
                      AND status IN ('submitted','delivered','failed','unconfirmed') AND deadline <= ?""",
                   (now - GRACE_SECONDS - MAX_SEND_DELAY_SECONDS,))
        row = db.execute(
            """SELECT * FROM arrival_checks WHERE backup_phone IS NOT NULL AND backup_status IS NULL
               AND acknowledged_at IS NULL AND status IN ('submitted','delivered','failed','unconfirmed')
               AND claimed_at <= ? AND deadline > ? ORDER BY claimed_at LIMIT 1""",
            (now - 600, now - GRACE_SECONDS - MAX_SEND_DELAY_SECONDS),
        ).fetchone()
        if row is None:
            return False
        db.execute("UPDATE arrival_checks SET backup_status = 'submitting', backup_claimed_at = ? WHERE owner = ? AND id = ?", (now, row["owner"], row["id"]))
        payload = attach_acknowledgement(db, row)
        payload["phone"] = payload["backup_phone"]
    complete_claim(database, send, payload, "backup_")
    return True


def record_heartbeat(database):
    with database() as db:
        db.execute("INSERT OR REPLACE INTO worker_health(id,heartbeat) VALUES(1,?)", (time.time(),))


async def run_arrivals(database, stop):
    while not stop.is_set():
        try:
            # A restored database must not consume scheduled work with providers disabled.
            if sms_enabled():
                await asyncio.to_thread(process_next, database)
                await asyncio.to_thread(process_backup, database)
            # Do not starve receipts during bursts of due journeys.
            await asyncio.to_thread(check_receipt, database, time.time())
            await asyncio.to_thread(record_heartbeat, database)
        except Exception:
            # Untrusted provider errors and database traces may contain traveller data.
            logger.error("Arrival worker cycle failed")
        try:
            await asyncio.wait_for(stop.wait(), timeout=5)
        except asyncio.TimeoutError:
            pass
