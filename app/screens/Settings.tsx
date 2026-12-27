import { stopJourneyGeofence } from '../../src/lib/journey-geofence';
import { useAuthStore } from '../../src/store/use-auth-store';
import React, { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { File } from 'expo-file-system';
import AppButton from '../../components/ui/AppButton';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';
import { INDIA_EMERGENCY_NUMBER, INDIA_EMERGENCY_SOURCE, localEmergencyNumber } from '../../src/lib/emergency-dialing';
import { errorMessage } from '../../src/lib/api';

export default function SettingsScreen() {
  const router = useRouter();
  const { emergencyDestination, setEmergencyDestination, openDialerOnSOS, setOpenDialerOnSOS } = useAppStore();
  const [destination, setDestination] = useState(emergencyDestination?.name ?? '');
  const [number, setNumber] = useState(emergencyDestination?.number ?? '');
  const [dialerFeedback, setDialerFeedback] = useState('');
  const canAutoDial = Boolean(localEmergencyNumber(emergencyDestination?.number ?? ''));
  const saveDestination = () => {
    const normalized = localEmergencyNumber(number);
    if (!destination.trim() || !normalized) {
      setDialerFeedback('Enter a country or region and a local emergency number with 3–8 digits.');
      return;
    }
    setEmergencyDestination({ name: destination.trim(), number: normalized });
    setDialerFeedback(`Saved ${normalized} for ${destination.trim()} on this device.`);
  };
  const [busy, setBusy] = useState(false);
  const clearDeviceData = () => Alert.alert('Delete data on this device?', 'This signs you out on this device and removes your local profile, contacts, trips, reports, recordings, and reminder. Your cloud account, backup, and scheduled server alerts are kept. Cancel arrival alerts online before deleting device data.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Review server alerts', onPress: () => router.push('/screens/ItineraryAlerts') },
    { text: 'Delete device data', style: 'destructive', onPress: async () => {
      setBusy(true);
      try {
        const state = useAppStore.getState();
        useAuthStore.getState().clearSession();
        await useAuthStore.persist.clearStorage();
        if (Platform.OS !== 'web') {
          await stopJourneyGeofence();
          const scheduled = await Notifications.getAllScheduledNotificationsAsync();
          await Promise.all(scheduled.filter(item => item.identifier.startsWith('arrival:'))
            .map(item => Notifications.cancelScheduledNotificationAsync(item.identifier)));
        }
        if (state.checkIn?.notificationId && Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(state.checkIn.notificationId);
        for (const recording of state.recordings) {
          if (Platform.OS !== 'web') { const file = new File(recording.uri); if (file.exists) file.delete(); }
        }
        useAppStore.setState(useAppStore.getInitialState(), true);
        router.replace('/');
      } catch (error) { Alert.alert('Could not finish deletion', errorMessage(error)); }
      finally { setBusy(false); }
    } },
  ]);
  return <Screen><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Card style={styles.card}>
      <Text accessibilityRole="header" style={styles.subtitle}>Emergency destination</Text>
      <Text style={styles.description}>Check your destination’s official emergency number before you travel. You can view the saved number offline on this device.</Text>
      <AppButton title="Use India · 112" variant="ghost" onPress={() => {
        setDestination('India');
        setNumber(INDIA_EMERGENCY_NUMBER);
        setDialerFeedback('India’s number is filled in. Tap Save emergency destination to use it.');
      }} />
      <Text accessibilityRole="link" style={styles.link} onPress={() => {
        void Linking.openURL(INDIA_EMERGENCY_SOURCE).catch(error => Alert.alert('Could not open the source', errorMessage(error)));
      }}>Official India emergency number</Text>
      <Text style={styles.fieldLabel}>Country or region</Text>
      <TextInput accessibilityLabel="Country or region" autoCapitalize="words" maxLength={80} value={destination} onChangeText={setDestination} style={styles.input} />
      <Text style={styles.fieldLabel}>Local emergency number</Text>
      <TextInput accessibilityLabel="Local emergency number" keyboardType="number-pad" maxLength={8} value={number} onChangeText={setNumber} style={styles.input} />
      <AppButton title="Save emergency destination" onPress={saveDestination} />
      {!!dialerFeedback && <Text accessibilityLiveRegion="polite" style={styles.description}>{dialerFeedback}</Text>}
      {emergencyDestination && <AppButton title="Clear saved destination" variant="ghost" onPress={() => {
        setEmergencyDestination(null);
        setDestination('');
        setNumber('');
        setDialerFeedback('Emergency destination cleared.');
      }} />}
      <View style={styles.row}>
        <Text style={styles.description}>Open the dialer when you activate SOS</Text>
        <Switch accessibilityLabel="Open dialer on SOS" disabled={!canAutoDial} value={canAutoDial && openDialerOnSOS} onValueChange={setOpenDialerOnSOS} />
      </View>
      <Text style={styles.description}>You confirm the call on your phone. Changing destination turns this option off until you enable it again.</Text>
      <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
    </Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Permissions</Text><Text style={styles.description}>Enable location for position sharing, microphone access for recording, and notifications for check-in reminders.</Text>
      <AppButton title="Open device settings" variant="ghost" onPress={() => { void Linking.openSettings().catch(error => Alert.alert('Settings unavailable', errorMessage(error))); }} />
    </Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Your data</Text>
      <AppButton title="Privacy and help" variant="ghost" onPress={() => router.push('/screens/Privacy')} /><Text style={styles.description}>Profile details, contacts, trips, reports, and audio files stay on this device until you choose to share or upload them. Your native account session is kept in the iPhone Keychain. Profile data and audio are stored in the app’s local storage.</Text>
      <Text style={styles.description}>Cloud backups are optional and include your profile and medical details. Audio files and active reminders are excluded. Deleting device data leaves cloud data intact; deleting your cloud account leaves device data intact.</Text>
      <AppButton title="Account, backup & cloud deletion" onPress={() => router.push('/screens/Account')} />
      <AppButton title="Delete device data" variant="ghost" loading={busy} onPress={clearDeviceData} />
    </Card>
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 },
  subtitle: { fontSize: 20, fontWeight: '600', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 24, flex: 1 },
  fieldLabel: { color: Theme.colors.text, fontWeight: '600' },
  input: { minHeight: 48, borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, paddingHorizontal: 12, color: Theme.colors.text, backgroundColor: Theme.colors.background },
  link: { color: Theme.colors.primary, fontWeight: '600', paddingVertical: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 20 },
});
