# AroVate for iPhone

**1.1 controlled pilot candidate. Pilot entry is on hold.** See the [engineering report](docs/v1.1/RELEASE_REPORT.md), [test evidence](docs/v1.1/TEST_REPORT.md), [deployment and migration](docs/v1.1/DEPLOYMENT.md), [operations](docs/v1.1/OPERATIONS_RUNBOOK.md) and [consent and exercise plan](docs/v1.1/PILOT_CHECKLIST.md). RELEASE.md is historical v1.0 documentation.

Use Node 22+ and Python 3.12+. For local setup run npm ci, python3.12 backend/manage.py setup --dev and npm run dev. Use invented details on local HTTP. Provider transports default to disabled. Development and test can explicitly select AROVATE_EMAIL_MODE=memory with no external mail. Hosted registration requires AROVATE_PILOT_EMAILS. Only staging or production can enable AROVATE_SMS_MODE=twilio and AROVATE_EMAIL_MODE=smtp. Read backend/.env.example before configuring any services. Preserve existing local .env copies outside Git before switching from older branches.

A tourist safety companion built with Expo and React Native. The mobile app works locally without service accounts. The separate `frontend/` directory is an older web prototype and is not the primary app.

## Implemented

- Optional location and notification onboarding, remembered across restarts.
- Profiles and trusted contacts saved on the device.
- Trip date validation, preparation checklists, and trip deletion.
- GPS snapshots in messages you choose to send; calling and Apple Maps directions.
- On-demand local weather from Open-Meteo, with temperature, feels-like temperature, wind, condition time, and retry messages. Approximate coordinates are shared only when loading or refreshing weather; official weather alerts are not provided. Review Open-Meteo's commercial-use terms before public release.
- Check-in deadlines saved across navigation with local notification reminders.
- Audible alarm and local audio recording, sharing, and deletion.
- Incident reports saved offline, with authenticated submission and retry.
- Optional accounts, manual cloud backup/restore, account deletion, and device-data deletion.
- FastAPI backend with SQLite persistence, password hashing, expiring bearer sessions, ownership checks, and backup revision conflicts.

SOS records do not dispatch responders or send automatic messages. Check-in reminders notify the device owner. Map pins show the user's own GPS-tagged reports, without independent verification. Audio files are excluded from cloud backups. Cloud backup and report payloads use authenticated encryption. Other database fields and local profile storage are not application-encrypted; native session tokens use Keychain.

## Run on iPhone

1. Install dependencies with `npm install`.
2. Start Expo with `npx expo start --lan`.
3. Connect your iPhone and computer to the same Wi-Fi network, or connect the computer to the iPhone's Personal Hotspot. Open the QR code using Expo Go for SDK 58. If Expo Go does not support that SDK, use an iOS development build.
4. Continue through onboarding. You can decline permissions and enable them later in iPhone Settings.

The app's offline features require no backend. No Google Maps key is needed on iPhone.

### Start the app and backend together

After backend setup below, run `npm run dev`. It starts the API, waits for database health, then starts Expo with the computer's LAN/hotspot address supplied directly to the app. No mobile `.env` editing is needed for this command. Keep the terminal open; Ctrl+C stops both processes. Accounts, backups, private reports and SOS records work without SMS/email credentials. Account & backup shows provider availability; automatic arrival SMS remains unavailable until configured.

If multiple network adapters are active, choose the address connected to your phone: `AROVATE_LOCAL_HOST=YOUR_COMPUTER_LAN_IP npm run dev`. Set `AROVATE_LOCAL_PORT` to use a different API port. Both devices must be able to reach that address; Expo tunnel mode does not expose the local API. This is a development launcher, not hosting or a signed iPhone build.

## Optional local backend

Use Python 3.12 or newer. From the project root:

```sh
python3.12 backend/manage.py setup
python3 backend/manage.py check
python3 backend/manage.py run --host 0.0.0.0
```

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to `http://YOUR_COMPUTER_LAN_IP:8001`, then restart Expo. `localhost` on the phone refers to the phone itself. Setup creates `backend/.env` if absent; the management launcher loads it automatically without replacing exported environment variables. SQLite data defaults to `backend/data/arovate.sqlite3`. See [backend operations](backend/OPERATIONS.md) for provider readiness, backups and restore instructions. Direct Uvicorn launches still require exported server variables.

Open Account & backup to register or sign in. Load cloud status before uploading or restoring. Backups upload profile and medical details only after the user confirms. Report submissions remain private and pending; there is no moderation service or public community feed yet.

### Version-one SOS records

