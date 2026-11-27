import React from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { callNumber, openDirections } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';

export default function HelpScreen() {
  const router = useRouter();
  const open = async (action: () => Promise<unknown>) => {
    try { await action(); } catch (error) { Alert.alert('Could not open', errorMessage(error)); }
  };
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>Help & resources</Text>
    <Text style={styles.description}>These tools work without a live concierge. For immediate help, contact local emergency services directly.</Text>
    <Card style={styles.card}><Text style={styles.subtitle}>Emergency in India</Text><Text style={styles.description}>112 is India’s integrated emergency response number. Opening the dialer does not confirm that a call connected.</Text><AppButton title="Call 112" onPress={() => open(() => callNumber('112'))} /><AppButton title="Official 112 India information" variant="ghost" onPress={() => open(() => Linking.openURL('https://112.gov.in/'))} /></Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Find assistance</Text><AppButton title="Find a hospital in Maps" variant="ghost" onPress={() => open(() => openDirections('hospital'))} /><AppButton title="Find a police station in Maps" variant="ghost" onPress={() => open(() => openDirections('police station'))} /><Text style={styles.description}>Check the place details and opening hours in Maps before travelling there.</Text></Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Keep your details ready</Text><Text style={styles.description}>Save your accommodation address, a trusted contact, and the medical details you want to have available. Local information is stored on this device.</Text><AppButton title="Update profile" variant="ghost" onPress={() => router.push('/tabs/profile')} /><AppButton title="Manage contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} /></Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Using the safety tools</Text><Text style={styles.description}>Location messages contain a snapshot of your position at the stated time. You choose the app and recipient, then send the message. Check-in reminders notify you on this device; they do not send automatic alerts to contacts.</Text><AppButton title="Set a check-in" variant="ghost" onPress={() => router.push('/screens/SafetyCheckIn')} /></Card>
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 }, title: { fontSize: 28, fontWeight: '700', color: Theme.colors.text },
  subtitle: { fontSize: 20, fontWeight: '700', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 24, fontSize: 16 },
});
