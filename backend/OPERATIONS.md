For v1.1 hosted operation use the [pilot runbook](../docs/v1.1/OPERATIONS_RUNBOOK.md) and [deployment instructions](../docs/v1.1/DEPLOYMENT.md). Local modes disable live messaging. The legacy backup command creates a raw SQLite snapshot. Use backup_service for encrypted archives.

# Backend operations

Run these commands from the repository root. Setup uses Python 3.12 or newer and installs pinned dependencies into `backend/.venv`, without changing the root virtual environment. It creates a private `backend/.env` only if none exists.

```sh
python3.12 backend/manage.py setup
python3 backend/manage.py check
python3 backend/manage.py run
```

The launcher reads `backend/.env` as literal `KEY=value` entries, optionally surrounded by matching quotes. It never executes shell commands or expands variables. Already exported environment variables take precedence. Relative database paths resolve from the repository root. Configuration checks never print secret values, contact numbers or account IDs, and do not send messages. Partial or malformed provider configuration prevents launch. Completely absent providers remain optional for local account, backup, report and SOS-record features.

The default API listens on `127.0.0.1:8001`.

The simplest full-app command is `npm run dev` from the repository root. It starts the API and Expo together, checks API health first, and passes the selected LAN address to the mobile app. If address detection is ambiguous, use `AROVATE_LOCAL_HOST=YOUR_COMPUTER_LAN_IP npm run dev`. Ctrl+C stops both processes. No SMS/email credentials are needed for core account and storage operations. `/api/capabilities` exposes configuration booleans so the app can explain unavailable integrations without revealing configuration values.

To run only the API with access from a phone on the computer's hotspot network:

```sh
python3 backend/manage.py run --host 0.0.0.0
```

Set the mobile app's `EXPO_PUBLIC_API_URL` to `http://YOUR_COMPUTER_LAN_IP:8001` and restart Expo. Keep local HTTP use limited to your development network. The launcher does not trust forwarded client-IP headers. A hosted reverse proxy needs an explicitly configured trusted proxy instead.

The API initializes and migrates SQLite on startup, creates its persistent encryption-key sidecar when no environment key is supplied, and starts the durable arrival worker. Keep the process running for scheduled alerts. Stop with Ctrl+C; pending records survive restarts. Use a single Uvicorn process for the local SQLite setup.

## Provider handoff

Fill the existing placeholders in `backend/.env` when credentials become available:

- Twilio account SID, auth token, and SMS-capable E.164 sender.
- `AROVATE_ARRIVAL_RECIPIENTS`: comma-separated `ACCOUNT_UUID:+COUNTRYCODEPHONENUMBER` pairs, for consenting primary and backup recipients. Get the account UUID from the authenticated registration/login response. The readiness check validates syntax, not account existence or recipient consent.
- `AROVATE_PUBLIC_ORIGIN`: public HTTPS API origin for acknowledgement links, with no trailing path. This must reach this same API and database.
- SMTP host, TLS port (default 465), sender, and optional username/password pair.
- Optional `AROVATE_SUPPORT_EMAIL` for the operator's real support/privacy contact on the public help pages.

```sh
python3 backend/manage.py check --require-providers
```

This checks configuration only. It does not verify credentials with providers, sender permissions, endpoint reachability or delivery. No deployment is performed by these commands.

The API includes `/privacy` and `/support` as public pages. They read bundled content from `backend/content/`, also used by the app's offline screens. No credentials are required to view them. Serve these routes with your future HTTPS API; no separate website build is needed. Keep the operator contact and provider/retention descriptions accurate for that deployment.

Once configured, use disposable trip details and two consenting contacts to verify: primary SMS after the ten-minute arrival grace period; backup SMS ten minutes after the primary attempt when nobody acknowledges; acknowledgement suppressing an unclaimed backup; manual arrival/cancellation preventing an unclaimed alert; and provider-reported delivery in the app. Observe real wall-clock deadlines. Do not modify production deadlines or send test emergency calls. An acknowledgement is an intention to follow up, not proof of traveler safety.

## Backup and restore

```sh
python3 backend/manage.py backup /PRIVATE_STORAGE/arovate-2026-12-12.sqlite3
```

Use an existing private destination directory and a new filename. The command creates a consistent SQLite snapshot, refuses to overwrite a file, and checks SQLite integrity. Store it in encrypted backup storage. Separately preserve the matching `AROVATE_DATA_KEY` or the database's `.key` sidecar; the snapshot alone cannot recover encrypted records.

For a restore rehearsal, copy the snapshot and matching key to a separate private directory. Set `AROVATE_DB_PATH` to the restored copy (and `AROVATE_DATA_KEY` if originally used). **Export all SMS and SMTP settings as empty strings in that isolated process** so the launcher's `.env` defaults cannot enable real messages. Start on a different port, verify health and account-owned records, then stop it. Do not replace the live database while its process is running.

Retention is explicit: `python -m backend.retention DATABASE_PATH --days 90` previews eligible records; add `--apply` only after review. Scheduled archives run when AROVATE_BACKUP_DIR and independent keys are configured.

## Development checks

```sh
python3.12 backend/manage.py setup --dev
backend/.venv/bin/python -m unittest discover -s backend -v
curl --fail http://127.0.0.1:8001/api/health
```

Tests use temporary databases and mocked transports. The health endpoint is a database connectivity check, not evidence of SMS/email delivery or emergency dispatch. Do not expose `.env`, SQLite files, keys or backups through a web server.
