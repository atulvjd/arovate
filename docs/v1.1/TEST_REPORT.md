# Validation record
Baseline at c5d0dbc passed 19 backend tests, mobile mocks, TypeScript, lint and generated configuration checks. Final local commands and observed results follow.

| Command | Result |
|---|---|
| backend/.venv/bin/python -m unittest discover -s backend -q | 38 passed with synthetic SQLite, mock provider HTTP and in-memory mail. Starlette emitted a test client deprecation warning. |
| backend/.venv/bin/python -m pip check | No broken requirements |
| npm run check:native-flows | Passed mocked notification/geofence decisions, approval filtering, grace boundaries, stale replies, HTTP rejection, offline check-in and recovery |
| npx tsc --noEmit | Passed |
| npx eslint app src components scripts/check-*.js app.config.js --max-warnings 0 | Passed |
| npm run native:ios then npm run release:check -- --native | Passed in an isolated temporary copy with installed dependencies |
| npm run export:ios -- --output-dir /private/tmp/arovate-11-final | Passed, 1,428 modules |
| npm audit --audit-level=high | Zero known advisories |
| .venv/bin/pip-audit --path backend/.venv/lib/python3.15/site-packages | No known vulnerabilities reported. Audit tool emitted a LibreSSL warning. |

New backend coverage includes denied consent, worker availability, signed and malformed callbacks, replay, timeout and ambiguous responses, competing claims and mutations, expired links, schema conversion, recovery after two API lifespans with one mocked submission, redaction, request limits, invite gating, recovery throttling, archive rotation and restoration with wrong-key checks. Worker continuity on an external host has not been measured. Docker socket absent. [Remote CI](https://github.com/atulvjd/arovate/actions/runs/52226960351) passed backend, mobile, Docker restart and Gitleaks checks including reachable history. Live Twilio and mail, Apple signing and real iPhone tests remain unverified. No provider messages sent.
