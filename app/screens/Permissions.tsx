import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { View, Text, StyleSheet, Platform, Alert } from 'react-native';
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
    <View style={styles.emblem}><Ionicons name="compass-outline" size={56} color={Theme.colors.primary} /></View><Text style={styles.eyebrow}>WELCOME TO AROVATE</Text><Text style={styles.title}>{'More wonder.\nLess worry.'}</Text>
    <Text style={styles.description}>Location adds your current position to messages you choose to share. Notifications remind you when a safety check-in is due. Emergency calling and your saved information remain available without these permissions.</Text>
    <AppButton title="Enable location and reminders" loading={busy} onPress={requestPermissions} />
    <AppButton title="Continue for now" variant="ghost" disabled={busy} onPress={continueToApp} />
  </Card></Screen>;
}
const styles = StyleSheet.create({
  screen: { justifyContent: 'center', backgroundColor: Theme.colors.background },
  card: { gap: 22, margin: 22, padding: 26 }, emblem: { width: 88, height: 88, borderRadius: 30, backgroundColor: '#EAF0DF', alignItems: 'center', justifyContent: 'center', marginBottom: 8 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.8, color: Theme.colors.subtleText },
  title: { fontSize: 38, letterSpacing: -1.4, color: Theme.colors.text, fontWeight: '700' },
  description: { fontSize: 16, lineHeight: 25, color: Theme.colors.subtleText },
});
