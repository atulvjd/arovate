import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, Platform, AppState } from 'react-native';
import { useNavigation, useRouter } from 'expo-router';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { useAppStore } from '../../src/store/use-app-store';
import { Theme } from '../../constants/theme';
import { composeSMS, safetyMessage } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';
import { uniqueId } from '../../src/lib/validation';

export default function SafetyCheckInScreen() {
  const navigation = useNavigation();
  const router = useRouter();
  const { trustedContacts, checkIn, setCheckIn, markSafe } = useAppStore();
  const [duration, setDuration] = useState(15);
  const [contactId, setContactId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now);
  const [busy, setBusy] = useState(false);
  const contact = trustedContacts.find(item => item.id === contactId);
  const timeLeft = checkIn ? Math.max(0, Math.ceil((Date.parse(checkIn.deadline) - now) / 1000)) : 0;

  useEffect(() => { navigation.setOptions({ title: 'Safety Check-in' }); }, [navigation]);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const subscription = AppState.addEventListener('change', () => setNow(Date.now()));
    return () => { clearInterval(timer); subscription.remove(); };
  }, []);

  const start = async () => {
    if (!contact || busy) return;
    setBusy(true);
    const deadline = new Date(Date.now() + duration * 60000);
    let notificationId: string | null = null;
    try {
      if (Platform.OS !== 'web') {
        if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('check-ins', { name: 'Safety check-ins', importance: AndroidImportance.HIGH });
        const permission = await Notifications.requestPermissionsAsync();
        if (permission.granted) notificationId = await Notifications.scheduleNotificationAsync({
          content: { title: 'Time to check in', body: `Mark yourself safe or message ${contact.name}. No message is sent automatically.`, data: { route: '/screens/SafetyCheckIn' } },
          trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: deadline, channelId: 'check-ins' },
        });
      }
    } catch { /* Persist a usable foreground timer even when scheduling is unavailable. */ }
    setCheckIn({ id: uniqueId(), deadline: deadline.toISOString(), contact, notificationId });
    setNow(Date.now());
    setBusy(false);
    if (!notificationId) Alert.alert('Timer started', 'Notifications are unavailable. Keep the app open to see your countdown. Contacts are not notified automatically.');
  };

  const finish = async () => {
    if (busy || !checkIn) return;
    setBusy(true);
    try {
      if (checkIn.notificationId && Platform.OS !== 'web') await Notifications.cancelScheduledNotificationAsync(checkIn.notificationId);
      markSafe();
      Alert.alert('Marked safe', 'The reminder is cancelled. You can share an update separately.');
    } catch (error) { Alert.alert('Could not cancel reminder', errorMessage(error)); }
    finally { setBusy(false); }
  };
  const messageContact = async () => {
    if (!checkIn || busy) return;
    setBusy(true);
    try {
      await composeSMS(checkIn.contact.phone, await safetyMessage(timeLeft > 0 ? 'I am checking in. Please keep in touch with me.' : 'My safety check-in is overdue. Please contact me to check that I am safe.'));
    } catch (error) { Alert.alert('Could not open message', errorMessage(error)); }
    finally { setBusy(false); }
  };

  return <Screen><ScrollView contentContainerStyle={styles.content}>
    <Text style={styles.title}>{checkIn ? (timeLeft === 0 ? 'Check-in overdue' : 'Check-in in progress') : 'Set a check-in reminder'}</Text>
    <Text style={styles.description}>This reminder is for you. To notify a contact, open a message and send it yourself.</Text>
    <AppButton title="Schedule an itinerary arrival alert" variant="ghost" onPress={() => router.push('/screens/ItineraryAlerts')} />
    {checkIn ? <Card style={styles.card}>
      <Text style={styles.timer}>{Math.floor(timeLeft / 60).toString().padStart(2, '0')}:{(timeLeft % 60).toString().padStart(2, '0')}</Text>
      <Text style={styles.description}>Due {new Date(checkIn.deadline).toLocaleString()} · Contact: {checkIn.contact.name}</Text>
      <AppButton title="I'm safe — finish check-in" loading={busy} onPress={finish} />
      <AppButton title={`Message ${checkIn.contact.name}`} variant="ghost" disabled={busy} onPress={messageContact} />
    </Card> : <>
      <Card style={styles.card}><Text style={styles.subtitle}>Remind me after</Text><View style={styles.options}>
        {[5, 10, 15, 30, 45, 60].map(minutes => <AppButton key={minutes} title={`${minutes} min`} variant={duration === minutes ? 'primary' : 'ghost'} onPress={() => setDuration(minutes)} />)}
      </View></Card>
      <Card style={styles.card}><Text style={styles.subtitle}>Choose a contact</Text>
        {trustedContacts.map(item => <AppButton key={item.id} title={`${item.name} · ${item.phone}`} variant={item.id === contactId ? 'primary' : 'ghost'} onPress={() => setContactId(item.id)} />)}
        <AppButton title="Manage contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
      </Card>
      <AppButton title="Start check-in" loading={busy} disabled={!contact} onPress={start} />
    </>}
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, title: { fontSize: 26, fontWeight: '700', color: Theme.colors.text },
  description: { color: Theme.colors.subtleText, lineHeight: 23 }, subtitle: { color: Theme.colors.text, fontWeight: '700', fontSize: 18 },
  card: { gap: 16 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 }, timer: { fontSize: 56, textAlign: 'center', color: Theme.colors.primary },
});