The signed-in app queues SOS start and end updates on the device and retries while the app is open. Updates sync only to the account that owned the session at activation. The account history shows when SOS started and when the server recorded its resolution. SOS activation does not upload GPS coordinates. Location sharing is initiated separately by the traveler. Calls, messages, and check-in reminders use the phone's existing tools.

### Itinerary arrival alerts

Open **Trips → Itinerary arrival alerts** to schedule a stop for a consenting trusted contact. Enter the expected arrival in the phone’s current time zone. Confirm arrival online, extend the deadline, or cancel before the alert is claimed. The server attempts a text ten minutes after the deadline when there is no confirmation. The message tells the contact who missed the check-in and where they were expected. Destination geofencing is opt-in and prompts for confirmation. Alerts are sent to trusted contacts.

Enable pilot SMS by keeping the HTTPS API running and configuring the Twilio sender variables in `backend/.env.example`. Add authorized pairs to `AROVATE_ARRIVAL_RECIPIENTS` in the form `ACCOUNT_UUID:+COUNTRYCODEPHONENUMBER`. The account UUID is returned as `user.id` by registration or login. Only add recipients who have agreed to receive these alerts. The sender must support the destination and your messaging use case.

If the server cannot attempt a text within one hour after the alert becomes due, the alert expires instead of sending an outdated message. The app shows whether the provider accepted the SMS request and polls for provider-reported delivery. Ambiguous transport failures are reported as unconfirmed and are not retried automatically to avoid duplicate alerts. Use a consenting test recipient and verify the real sender in your deployment before relying on alerts.

### Cab journeys and acknowledgement

Arrival alerts can include a cab plate or driver details. Add an optional second consenting, allowlisted contact to escalate ten minutes after the first SMS attempt if no contact has acknowledged. Configure `AROVATE_PUBLIC_ORIGIN` to the public HTTPS API origin to enable acknowledgement links and backup contacts. Links are bearer capabilities, expire 48 hours after the arrival deadline, and show a confirmation page without traveler details. Opening a link does not acknowledge it. A contact must submit the confirmation. Acknowledgement means someone intends to follow up, and is separate from arrival or safety confirmation. A backup send already in progress can still complete after acknowledgement.

To enable nearby-destination prompts, enter destination coordinates and enable the reminder on the saved journey. This requests notification and background location permission. The OS monitors one 150 m destination region at a time and prompts you to confirm arrival online. Background behavior must be verified on each target device, and iOS requires an installed native build rather than Expo Go. Extending a journey refreshes its stored deadline. Cancelling, arriving, signing out, or expiry removes monitoring when reconciled on the device. Server alerts remain authoritative when the phone is offline or monitoring is unavailable.

Help includes a self-contained practice journey that sends no messages or calls. Personal details and the offline emergency card include accommodation, embassy phone, and insurance assistance.

### Account email and alert receipts

Account & backup supports email verification and password reset using a single-use email code. Set the SMTP-over-TLS variables from `backend/.env.example` to enable email. Codes expire after 15 minutes, are stored as hashes, and password reset revokes existing server sessions. The email request response is the same for registered and unknown addresses.

Arrival alerts retain the SMS provider message ID and poll its authenticated status. The app displays provider-reported delivery or failure. Requests whose acceptance cannot be determined remain unconfirmed. Reminders can be enabled on the arrival screen and sync while the app is open. They fire five minutes before arrival when possible, or at the deadline for stops scheduled closer to arrival, and open the arrival screen when tapped.

Privacy and help is available offline in Settings and Help. The API serves matching `/privacy` and `/support` pages, which the app uses unless public URL overrides are set. Simulator, preview and store build profiles are in `eas.json`. Signed builds require the app owner's Expo and Apple accounts. Public hosting and the operator's real support contact still need to be supplied before store submission.

### Sensitive cloud records

Backups and private report payloads are encrypted with Fernet. Existing plaintext payloads migrate at API initialization in a database transaction. The record owner and record ID are authenticated with the payload to prevent swapping records between accounts. Journey and SOS payloads also migrate to encrypted storage. Emails, deadlines and operational metadata remain readable.

Set `AROVATE_DATA_KEY` to a Fernet key from your secret manager. Without it the API creates a private `DATABASE_PATH.key` file alongside the database. Keep that key separately from database snapshots and preserve it for restores. A missing or incorrect key prevents reading encrypted records. Old snapshots and SQLite file remnants may retain earlier plaintext data, so existing storage also needs a retention and sanitization policy.

Preview cleanup of completed arrival records with `python -m backend.retention DATABASE_PATH --days 90`. After reviewing the count, add `--apply` to delete them. Scheduled, submitting, accepted-but-unconfirmed, and ambiguous alerts are retained. The retention interval is chosen by the operator.

