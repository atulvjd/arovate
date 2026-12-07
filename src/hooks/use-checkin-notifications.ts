import { useEffect } from 'react';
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
  useEffect(() => {
    if (Platform.OS === 'web' || !ready || !hydrated || !navigation?.key) return;
    const openReminder = (response: Notifications.NotificationResponse | null) => {
      if (response?.notification.request.content.data?.route === '/screens/ItineraryAlerts') {
        router.push('/screens/ItineraryAlerts');
        void Notifications.clearLastNotificationResponseAsync();
        return;
      }
      const checkIn = useAppStore.getState().checkIn;
      if (response && checkIn?.notificationId === response.notification.request.identifier) {
        router.push('/screens/SafetyCheckIn');
        void Notifications.clearLastNotificationResponseAsync();
      }
    };
    const subscription = Notifications.addNotificationResponseReceivedListener(openReminder);
    void Notifications.getLastNotificationResponseAsync().then(openReminder).catch(() => {});
    return () => subscription.remove();
  }, [ready, hydrated, navigation?.key, router]);
}
