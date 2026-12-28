#!/usr/bin/env node
/* global __dirname */
// Exercise background-task decisions with mocked native services; not an OS/device test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadLibrary(name, context = {}) {
  const code = fs.readFileSync(path.resolve(__dirname, '../src/lib', name + '.ts'), 'utf8');
  const exports = {};
  vm.runInNewContext(ts.transpileModule(code, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, { exports, ...context });
  return exports;
}

async function checkJourneyStatus() {
  const { approved, confirmSchedule, countdown, validateArrival, backupLabel } = loadLibrary('journey-status');
  const now = Date.UTC(2026, 1, 1, 10);
  const arrival = {
    id: 'sample', backup_phone: null, cab: '', latitude: null, longitude: null, phone: '+15550100001', stop: 'Demo stop', status: 'scheduled',
    deadline: new Date(now).toISOString(), alert_after: new Date(now + 600000).toISOString(),
  };
  assert.ok(approved([arrival.phone], '+1 (555) 010-0001'));
  assert.equal(approved([], arrival.phone), false);
  assert.equal(approved(undefined, arrival.phone), false);
  confirmSchedule(arrival, 'sample', { ...arrival, stop: 'Demo   stop' });
  for (const change of [{ phone: '+15550100002' }, { backup_phone: arrival.phone }, { stop: 'Other' },
    { latitude: 1 }, { cab: 'Other' }, { deadline: new Date(now + 1000).toISOString() }]) {
    assert.throws(() => confirmSchedule(arrival, 'sample', { ...arrival, ...change }), /different journey/);
  }
  for (const change of [{ backup_status: 'unknown' }, { acknowledged_at: 'yes' }, { alert_after: arrival.deadline }]) {
    assert.throws(() => validateArrival({ ...arrival, ...change }), /did not confirm/);
  }
  assert.match(countdown(arrival, now - 1000), /Arrival in 00:00:01/);
  assert.match(countdown(arrival, now), /Grace period left 00:10:00/);
  assert.match(countdown(arrival, now + 600000), /Refresh/);
  assert.match(backupLabel({ ...arrival, acknowledged_at: 1, backup_status: 'submitted' }), /accepted/);

  let online = false;
  assert.equal(loadLibrary('api', {
    __DEV__: false, process: { env: { EXPO_PUBLIC_API_URL: 'http://example.invalid' } },
  }).API_URL, '');
  const api = loadLibrary('api', {
    __DEV__: false,
    process: { env: { EXPO_PUBLIC_API_URL: 'https://example.invalid' } },
    setTimeout, clearTimeout, AbortController,
    fetch: async () => {
      if (!online) throw new Error('offline');
      return { ok: true, json: async () => ({ ...arrival, status: 'arrived' }) };
    },
  });
  const checkIn = async () => validateArrival(await api.apiRequest('/api/arrivals/sample/arrive', { method: 'POST' }), 'sample', 'arrived');
  await assert.rejects(checkIn(), /could not be confirmed/);
  assert.throws(() => validateArrival(arrival, 'sample', 'arrived'), /did not confirm/);
  assert.throws(() => validateArrival(arrival, 'different', 'scheduled'), /did not confirm/);
  online = true;
  assert.equal((await checkIn()).status, 'arrived');
  console.log('Mocked journey checks passed: approval, grace boundaries, escalation, offline check-in, stale replies and recovery.');
}

async function main() {
  await checkJourneyStatus();
  let callback;
  let stopped = 0;
  let permission = true;
  const storage = new Map();
  const notifications = [];
  const modules = {
    'expo-task-manager': { defineTask: (_name, handler) => { callback = handler; }, isAvailableAsync: async () => true },
    'expo-secure-store': {
      getItemAsync: async key => storage.get(key) ?? null,
      setItemAsync: async (key, value) => { storage.set(key, value); },
      deleteItemAsync: async key => { storage.delete(key); },
    },
    'expo-location': {
      GeofencingEventType: { Enter: 1, Exit: 2 },
      hasStartedGeofencingAsync: async () => true,
      stopGeofencingAsync: async () => { stopped++; },
      startGeofencingAsync: async () => {},
      requestForegroundPermissionsAsync: async () => ({ granted: permission }),
      requestBackgroundPermissionsAsync: async () => ({ granted: permission }),
    },
    'expo-notifications': {
      requestPermissionsAsync: async () => ({ granted: permission }),
      scheduleNotificationAsync: async request => { notifications.push(request); },
    },
    'react-native': { Platform: { OS: 'ios' } },
  };
  const filename = path.resolve(__dirname, '../src/lib/journey-geofence.ts');
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const api = {};
  vm.runInNewContext(source, { exports: api, require: name => {
    assert.ok(name in modules, `Unexpected native dependency: ${name}`);
    return modules[name];
  }, Date, JSON, Promise, Error, Number });
  const journey = { id: 'journey', owner: 'owner', deadline: Date.now() + 60000, latitude: 10, longitude: 20 };
  const enter = id => callback({ data: { eventType: 1, region: { identifier: id } } });
  const session = () => storage.set('arovate-session', JSON.stringify({ state: { user: { id: 'owner' } } }));
  session();
  permission = false;
  await assert.rejects(api.startJourneyGeofence(journey), /permission/);
  assert.equal(storage.has('arovate-cab-region'), false);
  permission = true;
  await api.startJourneyGeofence(journey);
  await enter('different');
  assert.equal(notifications.length, 0);
  await Promise.all([enter('journey'), enter('journey')]);
  assert.equal(notifications.length, 1, 'Concurrent entry events must issue one reminder');
  assert.equal(notifications[0].content.data.route, '/screens/ItineraryAlerts');
  storage.set('arovate-cab-region', '{corrupt');
  await enter('journey');
  assert.equal(storage.has('arovate-cab-region'), false);
  await api.startJourneyGeofence(journey);
  storage.delete('arovate-session');
  await enter('journey');
  assert.equal(notifications.length, 1, 'Signed-out accounts must not receive journey reminders');
  assert.equal(storage.has('arovate-cab-region'), false);
  session();
  await api.startJourneyGeofence(journey);
  await api.reconcileJourneyGeofence('owner', []);
  assert.equal(storage.has('arovate-cab-region'), false, 'Cancelled or arrived journeys must stop monitoring');
  await api.startJourneyGeofence({ ...journey, deadline: Date.now() - 700000 });
  await enter('journey');
  assert.equal(notifications.length, 1, 'Expired journeys must not notify');
  assert.ok(stopped >= 4);
  await api.startJourneyGeofence(journey);
  const schedule = modules['expo-notifications'].scheduleNotificationAsync;
  modules['expo-notifications'].scheduleNotificationAsync = async () => { throw new Error('Notification rejected'); };
  await assert.rejects(enter('journey'), /Notification rejected/);
  modules['expo-notifications'].scheduleNotificationAsync = schedule;
  await Promise.all([enter('journey'), api.reconcileJourneyGeofence('owner', [{ id: journey.id, deadline: new Date(journey.deadline).toISOString() }])]);
  await enter('journey');
  assert.equal(notifications.length, 2, 'Failed notification must be retryable, reconciliation must not restore stale state');
  await Promise.all([api.stopJourneyGeofence(journey.id), enter('journey')]);
  assert.equal(notifications.length, 2, 'A queued event cannot resurrect a cancelled reminder');
  console.log('Mocked native checks passed: permission denial, concurrent entry events, corrupt state, sign-out, cancellation and expiry.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
