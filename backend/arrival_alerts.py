"""Durable, opt-in missed arrival alerts for pilot accounts."""
import asyncio
import base64
import json
import logging
import os
import re
import time
from datetime import datetime, timezone
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import AwareDatetime, BaseModel, Field

GRACE_SECONDS = 600
logger = logging.getLogger(__name__)


class Arrival(BaseModel):
    id: str = Field(pattern=r"^[a-zA-Z0-9-]{1,100}$")
    stop: str = Field(min_length=2, max_length=80)
    traveler: str = Field(min_length=2, max_length=60)
    deadline: AwareDatetime
    phone: str = Field(pattern=r"^\+[1-9][0-9]{7,14}$")
    consent: bool


def sms_config():
    sid = os.getenv("TWILIO_ACCOUNT_SID", "")
    token = os.getenv("TWILIO_AUTH_TOKEN", "")
    sender = os.getenv("TWILIO_FROM_NUMBER", "")
    if re.fullmatch(r"AC[a-fA-F0-9]{32}", sid) and token and re.fullmatch(r"\+[1-9][0-9]{7,14}", sender):
        return sid, token, sender
    return None


def approved_recipient(owner, phone):
    pairs = os.getenv("AROVATE_ARRIVAL_RECIPIENTS", "").split(",")
    return f"{owner}:{phone}" in {pair.strip() for pair in pairs}


def init_arrivals(db):
    db.executescript("""
      CREATE TABLE IF NOT EXISTS arrival_checks (
        owner TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        id TEXT NOT NULL, stop TEXT NOT NULL, traveler TEXT NOT NULL, deadline REAL NOT NULL, phone TEXT NOT NULL,
        status TEXT NOT NULL, claimed_at REAL,
        PRIMARY KEY(owner, id)
      );
      CREATE INDEX IF NOT EXISTS arrivals_due ON arrival_checks(status, deadline);
    """)


def public_status(row):
    return {
        "id": row["id"], "stop": row["stop"], "phone": row["phone"], "status": row["status"],
        "deadline": datetime.fromtimestamp(row["deadline"], timezone.utc).isoformat(),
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
        return {"arrivals": [public_status(row) for row in rows], "sms_configured": bool(sms_config())}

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
                if (existing["stop"], existing["traveler"], existing["deadline"], existing["phone"]) != (stop, traveler, deadline, arrival.phone):
                    raise HTTPException(409, "This request ID belongs to another stop.")
                return public_status(existing)
            if not arrival.consent or not approved_recipient(owner, arrival.phone):
                raise HTTPException(403, "Use a contact who has agreed and has been enabled for this account.")
            if not sms_config():
                raise HTTPException(503, "Automatic SMS is unavailable on this server.")
            if not 60 <= deadline - time.time() <= 31 * 86400:
                raise HTTPException(422, "Choose an arrival time between one minute and 31 days from now.")
            count = db.execute(
                "SELECT count(*) FROM arrival_checks WHERE owner = ? AND deadline >= ?",
                (owner, time.time() - 86400),
            ).fetchone()[0]
            if count >= 10:
                raise HTTPException(429, "The pilot supports up to ten upcoming or recent stops per account.")
            db.execute("INSERT INTO arrival_checks VALUES (?, ?, ?, ?, ?, ?, 'scheduled', NULL)",
                       (owner, arrival_id, stop, traveler, deadline, arrival.phone))
            row = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
        return public_status(row)

    @router.post("/{arrival_id}/{action}")
    def finish(arrival_id: str, action: str, owner=Depends(current_user)):
        status = {"arrive": "arrived", "cancel": "cancelled"}.get(action)
        if status is None:
            raise HTTPException(404, "Unknown arrival action.")
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT * FROM arrival_checks WHERE owner = ? AND id = ?", (owner, arrival_id)).fetchone()
            if row is None:
                raise HTTPException(404, "Arrival check not found.")
            if row["status"] == status:
                return public_status(row)
            if row["status"] != "scheduled":
                raise HTTPException(409, "This alert is already being processed or completed. Refresh its status.")
            db.execute("UPDATE arrival_checks SET status = ? WHERE owner = ? AND id = ?", (status, owner, arrival_id))
        return public_status({**dict(row), "status": status})

    return router


def submit_sms(row, config):
    sid, token, sender = config
    body = (
        f"AroVate: {row['traveler']} missed an arrival check-in. "
        f"Expected stop: {row['stop']}. Call them to check in. If you believe they are in immediate danger, "
        "call emergency services for their location."
    )
    authorization = base64.b64encode(f"{sid}:{token}".encode()).decode()
    request = Request(
        f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
        data=urlencode({"From": sender, "To": row["phone"], "Body": body}).encode(),
        headers={"Authorization": f"Basic {authorization}", "Content-Type": "application/x-www-form-urlencoded"},
    )
    try:
        with urlopen(request, timeout=8) as response:
            result = json.load(response)
        if result.get("status") in {"failed", "undelivered", "canceled"}:
            return "failed"
        return "submitted" if result.get("sid") else "unconfirmed"
    except HTTPError as error:
        return "failed" if 400 <= error.code < 500 else "unconfirmed"
    except (OSError, ValueError):
        return "unconfirmed"


def process_next(database, send=submit_sms, timestamp=None):
    now = time.time() if timestamp is None else timestamp
    with database() as db:
        db.execute("BEGIN IMMEDIATE")
        # After an interrupted request we cannot tell whether the provider accepted it.
        db.execute("UPDATE arrival_checks SET status = 'unconfirmed' WHERE status = 'submitting' AND claimed_at < ?", (now - 120,))
        row = db.execute(
            """SELECT * FROM arrival_checks WHERE status = 'scheduled' AND deadline <= ?
               ORDER BY deadline LIMIT 1""", (now - GRACE_SECONDS,),
        ).fetchone()
        if row is None:
            return False
        db.execute("UPDATE arrival_checks SET status = 'submitting', claimed_at = ? WHERE owner = ? AND id = ?",
                   (now, row["owner"], row["id"]))
    config = sms_config()
    status = "failed"
    if config and approved_recipient(row["owner"], row["phone"]):
        status = send(row, config)
    with database() as db:
        db.execute("UPDATE arrival_checks SET status = ? WHERE owner = ? AND id = ? AND status = 'submitting'",
                   (status, row["owner"], row["id"]))
    return True


async def run_arrivals(database, stop):
    while not stop.is_set():
        try:
            if await asyncio.to_thread(process_next, database):
                continue
        except Exception:
            logger.exception("Could not process itinerary alerts")
        try:
            await asyncio.wait_for(stop.wait(), timeout=5)
        except asyncio.TimeoutError:
            pass
