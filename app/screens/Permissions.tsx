import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Text, StyleSheet, Platform, Alert } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Theme } from '../../constants/theme';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { useAppStore } from '../../src/store/use-app-store';

export default function PermissionsScreen() {
  const router = useRouter();
  const completeOnboarding = useAppStore(state => state.completeOnboarding);
  const [busy, setBusy] = useState(false);
  const continueToApp = () => { completeOnboarding(); router.replace('/tabs/home'); };
  const requestPermissions = async () => {
    setBusy(true);
    try {
      const location = await Location.requestForegroundPermissionsAsync();
      let notificationsGranted = false;
      if (Platform.OS !== 'web') {
        if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('check-ins', { name: 'Safety check-ins', importance: AndroidImportance.HIGH });
        notificationsGranted = (await Notifications.requestPermissionsAsync()).granted;
      }
      if (!location.granted || !notificationsGranted) Alert.alert('You can continue', 'Some permissions are off. Maps and check-in reminders may be limited. You can enable permissions later in device settings.');
      continueToApp();
    } catch { Alert.alert('Permissions unavailable', 'You can continue and enable access later in device settings.'); }
    finally { setBusy(false); }
  };
  return <Screen style={styles.screen} contentStyle={{ justifyContent: 'center' }}><Card style={styles.card}>
    <Text style={styles.title}>Travel with AroVate</Text>
    <Text style={styles.description}>Location adds your current position to messages you choose to share. Notifications remind you when a safety check-in is due. Emergency calling and your saved information remain available without these permissions.</Text>
    <AppButton title="Enable location and reminders" loading={busy} onPress={requestPermissions} />
    <AppButton title="Continue for now" variant="ghost" disabled={busy} onPress={continueToApp} />
  </Card></Screen>;
}
const styles = StyleSheet.create({
  screen: { justifyContent: 'center', backgroundColor: Theme.colors.background },
  card: { gap: 20, margin: 16 },
  title: { fontSize: 28, color: Theme.colors.text, fontWeight: '700' },
  description: { fontSize: 16, lineHeight: 25, color: Theme.colors.subtleText },
});
