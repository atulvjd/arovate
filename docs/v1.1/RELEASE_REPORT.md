# AroVate 1.1.0 engineering report
1. **Executive summary** — Hold pilot entry. The local application and backend passed synthetic verification. Real communications, an independent host and a signed physical device remain unproved.
2. **Features** — IMPLEMENTED AND VERIFIED locally for owner-specific recipient filtering, consent checks, grace countdown logic, transactional escalation, audit events, encryption, archive restore and readiness. IMPLEMENTED — LIVE VERIFICATION PENDING for Twilio callbacks, primary and backup texts, SMTP and native reminders. PARTIALLY IMPLEMENTED for monitored operations and end-to-end mobile acceptance. BLOCKED for signing and hosted evidence. NOT STARTED for public release or authority dispatch, both outside this pilot.
3. **Fixes** — Stale replies and offline arrival success are guarded, duplicate notification handling improved, pending backup records retained during cleanup, ambiguous submissions protected from automatic retries, setup file creation corrected, and provider-off processes skip sending.
4. **Architecture** — [Single-host design and contracts](ARCHITECTURE.md). One durable SQLite volume, one API process with worker and scheduled snapshot task. Revisit before higher volume.
5. **Security** — [Threat model](SECURITY_REVIEW.md). Added encrypted journey and SOS payloads, invite-only hosted registration, restricted live modes, payload limits and route-template logs.
6. **Changed files** — backend/server.py, arrival_alerts.py, runtime.py, account_recovery.py, backup_service.py, monitor.py, tests, deployment assets, app/screens, src/hooks and libraries, app.json, eas.json, release scripts, package metadata, workflow, README and the v1.1 documents. Run `git diff --name-status c5d0dbc HEAD` for the complete list.
7. **Commits** — 7245d99 baseline and local file hygiene, 17f18e2 backend and recovery, ce088ad mobile, 80d1f5f CI and staging. Follow-up changes cover backup expiry, restore revocation, archive and delivery monitoring, historical scanning and mobile confirmation checks. See [validation evidence](TEST_REPORT.md).
8. **Checks** — [Test evidence](TEST_REPORT.md). 38 backend tests passed. TypeScript, lint, simulated native flows, prebuild, native configuration, iOS export, npm and Python audits passed. Local limited pattern scan found no matching keys. No live contacts used.
9. **Infrastructure** — [Staging](DEPLOYMENT.md) and [runbook](OPERATIONS_RUNBOOK.md) prepared. [GitHub Actions on f064c0e](https://github.com/atulvjd/arovate/actions/runs/52162240403) passed backend, mobile, container restart and current-tree secret checks. Hosted persistence and external alerting remain unverified.
10. **Live integrations** — Explicitly disabled by default. Follow [live validation](PILOT_CHECKLIST.md) only with approval.
11. **iPhone** — [TestFlight and device acceptance](IPHONE_ACCEPTANCE.md). Native project generation succeeded. No signed binary or physical acceptance evidence.
12. **Risks** — Shared hosting failure domain, uncertain provider outcomes, old repository history, readable local files and account metadata, token path exposure at proxies, no off-host backup evidence.
13. **Required inputs** — [Blockers](BLOCKERS.md). Operator, consent, recipient and sender approval, hosted secrets, independent key storage, EAS/Apple team, physical device and approved costs. No secrets in chat or version control.
14. **Local commands** — From the project root with Node 22+ and Python 3.12+ run the following. On an existing workspace with dependencies installed start at the configuration check.

```sh
npm ci
python3.12 backend/manage.py setup --dev
python3 backend/manage.py check
backend/.venv/bin/python -m unittest discover -s backend -q
npm run check:native-flows
npm run release:check
npm run dev
```

15. **Release gates**

| Gate | State | Evidence missing |
|---|---|---|
| A · Code | Local checks passed, review pending | Owner review of repository access and any external copies. Reachable history passed automated scanning. |
| B · Infrastructure | PARTIALLY IMPLEMENTED | Independent HTTPS host, outage drill, alerting, external restore |
| C · Communications | IMPLEMENTED — LIVE VERIFICATION PENDING | Consented receipts, acknowledgement suppression, failure and real inbox evidence |
| D · Native | BLOCKED | Signed install and device matrix |
| E · Privacy and operations | PARTIALLY IMPLEMENTED | Named operator, approved retention, support details, verified ingress redaction |

16. **Next action** — Review repository access and any external copies privately. Once hosting is approved, deploy the reviewed revision to isolated staging with providers disabled and rehearse recovery. Only then run authorized live and signed-device validation. Public distribution needs a separate decision.
