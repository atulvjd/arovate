# Controlled exercise protocol
Do not enrol until the five gates pass. Prior validation is limited to authorized operators and designated consenting test recipients. Use invented travel data. Never rely on the app as the only means to obtain assistance. In an actual emergency stop the exercise and use local emergency services directly.

- [ ] Identify the operator, independent fallback contact and staffed test window. Agree on voice contact before and after each exercise.
- [ ] Record separate opt-in for traveller and each recipient, purpose, duration, possible costs, SMS content and withdrawal procedure. Confirm number ownership privately. No unattended or unsolicited tests.
- [ ] Approve written retention and deletion terms before collection. Proposed exercise policy is deletion of test accounts at exit, terminal journey cleanup after seven days, seven daily archives, and separate review of provider copies, unresolved alerts and offsite archives. This is a proposal, not automatic enforcement. Disclose location, device storage and operator access.
- [ ] Install approved build, review Help and privacy, run Practice, then demonstrate the difference between SOS recording, local reminders, dialer, location sharing and scheduled contact messages.
- [ ] On withdrawal cancel active schedules online, revoke recipient approval and invite access, remove accounts and local data as agreed. Verify backup handling and removal of cached reminders.
- [ ] Collect only case ID, alias, app/OS versions, time, expected/observed behavior and severity in the approved private tracker. No raw messages, links or personal data.
- [ ] Stop on wrong recipient, duplicate alert, misleading success, consent lapse, missed deadline, privacy incident or lost operator coverage. Contact participants via the fallback, restrict access, preserve minimal evidence and escalate to the operator. Reproduce and retest before resuming.
- [ ] Exit only after every critical case has repeatable evidence, no unresolved critical or high safety defects, all withdrawals reconciled and written operator sign-off. A public launch is a separate decision.

## Live verification, disabled by default
No automated live test runs in CI. Require written provider and recipient approval before enabling modes. On isolated staging verify sender registration, route, template, destination, callback URL and charges. Invite synthetic accounts via AROVATE_PILOT_EMAILS. Map each UUID to two distinct consenting E.164 numbers in AROVATE_ARRIVAL_RECIPIENTS. Configure Twilio and TLS mail settings, select twilio and smtp explicitly and restart. Ensure no pending unrelated journeys. Review /api/capabilities and /api/ready.

1. Verify inbox code, resend cooldown, reset, replay rejection and old-session invalidation. Confirm failed submission events with the provider's controlled rejection mechanism.
2. Schedule an invented stop. Verify correct time zone, review consent and accepted ID. Confirm early, cancel another and extend another. Check absence of early sends.
3. Miss one deadline. Observe the primary after ten minutes. Open the link only. Verify backup ten minutes after primary claim, signed callbacks and actual receipt on both phones.
4. Repeat and explicitly acknowledge before backup eligibility. Verify backup suppression. Record provider failure with an approved test route and compare displayed state. Never manufacture an emergency.
5. Record redacted timestamps and outcomes. Cancel remaining journeys, disable providers and reconcile pending work. Do not copy acknowledgement URLs into evidence.
