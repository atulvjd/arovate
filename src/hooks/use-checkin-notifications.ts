import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useRootNavigationState, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { useAppStore } from '../store/use-app-store';
import { useHydration } from './use-hydration';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

export function useCheckInNotifications(ready: boolean) {
  const router = useRouter();
  const navigation = useRootNavigationState();
  const hydrated = useHydration();
  const handled = useRef('');
  useEffect(() => {
    if (Platform.OS === 'web' || !ready || !hydrated || !navigation?.key) return;
    let active = true;
    const openReminder = (response: Notifications.NotificationResponse | null) => {
      if (!active || !response) return;
      const event = `${response.notification.request.identifier}:${response.notification.date}`;
      if (handled.current === event) return;
      handled.current = event;
      if (response.notification.request.content.data?.route === '/screens/ItineraryAlerts') {
        router.push('/screens/ItineraryAlerts');
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
        return;
      }
      const checkIn = useAppStore.getState().checkIn;
      if (response && checkIn?.notificationId === response.notification.request.identifier) {
        router.push('/screens/SafetyCheckIn');
        void Notifications.clearLastNotificationResponseAsync().catch(() => {});
      }
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(openReminder);
    void Notifications.getLastNotificationResponseAsync().then(openReminder).catch(() => {});
    return () => { active = false; subscription.remove(); };
  }, [ready, hydrated, navigation?.key, router]);
}
