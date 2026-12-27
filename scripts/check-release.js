#!/usr/bin/env node
/* global __dirname */
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const config = require('../app.json').expo;
const builds = require('../eas.json').build;
const pkg = require('../package.json');
const errors = [];
const check = (condition, message) => { if (!condition) errors.push(message); };

check(config.version === pkg.version, 'App and package versions must match.');
for (const id of [config.ios?.bundleIdentifier, config.android?.package]) {
  check(typeof id === 'string' && /^[a-zA-Z][\w]*(\.[a-zA-Z][\w]*){2,}$/.test(id) && !/yourname|example|placeholder/i.test(id), 'Use a valid application identifier without placeholders.');
}
check(/^\d+(\.\d+){0,2}$/.test(config.ios?.buildNumber || ''), 'Set an iOS build number.');
check(Number.isInteger(config.android?.versionCode) && config.android.versionCode > 0, 'Set an Android version code.');
check(builds.simulator?.ios?.simulator === true, 'A signing-free iOS simulator build profile is required.');
check(builds.development?.ios?.buildConfiguration === 'Debug' && builds.preview?.distribution === 'internal', 'Provide development and internal builds.');
for (const file of [config.icon, config.plugins.find(entry => entry[0] === 'expo-splash-screen')?.[1].image]) {
  check(!!file && fs.existsSync(path.resolve(root, file)), 'Missing icon or splash asset.');
}
check(builds.production?.distribution === 'store', 'A store build profile is required.');
check(config.ios?.privacyManifests?.NSPrivacyTracking === false, 'Review the app tracking declaration.');
check(config.ios?.privacyManifests?.NSPrivacyCollectedDataTypes?.length > 0, 'Disclose optional account, backup and arrival data collection.');
if (process.argv.includes('--native')) {
  const plist = require('@expo/plist').default;
  try {
    const info = plist.parse(fs.readFileSync(path.join(root, 'ios/AroVate/Info.plist'), 'utf8'));
    const manifest = plist.parse(fs.readFileSync(path.join(root, 'ios/AroVate/PrivacyInfo.xcprivacy'), 'utf8'));
    check(info.UIBackgroundModes?.includes('location'), 'Native project needs destination background location capability.');
    check(!info.UIBackgroundModes?.includes('audio'), 'Do not enable unused background audio.');
    check(!!info.NSLocationAlwaysAndWhenInUseUsageDescription && !!info.NSMicrophoneUsageDescription, 'Native permission explanations are required.');
    check(info.NSAppTransportSecurity?.NSAllowsArbitraryLoads !== true, 'Do not permit unrestricted HTTP loads.');
    check(manifest.NSPrivacyTracking === false && manifest.NSPrivacyCollectedDataTypes?.length === config.ios.privacyManifests.NSPrivacyCollectedDataTypes.length, 'Generated privacy manifest must match app configuration.');
  } catch { errors.push('Generate the native project with npm run native:ios before checking --native.'); }
}
for (const file of ['backend/content/privacy.json', 'backend/content/support.json']) {
  const content = JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));
  check(content.title && content.intro && content.sections.length > 0, `Complete ${file}.`);
}
if (process.argv.includes('--production')) {
  // Load public build variables just as Expo does. Never print their values.
  require('@expo/env').load(root);
  for (const key of ['EXPO_PUBLIC_API_URL', 'EXPO_PUBLIC_PRIVACY_URL', 'EXPO_PUBLIC_SUPPORT_URL']) {
    try {
      const url = new URL(process.env[key] || '');
      check(url.protocol === 'https:' && !url.username && !url.password && url.hostname.includes('.') && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|localhost)$/.test(url.hostname) && (key !== 'EXPO_PUBLIC_API_URL' || (url.pathname === '/' && !url.search && !url.hash)), `${key} must be a public HTTPS URL.`);
    } catch { errors.push(`Supply ${key} for the production build.`); }
  }
  if (process.argv.includes('--android')) check(!!process.env.GOOGLE_MAPS_ANDROID_API_KEY?.trim(), 'Supply the Android Maps key.');
}
if (errors.length) {
  errors.forEach(message => console.error(`Release configuration: ${message}`));
  process.exitCode = 1;
} else {
  console.log('Release configuration checks passed. Signing, provider delivery and physical-device acceptance are separate checks.');
}
