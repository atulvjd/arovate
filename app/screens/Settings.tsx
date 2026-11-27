import React, { useState } from 'react';
import { Alert, Linking, Platform, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { File } from 'expo-file-system';
import AppButton from '../../components/ui/AppButton';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';
import { errorMessage } from '../../src/lib/api';

export default function SettingsScreen() {
  const router = useRouter();
  const { sosSettings, updateSOSSettings } = useAppStore();
  const [busy, setBusy] = useState(false);
  const clearDeviceData = () => Alert.alert('Delete data on this device?', 'This removes your local profile, contacts, trips, reports, recordings, and reminder. Your cloud account and backup are kept.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete device data', style: 'destructive', onPress: async () => {
      setBusy(true);
      try {
        const state = useAppStore.getState();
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
  return <Screen><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>Settings</Text>
    <Card style={styles.card}><Text style={styles.subtitle}>Emergency dialer</Text>
      <View style={styles.row}><Text style={styles.description}>Open the dialer when you activate SOS</Text><Switch accessibilityLabel="Open dialer on SOS" value={sosSettings.autoCallEmergency} onValueChange={value => updateSOSSettings({ autoCallEmergency: value })} /></View>
      <Text style={styles.description}>You confirm the call on your iPhone. No contact messages are sent automatically.</Text>
      <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
    </Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Permissions</Text><Text style={styles.description}>Enable location for position sharing, microphone access for recording, and notifications for check-in reminders.</Text>
      <AppButton title="Open device settings" variant="ghost" onPress={() => { void Linking.openSettings().catch(error => Alert.alert('Settings unavailable', errorMessage(error))); }} />
    </Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Your data</Text><Text style={styles.description}>Profile details, contacts, trips, reports, and audio files stay on this device until you choose to share or upload them. Your native account session is kept in the iPhone Keychain. Profile data and audio are stored in the app’s local storage.</Text>
      <Text style={styles.description}>Cloud backups are optional and include your profile and medical details. Audio files and active reminders are excluded. Deleting device data leaves cloud data intact; deleting your cloud account leaves device data intact.</Text>
      <AppButton title="Account, backup & cloud deletion" onPress={() => router.push('/screens/Account')} />
      <AppButton title="Delete device data" variant="ghost" loading={busy} onPress={clearDeviceData} />
    </Card>
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 }, title: { fontSize: 28, fontWeight: '700', color: Theme.colors.text },
  subtitle: { fontSize: 20, fontWeight: '600', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 24, flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 20 },
});
