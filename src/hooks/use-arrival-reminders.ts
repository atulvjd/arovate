import { useEffect, useSyncExternalStore } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { API_URL, apiRequest } from '../lib/api';
import { useAuthStore } from '../store/use-auth-store';

type Arrival = { id: string; deadline: string; status: string };
const PREFIX = 'arrival:';

export function useArrivalReminders() {
  const authReady = useSyncExternalStore(
    notify => {
      const start = useAuthStore.persist.onHydrate(notify);
      const finish = useAuthStore.persist.onFinishHydration(notify);
      return () => { start(); finish(); };
    },
    () => useAuthStore.persist.hasHydrated(),
    () => false,
  );
  const token = useAuthStore(state => state.token);
  const accountId = useAuthStore(state => state.user?.id);
  useEffect(() => {
    if (Platform.OS === 'web' || !authReady) return;
    let running = false;
    let stopped = false;
    const isCurrent = () => !stopped && useAuthStore.getState().token === token;
    const reconcile = async () => {
      if (running || stopped || AppState.currentState === 'background') return;
      running = true;
      try {
        const result = token && API_URL ? await apiRequest<{ arrivals: Arrival[] }>('/api/arrivals', { token }) : { arrivals: [] };
        if (stopped || useAuthStore.getState().token !== token) return;
        const allowed = (await Notifications.getPermissionsAsync()).granted;
        if (!isCurrent()) return;
        const desired = new Map<string, Arrival>();
        if (allowed && token && accountId) {
          for (const arrival of result.arrivals) {
            if (arrival.status === 'scheduled' && Date.parse(arrival.deadline) > Date.now()) {
              desired.set(`${PREFIX}${accountId}:${arrival.id}:${Date.parse(arrival.deadline)}:early`, arrival);
            }
          }
        }
        const existing = await Notifications.getAllScheduledNotificationsAsync();
        for (const request of existing) {
          if (!isCurrent()) return;
          if (request.identifier.startsWith(PREFIX) && !desired.has(request.identifier)) {
            await Notifications.cancelScheduledNotificationAsync(request.identifier);
          }
        }
        const ids = new Set(existing.map(request => request.identifier));
        for (const [identifier, arrival] of desired) {
          if (!isCurrent()) return;
          if (ids.has(identifier)) continue;
          const deadline = Date.parse(arrival.deadline);
          const reminderTime = deadline - 5 * 60_000 > Date.now() ? deadline - 5 * 60_000 : deadline;
          await Notifications.scheduleNotificationAsync({
            identifier,
            content: {
              title: reminderTime < deadline ? 'Arrival check-in due soon' : 'Confirm your arrival',
              body: 'Open AroVate to confirm arrival or extend your time before the missed-arrival alert.',
              data: { route: '/screens/ItineraryAlerts' },
            },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(reminderTime) },
          });
          if (!isCurrent()) {
            await Notifications.cancelScheduledNotificationAsync(identifier);
            return;
          }
        }
      } catch {
        // A network failure leaves existing reminders intact.
      } finally { running = false; }
    };
    void reconcile();
    const interval = setInterval(reconcile, 60_000);
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void reconcile(); });
    return () => { stopped = true; clearInterval(interval); listener.remove(); };
  }, [token, accountId, authReady]);
}
