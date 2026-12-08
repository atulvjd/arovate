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

TaskManager.defineTask<{ eventType: Location.GeofencingEventType; region: Location.LocationRegion }>(
  TASK,
  async ({ data, error }) => {
    if (error || !data || data.eventType !== Location.GeofencingEventType.Enter || Platform.OS === 'web') return;
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw) return;
    const journey: JourneyRegion = JSON.parse(raw);
    const session = await SecureStore.getItemAsync('arovate-session');
    const account = session ? JSON.parse(session)?.state?.user?.id : null;
    if (journey.owner !== account || Date.now() > journey.deadline + 600_000) {
      await stopJourneyGeofence();
      return;
    }
    if (journey.id !== data.region.identifier || journey.notified) return;
    await SecureStore.setItemAsync(KEY, JSON.stringify({ ...journey, notified: true }));
    await Notifications.scheduleNotificationAsync({
      content: {
        title: 'Near your destination?',
        body: 'Open AroVate to confirm arrival. Your missed-arrival alert stays scheduled until you confirm online.',
        data: { route: '/screens/ItineraryAlerts' },
      },
      trigger: null,
    });
  },
);

export async function stopJourneyGeofence(id?: string) {
  if (Platform.OS === 'web') return;
  if (id) {
    const raw = await SecureStore.getItemAsync(KEY);
    if (!raw || JSON.parse(raw).id !== id) return;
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

export async function reconcileJourneyGeofence(owner?: string, activeJourneys?: { id: string; deadline: string }[]) {
  if (Platform.OS === 'web') return;
  const raw = await SecureStore.getItemAsync(KEY);
  if (!raw) return;
  const journey: JourneyRegion = JSON.parse(raw);
  const active = activeJourneys?.find(item => item.id === journey.id);
  if (active) journey.deadline = Date.parse(active.deadline);
  if (journey.owner !== owner || Date.now() > journey.deadline + 600_000
    || (activeJourneys && !active)) {
    await stopJourneyGeofence();
  } else if (active) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(journey));
  }
}
