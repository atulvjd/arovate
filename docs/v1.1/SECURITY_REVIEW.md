# Security review
Scope is source review and defensive regression testing of the pilot API and mobile code. No assurance of external provider security or formal penetration test is implied.

| Exposure | Controls and remaining action |
|---|---|
| High · credential history | Two .env files, bytecode and a log were tracked previously. Removed from current index only. Historical environment entries contained endpoint URLs. No URL username or query was found in the inspected entries. Redacted Gitleaks checks passed for reachable history and the current tree. Review repository visibility, external copies and any previously shared credentials separately. No history rewrite. |
| High · lost device or compromised server | The native session uses secure storage. Profile and recordings remain app-local without additional encryption. Require locked tester devices and invented data. Operator access to runtime keys permits decryption. Archive and data keys must be separated from the disk. |
| High · missed or duplicate contacts | Per-owner consent allowlist, strict boolean, numeric format, account quota, atomic claim, signed receipts, monotonic terminal state and no ambiguous retries. Operator must verify number ownership, consent and revocation. A forwarded link can suppress an unclaimed backup. |
| High · logs and bearer links | Random links are stored as digests, expire, and require POST. Disable host path capture, tracing, analytics and error payloads. Worker logs omit provider bodies. Test proxy logs with synthetic invalid tokens before enabling live mode. |
| Medium · takeover and replay | Salted PBKDF2, seven-day sessions, authorization by owner, request limits, one-time hashed reset codes, generic reset responses and revocation. Recovery codes are throttled per email. Registration may reveal invite status. Invitation removal alone does not revoke sessions. |
| Medium · cross-account access and storage | Authenticated Fernet envelopes bind owner and record IDs for backups, reports, journey details and SOS. Emails, provider IDs, timestamps, processing states and network rate-limit identifiers remain readable. Local sidecars must be preserved. Old files and copies may contain plaintext. |
| Medium · denial of service or abusive reports | Limits of 32 KiB per body or 1.1 MB on backup, API model validation, private reports, 64 concurrent hosted requests and auth throttling. A shared ingress IP may share one quota. Set edge rate and upload time limits and validate proxy trust before scaling. |
| Medium · data lifecycle | Account deletion cascades active records. Local deletion warns and offers server review. Recipient copies, provider data and prior archives require separate retention. No automatic deletion of ambiguous jobs. |

There are no identified critical defects in the automated checks. Historical secret exposure, physical device privacy and provider logging remain unresolved. Reassess if any real data is introduced.
