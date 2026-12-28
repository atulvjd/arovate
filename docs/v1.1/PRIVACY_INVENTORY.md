# Pilot privacy and App Store disclosure worksheet

Draft for operator review before signing. Compare the exact release build, native dependencies, provider settings and host logs with this inventory. Record each final disclosure decision and reviewer privately. Do not enrol anyone until the operator confirms the public notice, retention terms and support address.

| Data | When it leaves the phone | Purpose and handling |
|---|---|---|
| Email, account ID and authentication data | Registration, login and recovery | Account access. Email provider processes codes when enabled. Password hashes and session digests stay on the API host. |
| Name, trusted contacts and phone numbers | Scheduling and optional manual backup | Account-linked journey checks and recovery. Approved recipients and SMS provider can see message contents. |
| Medical details and accommodation | Optional manual backup | Profile recovery. Use fictional records during exercises. |
| Trip, transport, precise destination and incident content | Journey submission, private report submission or optional backup | Account-linked records. Server encrypts sensitive payloads. Operators with keys can access them. |
| SOS history, event and delivery times, message identifiers | Signed-in SOS sync and provider processing | Account-linked history and troubleshooting. Status metadata is readable. No automatic dispatch. |
| Approximate location | Optional weather request | Weather provider receives coordinates. Review provider retention independently. |
| Audio, geofence events and shared content | Audio stays local unless manually shared. External apps receive chosen content. | No audio in manual backup. Background entry can prompt a check-in. It cannot confirm arrival. |
| Network address, request times and operational events | API use | Rate limiting and service operation. Confirm proxy and platform settings exclude links, payloads and sensitive query strings. |

No advertising or analytics integration is intended. Verify the final binary and third-party SDK behavior before answering tracking questions. Do not infer that account-linked data is anonymous because it is encrypted.

## Retention and withdrawal

Before consent, provide a written schedule covering active records, delivery metadata, provider copies, logs, offsite archives and the final removal date. The proposed [pilot policy](PILOT_CHECKLIST.md) needs approval. Snapshot rotation is count-based. Eligible journey cleanup requires an explicit command. Confirm the retention interval with the operator before running it.

On withdrawal, reconcile pending alerts, cancel online, revoke recipient routes and remove accounts as agreed. Remove local data separately. Track deletions outside the restored database so an archive cannot silently undo a withdrawal. Reconcile changed passwords, deleted accounts, contact approvals and messages sent since the snapshot before reopening access. Verify expiry of older copies with each responsible operator.
