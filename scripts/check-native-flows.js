#!/usr/bin/env node
/* global __dirname */
// Exercise background-task decisions with mocked native services; not an OS/device test.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

async function main() {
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
  console.log('Mocked native checks passed: permission denial, concurrent entry events, corrupt state, sign-out, cancellation and expiry.');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
