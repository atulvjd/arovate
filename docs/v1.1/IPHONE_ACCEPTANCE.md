# TestFlight and iPhone evidence
Status BLOCKED. Review the [privacy disclosure worksheet](PRIVACY_INVENTORY.md). Record tester alias, device model, OS, application version, build, UTC window, network type, result and redacted evidence for every case.

Use a dedicated Expo project and Apple team with com.arovate.safety. Check the remote build counter before signing. Use the development Debug simulator profile with Metro, simulator for a standalone simulator build, preview for registered internal devices and production for a store-signed archive. Supply the three HTTPS public URLs to the selected EAS environment. No server keys belong in Expo.

After account, cost and distribution approval, run `npm run release:check -- --production`, then `eas build --platform ios --profile preview`. For TestFlight run `eas build --platform ios --profile production`, inspect the signed archive and privacy report, then `eas submit --platform ios --id "$REVIEWED_BUILD_ID"`. Choose an internal tester group only after approval. Verify operator disclosures, medical data and location purposes, age questionnaire, export answers, screenshots, microphone, local network and location strings, icon, splash and support URL before distribution.

| Physical case | Pass condition |
|---|---|
| Fresh install, deny each permission | Navigation, manual check-in and recovery guidance remain available. Re-enable via Settings. |
| Locked phone and app in background | Record actual reminder time and tap target. No duplicate screen or false confirmation. |
| Location Always, one region, enter then re-enter | At most one nearby prompt for the selected journey. Only online confirmation ends it. |
| Force quit and reboot | Record suppression or delay and state after reopening. No promise of guaranteed OS delivery. |
| Disconnect before schedule and after acceptance | No false success, last sync visible, reconnect retrieves authoritative status. |
| Expired session, sign-out and second account | No prior traveller status or reminder leakage. Check local shared-device warnings separately. |
| Alarm, audio interruptions, calls and sharing | Verify explicit user controls with invented details and controlled numbers. Never call emergency services in a test. |
| VoiceOver, large text, offline restore and deletion | Actions remain readable and reachable. Check warnings, local recording removal and server independence. |

No mock, prebuild or export counts as a device pass.
