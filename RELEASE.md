# Version-one release handoff

The source application and local backend are implemented. This file distinguishes verified local behavior from the steps that need a signing account, hosted services or a physical phone.

## Build and configuration

Use Node 22 or newer and Python 3.12 or newer. From the repository root:

```sh
npm ci
python3.12 backend/manage.py setup --dev
npm run dev
```

The local launcher selects the computer's reachable hotspot/LAN address and starts both services. Use `AROVATE_LOCAL_HOST=YOUR_COMPUTER_LAN_IP npm run dev` if there are multiple network adapters. `npm start -- --ios` opens the Expo Go development path; `npm run ios` builds/runs the native iOS project and requires Xcode.

```sh
npm run release:check
npm run check:native-flows
npm run native:ios
npm run release:check -- --native
npm run export:ios -- --output-dir /private/tmp/arovate-ios-export
```

Native generation produces ignored `ios/` files from `app.json` and `app.config.js`; it does not compile an executable. No signing certificates, credentials or generated native projects are committed. CocoaPods installation and native compilation require a full Xcode installation. The `simulator` EAS profile sets `ios.simulator: true`, allowing a simulator binary without Apple device signing; invoking the cloud build still requires the owner's Expo account. `preview` targets internal installed builds, and `production` targets the store with incrementing build numbers.

Once hosting and credentials are provided, set the real HTTPS public URLs and check them with `npm run release:check -- --production`. For Android also provide `GOOGLE_MAPS_ANDROID_API_KEY` and add `--android`. Restrict that native Maps key to the package and signing certificate. The iPhone map uses Apple Maps and requires no Google Maps key. Keep all SMS and SMTP credentials on the server.

The identifiers are `com.arovate.safety` on both platforms. The app version is `1.0.0`, with initial iOS build number and Android version code `1`. The audio plugin explicitly disables background recording and playback. Location background capability supports the optional destination reminder.

## Privacy and support

`/privacy` and `/support` are public, read-only backend pages. Their content is in `backend/content/` and is also bundled into the app for offline reading. Help links to both offline screens. Without explicit public URL overrides, the app opens those routes on its configured API. The pages are available locally now; making their URLs publicly accessible is part of the deferred deployment.

Set `AROVATE_SUPPORT_EMAIL` to the operator's real contact address when known. No fictional address or support-response promise is included. The operator must supply its identity/contact information, retention practices and any additional hosting-provider disclosures before publication.

The iOS privacy manifest declares app-functionality collection for optional account and cloud features: name, email, phone number, physical address, health information, precise location, other user content and user ID, linked to the account; approximate weather coordinates are declared as coarse location not linked to an account. Tracking is false. File timestamp and UserDefaults reasons follow the installed React Native and storage manifests. CocoaPods' privacy aggregation remains enabled for native dependencies. A final archive privacy report must be reviewed when Xcode/signing becomes available.

These declarations describe the current code. The store questionnaire must also reflect the actual deployment and the operator's providers; provider changes can change the answers. Audio remains local unless the user shares it through another application. No advertising or analytics integration is included.

## Suggested store text

- Name: AroVate
- Subtitle: Travel check-ins and essentials
- Keywords: travel,safety,check-in,itinerary,contacts,emergency,tourist
- Description: Save your travel essentials, prepare trips, keep trusted contacts close and manage arrival check-ins. Share a location snapshot, open your destination's emergency number, keep medical and accommodation information on your device, and record audio when you choose. Optional account features include private reports, manual encrypted cloud backups and server-managed missed-arrival messages to consenting contacts when messaging is configured. Destination reminders prompt you to confirm arrival online. AroVate does not dispatch responders or guarantee message delivery, location accuracy or personal safety.

Take store screenshots from the final installed build using invented profile/contact details, with no real private data. Genuine device screenshots and the signed archive have not been produced on this Mac.

## Verification evidence

- Backend integration tests use temporary databases, cover account isolation and alert processing, and verify public help pages and response headers.
- Mocked native checks cover location permission denial, duplicate entry events, corrupt saved state, sign-out, cancelled journeys and expiry. They do not verify iOS permission dialogs or operating-system delivery.
- Native prebuild and configuration checks validate background location, permission explanations, privacy declarations and disabled background audio.
- TypeScript, ESLint and iOS JavaScript export verify the source and bundle, not native compilation or real-device behavior.
- A separate restore rehearsal recovered an account's encrypted backup using a consistent SQLite snapshot and its matching encryption key.
- The npm audit after dependency cleanup reported zero known advisories. Installed backend packages, including transitive dependencies, also passed pip-audit at review time. Future advisories require a fresh check.

The minimatch override is scoped to Expo fingerprint and uses a patched version. Its package resolution and native prebuild are checked. Unused AI/font packages and the SVG/progress dependency tree were removed; the retained metric component uses native views. Do not use `npm audit fix --force` to downgrade Expo or React Native.

## Checks still requiring external access or hardware

1. Physical iPhone acceptance from README: permissions, background/terminated-app reminders, geofence entry, notification taps, interrupted audio, offline recovery, Maps and dialer flows. Test with numbers you control, never real emergency calls.
2. Apple/Expo account signing and installed-device/store builds; this Mac currently has Command Line Tools without Xcode or an iOS simulator.
3. Provider credentials and actual email/SMS delivery, recipient acknowledgement and backup escalation.
4. Deferred hosting, public URLs, operational backups and the operator's contact/retention details.

Direct authority dispatch is not part of the implemented v1. Emergency calling and trusted-contact messages are the supported paths. Integrating a real responder service requires an identified partner and its API/operating arrangement; adding an arbitrary webhook would not establish dispatch.

## Reference material

- [Expo simulator build profiles](https://docs.expo.dev/build-reference/simulators/)
- [Expo privacy manifests](https://docs.expo.dev/guides/apple-privacy/)
- [Apple collected-data types](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatype)
- [Apple collection purposes](https://developer.apple.com/documentation/bundleresources/app-privacy-configuration/nsprivacycollecteddatatypes/nsprivacycollecteddatatypepurposes)
- [Apple app privacy disclosures](https://developer.apple.com/app-store/app-privacy-details/)