Set `EXPO_PUBLIC_SUPPORT_URL` and `EXPO_PUBLIC_PRIVACY_URL` to your public HTTPS pages to expose them under Privacy and help. These links are optional during local development.

### Deploy the backend

Build the image from the repository root. Give the container a persistent volume and put an HTTPS reverse proxy on the same host in front of port 8001.

```sh
docker build -t arovate-api:v1 backend
docker volume create arovate-data
docker run -d --name arovate-api --restart unless-stopped \
  --mount source=arovate-data,target=/data \
  -p 127.0.0.1:8001:8001 arovate-api:v1
curl --fail http://127.0.0.1:8001/api/health
```

Set `EXPO_PUBLIC_API_URL` to the deployed HTTPS origin and rebuild the mobile app. If you serve the web build, set `AROVATE_CORS_ORIGINS` to its exact origin. If the reverse proxy forwards client IP addresses, configure Uvicorn to trust only that proxy so authentication rate limits use the intended client addresses.

Create a consistent SQLite snapshot without stopping the service:

```sh
docker exec arovate-api python backup_db.py /data/arovate.sqlite3 /data/arovate-backup.sqlite3
docker cp arovate-api:/data/arovate-backup.sqlite3 ./arovate-backup.sqlite3
```

Use a new filename each time and store snapshots in private, encrypted backup storage. To verify a restore, start a separate instance using a copy of the snapshot as its database and query its health and account endpoints before switching production over.

## Verification

```sh
npx tsc --noEmit
npx eslint app src components --max-warnings 0
python3.12 backend/manage.py setup --dev
backend/.venv/bin/python -m unittest discover -s backend -v
npx expo export --platform ios
```

Backend tests cover authentication, revocation, persistence across initialization, account isolation, backup conflicts, idempotent submissions, and account deletion. iOS JavaScript bundling is not a signed native build or a physical-device test.

## Before public release

### iPhone acceptance checklist

Run `npm start -- --lan` with your computer and iPhone on the same Wi-Fi network. Use test profile details and a contact you control. Test the offline flows before configuring the optional backend. Record the iPhone model, iOS version, app build, and result for each check; these checks have not yet been completed on a physical device.

- [ ] Decline location and notification permissions during onboarding. Confirm the app still opens, shows useful errors for unavailable actions, and remembers onboarding after restarting. Enable permissions in Settings and retry.
- [ ] Save a profile and trusted contact, restart the app, and verify both persist. Edit and delete the contact.
- [ ] Create a trip, reject invalid dates, change checklist items, restart, and verify persistence. Delete the test trip.
- [ ] Capture your position on the map. Share a location message to a test contact and verify its coordinates and timestamp. Cancel a second message and confirm nothing is sent.
- [ ] Open destination and accommodation directions in Maps. Test the dialer only with a number you control; do not call emergency services for testing.
- [ ] Turn off automatic emergency calling before testing local SOS. Activate and end SOS. Confirm the screen accurately says that contacts have not been notified.
- [ ] Start a five-minute check-in, leave the screen, restart the app, and confirm the original deadline remains. Lock the phone, wait for the reminder, and tap it to open the check-in. Repeat and mark safe before the deadline to verify cancellation. Test once with notifications denied.
- [ ] Play and stop the alarm at a comfortable volume, including silent mode. Confirm it stops when leaving the screen or backgrounding the app.
- [ ] Record a short audio clip, stop, share it, and verify playback through the receiving app. Repeat while leaving the screen and backgrounding the app; verify the saved file. Deny microphone access and confirm a useful error. Delete the test recordings.
- [ ] In airplane mode, save an incident report. Restart and verify it remains. A report with attached GPS coordinates should appear on your safety map.
- [ ] With the backend configured, register and sign in, submit the saved report, and verify retry after a connection failure. Confirm the report stays private and pending.
- [ ] Back up test data, change it locally, and restore after reviewing the confirmation. Verify a second account cannot access the first account's backup or reports. Check that recordings are excluded from backups.
- [ ] Using disposable accounts and data, verify sign-out, account deletion, and device-data deletion. Confirm deletion warnings describe their scope.

Physical iPhone testing is still required for permissions, notification delivery and taps, interrupted recording, alarm volume, Messages, calling, and Maps. Do not make real emergency calls during testing. This environment has no iOS simulator, and browser automation could not inspect the preview URL.

Public release also requires hosting with HTTPS, operational database backups and access controls, configured and verified message delivery, public privacy/support URLs with the operator's contact, an Apple signing/distribution account and physical-device acceptance. Dependency cleanup passed npm and backend audits at review time; repeat the review before release. Arrival SMS uses the implemented provider integration once configured. Responder dispatch requires a separate real partner integration. The legacy web prototype remains separate and incomplete.
