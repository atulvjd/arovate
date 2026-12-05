# AroVate for iPhone

A tourist safety companion built with Expo and React Native. The mobile app works locally without service accounts. The separate `frontend/` directory is an older web prototype and is not the primary app.

## Implemented

- Optional location and notification onboarding, remembered across restarts.
- Profiles and trusted contacts saved on the device.
- Trip date validation, preparation checklists, and trip deletion.
- GPS snapshots in messages you choose to send; calling and Apple Maps directions.
- On-demand local weather from Open-Meteo, with temperature, feels-like temperature, wind, condition time, and retry messages. Approximate coordinates are shared only when loading or refreshing weather; official weather alerts are not provided. Review Open-Meteo's commercial-use terms before public release.
- Check-in deadlines saved across navigation with local notification reminders.
- Audible alarm, in-app pretend calls, and audio recording, sharing, and deletion.
- Incident reports saved offline, with authenticated submission and retry.
- Optional accounts, manual cloud backup/restore, account deletion, and device-data deletion.
- FastAPI backend with SQLite persistence, password hashing, expiring bearer sessions, ownership checks, and backup revision conflicts.

SOS records do not dispatch responders or send automatic messages. Check-in reminders notify the device owner. Map pins show the user's own GPS-tagged reports, without independent verification. Audio files are excluded from cloud backups. Local profile storage and the server database are not application-encrypted; native session tokens use Keychain.

## Run on iPhone

1. Install dependencies with `npm install`.
2. Start Expo with `npx expo start --lan`.
3. Connect your iPhone and computer to the same Wi-Fi network, or connect the computer to the iPhone's Personal Hotspot. Open the QR code using Expo Go for SDK 58. If Expo Go does not support that SDK, use an iOS development build.
4. Continue through onboarding. You can decline permissions and enable them later in iPhone Settings.

The app's offline features require no backend. No Google Maps key is needed on iPhone.

## Optional local backend

From the project root:

```sh
python3 -m venv .venv
.venv/bin/pip install -r backend/requirements.txt
.venv/bin/uvicorn backend.server:app --host 0.0.0.0 --port 8001
```

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` to `http://YOUR_COMPUTER_LAN_IP:8001`, then restart Expo. `localhost` on the phone refers to the phone itself. Configure server variables from `backend/.env.example` in the server environment; the server does not automatically load that file. SQLite data defaults to `backend/data/arovate.sqlite3`.

Open Account & backup to register or sign in. Load cloud status before uploading or restoring. Backups upload profile and medical details only after the user confirms. Report submissions remain private and pending; there is no moderation service or public community feed yet.

## Verification

```sh
npx tsc --noEmit
npx eslint app src components --max-warnings 0
pip install -r backend/requirements-dev.txt
python -m unittest backend.test_server -v
npx expo export --platform ios
```

Backend tests cover authentication, revocation, persistence across initialization, account isolation, backup conflicts, idempotent submissions, and account deletion. iOS JavaScript bundling is not a signed native build or a physical-device test.

## Before public release

Physical iPhone testing is still required for permissions, notification delivery and taps, interrupted recording, alarm volume, Messages, calling, and Maps. Do not make real emergency calls during testing. This environment has no iOS simulator, and browser automation could not inspect the preview URL.

Public release also requires hosting with HTTPS, database backups and access controls, email verification/account recovery, published privacy and support information, remaining dependency security updates, and an Apple signing/distribution account. Automated SMS and responder dispatch require actual provider integrations. The legacy web prototype remains separate and incomplete.
