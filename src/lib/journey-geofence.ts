import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const TASK = 'arovate-cab-arrival';
const KEY = 'arovate-cab-region';
type JourneyRegion = {
  id: string;
  owner: string;
  deadline: number;
  latitude: number;
  longitude: number;
  notified: boolean;
};

function parseJourney(raw: string | null): JourneyRegion | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    return value && typeof value.id === 'string' && value.id && typeof value.owner === 'string' && value.owner
      && Number.isFinite(value.deadline) && Number.isFinite(value.latitude) && Math.abs(value.latitude) <= 90
      && Number.isFinite(value.longitude) && Math.abs(value.longitude) <= 180 && typeof value.notified === 'boolean'
      ? value : null;
  } catch { return null; }
}

function sessionOwner(raw: string | null): string | undefined {
  try { return JSON.parse(raw ?? 'null')?.state?.user?.id; } catch { return undefined; }
}

// Multiple entry events can arrive before a secure-storage write finishes.
let backgroundWork: Promise<void> = Promise.resolve();

function serialize(work: () => Promise<void>) {
  const task = backgroundWork.then(work);
  backgroundWork = task.catch(() => {});
  return task;
}

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
  TASK,
  ({ data, error }) => {
    return serialize(async () => {
      if (error || !data || data.eventType !== Location.GeofencingEventType.Enter || Platform.OS === 'web') return;
      const raw = await SecureStore.getItemAsync(KEY);
      if (!raw) return;
      const journey = parseJourney(raw);
      if (!journey) { await clearRegion(); return; }
      const session = await SecureStore.getItemAsync('arovate-session');
      const account = sessionOwner(session);
      if (journey.owner !== account || Date.now() > journey.deadline + 600_000) {
        await clearRegion(journey.id);
        return;
      }
      if (journey.id !== data.region.identifier || journey.notified) return;
      await Notifications.scheduleNotificationAsync({
        content: {
          title: 'Near your destination?',
          body: 'Open AroVate to confirm arrival. Your missed-arrival alert stays scheduled until you confirm online.',
          data: { route: '/screens/ItineraryAlerts' },
        },
        trigger: null,
      });
      await SecureStore.setItemAsync(KEY, JSON.stringify({ ...journey, notified: true }));
    });
  },
);

export function stopJourneyGeofence(id?: string) {
  return serialize(() => clearRegion(id));
}

async function clearRegion(id?: string) {
  if (Platform.OS === 'web') return;
  if (id) {
    const raw = await SecureStore.getItemAsync(KEY);
    const stored = parseJourney(raw);
    if (stored && stored.id !== id) return;
  }
  // Remove authorization first so queued events cannot issue a reminder.
  await SecureStore.deleteItemAsync(KEY);
  if (await Location.hasStartedGeofencingAsync(TASK)) await Location.stopGeofencingAsync(TASK);
}

export async function startJourneyGeofence(journey: Omit<JourneyRegion, 'notified'>) {
  if (Platform.OS === 'web' || !await TaskManager.isAvailableAsync()) {
    throw new Error('Destination reminders require an installed native build on your phone.');
  }
  if (!(await Location.requestForegroundPermissionsAsync()).granted) throw new Error('Location permission is required.');
  if (!(await Notifications.requestPermissionsAsync()).granted) throw new Error('Notification permission is required for destination reminders.');
  if (!(await Location.requestBackgroundPermissionsAsync()).granted) throw new Error('Allow background location in device Settings to receive destination reminders.');
  return serialize(() => registerRegion(journey));
}

async function registerRegion(journey: Omit<JourneyRegion, 'notified'>) {
  if (sessionOwner(await SecureStore.getItemAsync('arovate-session')) !== journey.owner) {
    throw new Error('Your account changed. Reopen the journey before enabling its reminder.');
  }
  await SecureStore.setItemAsync(KEY, JSON.stringify({ ...journey, notified: false }));
  try {
    await Location.startGeofencingAsync(TASK, [{
      identifier: journey.id, latitude: journey.latitude, longitude: journey.longitude,
      radius: 150, notifyOnEnter: true, notifyOnExit: false,
    }]);
  } catch (error) {
    await SecureStore.deleteItemAsync(KEY);
    throw error;
  }
}

type ActiveJourney = { id: string; deadline: string };
export function reconcileJourneyGeofence(owner?: string, activeJourneys?: ActiveJourney[]) {
  return serialize(() => reconcile(owner, activeJourneys));
}

async function reconcile(owner?: string, activeJourneys?: ActiveJourney[]) {
  if (Platform.OS === 'web') return;
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return;
  const journey = parseJourney(raw);
  if (!journey) { await clearRegion(); return; }
  const active = activeJourneys?.find(item => item.id === journey.id);
  if (active) journey.deadline = Date.parse(active.deadline);
  if (journey.owner !== owner || !Number.isFinite(journey.deadline) || Date.now() > journey.deadline + 600_000
    || (activeJourneys && !active)) {
    await clearRegion();
  } else if (active) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(journey));
  }
}
