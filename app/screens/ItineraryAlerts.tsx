import { useFocusEffect, useRouter } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import * as Notifications from 'expo-notifications';
import { Alert, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import AppButton from '../../components/ui/AppButton';
import { Collapsible } from '../../components/ui/collapsible';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { API_URL, apiRequest, errorMessage } from '../../src/lib/api';
import { reconcileJourneyGeofence, startJourneyGeofence, stopJourneyGeofence } from '../../src/lib/journey-geofence';
import { isDateOnly, uniqueId } from '../../src/lib/validation';
import { useAppStore } from '../../src/store/use-app-store';
import { useAuthStore } from '../../src/store/use-auth-store';

type Status = 'scheduled' | 'arrived' | 'cancelled' | 'submitting' | 'submitted' | 'failed' | 'unconfirmed' | 'expired' | 'delivered';
type Arrival = { id: string; stop: string; deadline: string; alert_after: string; phone: string; status: Status; cab: string; backup_phone: string | null; backup_status: Status | null; acknowledged_at: number | null; latitude: number | null; longitude: number | null };
type Overview = { arrivals: Arrival[]; sms_configured: boolean; acknowledgement_enabled: boolean };
const statusLabels: Record<Status, string> = {
  scheduled: 'Monitoring',
  arrived: 'Arrival confirmed',
  cancelled: 'Cancelled',
  submitting: 'Submitting SMS',
  submitted: 'SMS accepted. Waiting for delivery confirmation.',
  delivered: 'Provider reports SMS delivered.',
  failed: 'SMS failed. Contact your trusted person directly.',
  unconfirmed: 'SMS submission unconfirmed. Contact your trusted person directly.',
  expired: 'Alert expired before it could be sent. Contact your trusted person directly.',
};

// Read the clock when the user schedules or extends an alert.
function currentTime() {
  return Date.now();
}

export default function ItineraryAlerts() {
  const router = useRouter();
  const token = useAuthStore(state => state.token);
  const contacts = useAppStore(state => state.trustedContacts);
  const traveler = useAppStore(state => state.userProfile.name).trim();
  const [overview, setOverview] = useState<(Overview & { session: string }) | null>(null);
  const [stop, setStop] = useState('');
  const [cab, setCab] = useState('');
  const [latitude, setLatitude] = useState('');
  const [longitude, setLongitude] = useState('');
  const [backupContactId, setBackupContactId] = useState('');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [contactId, setContactId] = useState('');
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const requestVersion = useRef(0);
  const operationInProgress = useRef(false);
  const pending = useRef<{ body: string; id: string } | null>(null);
  const contact = contacts.find(item => item.id === contactId);
  const backupContact = contacts.find(item => item.id === backupContactId);
  const data = overview?.session === token ? overview : null;

  const refresh = useCallback(async (afterMutation = false) => {
    if (!token || !API_URL || (operationInProgress.current && !afterMutation)) return;
    const version = ++requestVersion.current;
    try {
      const result = await apiRequest<Overview>('/api/arrivals', { token });
      if (version === requestVersion.current && useAuthStore.getState().token === token) {
        setOverview({ ...result, session: token });
        void reconcileJourneyGeofence(useAuthStore.getState().user?.id, result.arrivals.filter(item => item.status === 'scheduled')).catch(() => {});
      }
    } catch (error) {
      if (version === requestVersion.current && useAuthStore.getState().token === token) setFeedback(errorMessage(error));
    }
  }, [token]);

  useFocusEffect(useCallback(() => {
    void refresh();
    const interval = setInterval(() => { void refresh(); }, 15_000);
    return () => clearInterval(interval);
  }, [refresh]));

  const run = async (work: () => Promise<string>) => {
    if (operationInProgress.current || useAuthStore.getState().token !== token) return;
    operationInProgress.current = true;
    // Invalidate any poll started before this mutation.
    requestVersion.current++;
    setBusy(true);
    setFeedback('');
    try {
      const result = await work();
      if (useAuthStore.getState().token === token) setFeedback(result);
    }
    catch (error) {
      if (useAuthStore.getState().token === token) setFeedback(`${errorMessage(error)} Refresh to check the server status.`);
    } finally { operationInProgress.current = false; setBusy(false); }
  };

  const schedule = () => {
    const phone = contact?.phone.replace(/[\s()-]/g, '') ?? '';
    if (!contact || !/^\+[1-9]\d{7,14}$/.test(phone) || traveler.length < 2 || stop.trim().length < 2) {
      setFeedback('Add your name to your profile, enter a stop, and choose a contact with a country code.');
      return;
    }
    const localDate = date.trim();
    const localTime = time.trim();
    const deadline = new Date(`${localDate}T${localTime}:00`);
    if (!isDateOnly(localDate) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(localTime)
      || !Number.isFinite(deadline.getTime()) || deadline.getTime() < currentTime() + 60_000
      || deadline.getHours() !== Number(localTime.slice(0, 2)) || deadline.getMinutes() !== Number(localTime.slice(3))) {
      setFeedback('Enter a valid local date and 24-hour time at least one minute from now.');
      return;
    }
    const backupPhone = data?.acknowledgement_enabled ? backupContact?.phone.replace(/[\s()-]/g, '') ?? null : null;
    if (backupPhone && (!/^\+[1-9]\d{7,14}$/.test(backupPhone) || backupPhone === phone)) {
      setFeedback('Choose a different backup contact with a country code.');
      return;
    }
    const lat = latitude.trim() ? Number(latitude) : null;
    const lon = longitude.trim() ? Number(longitude) : null;
    if ((lat === null) !== (lon === null) || (lat !== null && (!Number.isFinite(lat) || Math.abs(lat) > 90))
      || (lon !== null && (!Number.isFinite(lon) || Math.abs(lon) > 180))) {
      setFeedback('Enter both valid destination coordinates, or leave both empty.');
      return;
    }
    const body = { cab: cab.trim(), backup_phone: backupPhone, latitude: lat, longitude: lon, stop: stop.trim(), traveler, deadline: deadline.toISOString(), phone, consent: true };
    const signature = JSON.stringify([token, body]);
    if (pending.current?.body !== signature) pending.current = { body: signature, id: uniqueId() };
    const id = pending.current.id;
    Alert.alert(
      'Enable missed-arrival SMS?',
      `If you don’t confirm arrival by ${new Date(deadline.getTime() + 600_000).toLocaleString()}, the server will attempt to text ${contact.name} at ${phone}. The text includes your name, expected stop, and cab details. ${backupContact ? `If nobody acknowledges within ten more minutes, the server will attempt to text ${backupContact.name}. ` : ''}Confirm every selected contact agreed.`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Contact agreed', onPress: () => run(async () => {
          const saved = await apiRequest<Arrival>(`/api/arrivals/${id}`, { method: 'PUT', token, body: { id, ...body } });
          if (useAuthStore.getState().token !== token) return '';
          requestVersion.current++;
          setOverview(current => current?.session === token ? {
            ...current, arrivals: [saved, ...current.arrivals.filter(item => item.id !== saved.id)],
          } : current);
          pending.current = null;
          setStop('');
          await refresh(true);
          return 'Arrival check scheduled. Confirm your arrival online before the alert time.';
        }) },
      ],
    );
  };

  const update = (id: string, action: 'arrive' | 'cancel') => run(async () => {
    const saved = await apiRequest<Arrival>(`/api/arrivals/${id}/${action}`, { method: 'POST', token });
    requestVersion.current++;
    setOverview(current => current?.session === token ? {
      ...current, arrivals: current.arrivals.map(item => item.id === saved.id ? saved : item),
    } : current);
    await refresh(true);
    await stopJourneyGeofence(id).catch(() => {});
    return action === 'arrive' ? 'Arrival confirmed by the server.' : 'The alert was cancelled.';
  });

  const extend = (arrival: Arrival) => {
    const deadline = new Date(Math.max(currentTime(), Date.parse(arrival.deadline)) + 30 * 60_000);
    Alert.alert(
      'Extend arrival time?',
      `New arrival time: ${deadline.toLocaleString()}. The alert time moves when the server confirms.`,
      [
        { text: 'Keep current time', style: 'cancel' },
        { text: 'Extend', onPress: () => run(async () => {
          const saved = await apiRequest<Arrival>(`/api/arrivals/${arrival.id}/deadline`, {
            method: 'PATCH', token, body: { previous_deadline: arrival.deadline, deadline: deadline.toISOString() },
          });
          requestVersion.current++;
          setOverview(current => current?.session === token ? {
            ...current, arrivals: current.arrivals.map(item => item.id === saved.id ? saved : item),
          } : current);
          await refresh(true);
          return `Arrival time updated to ${new Date(saved.deadline).toLocaleString()}.`;
        }) },
      ],
    );
  };

  return (
    <Screen scrollable contentStyle={styles.content}>
      <Text style={styles.copy}>Set an expected stop and arrival time. If you haven’t checked in ten minutes after that time, the server attempts to text your trusted contact. Check in online when you arrive. If plans change, extend the deadline or cancel the alert.</Text>
      {!token && <AppButton title="Open account settings" onPress={() => router.push('/screens/Account')} />}
      {token && !API_URL && <Text style={styles.copy}>This build has no connected backend.</Text>}
      {token && API_URL && (
        <>
          {Platform.OS !== 'web' && <AppButton title="Enable arrival reminders" variant="ghost" onPress={() => run(async () => {
            const permission = await Notifications.requestPermissionsAsync();
            return permission.granted ? 'Reminders enabled. Upcoming stops will sync within one minute.' : 'Reminders are off. Enable them in device settings.';
          })} />}
          <AppButton title="Refresh alert status" variant="ghost" disabled={busy} onPress={() => refresh()} />
          {data && !data.sms_configured && <Text style={styles.copy}>Automatic SMS is unavailable on this server.</Text>}
          {data?.arrivals.map(arrival => (
            <Card key={arrival.id} style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>{arrival.stop}</Text>
              {!!arrival.cab && <Text style={styles.copy}>Cab · {arrival.cab}</Text>}
              {arrival.acknowledged_at && <Text style={styles.status}>A contact acknowledged the alert at {new Date(arrival.acknowledged_at * 1000).toLocaleString()}. Arrival is still unconfirmed.</Text>}
              {arrival.backup_phone && <Text style={styles.copy}>Backup contact · {arrival.backup_phone}{arrival.backup_status ? ` · ${statusLabels[arrival.backup_status]}` : ''}</Text>}
              <Text style={styles.copy}>Arrival due {new Date(arrival.deadline).toLocaleString()}</Text>
              <Text style={styles.copy}>Alert after {new Date(arrival.alert_after).toLocaleString()} · {arrival.phone}</Text>
              <Text style={styles.status}>{statusLabels[arrival.status]}</Text>
              {arrival.status === 'scheduled' && (
                <>
                  {arrival.latitude !== null && arrival.longitude !== null && <AppButton title="Enable destination reminder" variant="ghost" disabled={busy} onPress={() => Alert.alert(
                    'Monitor this destination?',
                    'Location is used to notify you when you enter a 150 m area near this destination. Confirm arrival online to stop the server alert. Background reminders need a native build and may be delayed by your phone. Enabling replaces any previous monitored destination.',
                    [{ text: 'Cancel', style: 'cancel' }, { text: 'Enable', onPress: () => run(async () => {
                      const owner = useAuthStore.getState().user?.id;
                      if (!owner || arrival.latitude === null || arrival.longitude === null) return '';
                      await startJourneyGeofence({ id: arrival.id, owner, deadline: Date.parse(arrival.deadline), latitude: arrival.latitude, longitude: arrival.longitude });
                      return 'Destination reminder enabled. Confirm arrival in the app when prompted.';
                    }) }],
                  )} />}
                  {arrival.latitude !== null && arrival.longitude !== null && <AppButton title="Stop destination reminder" variant="ghost" disabled={busy} onPress={() => run(async () => {
                    await stopJourneyGeofence(arrival.id);
                    return 'Destination reminder stopped. Your server arrival alert remains scheduled.';
                  })} />}
                  <AppButton title="I’ve arrived" disabled={busy} onPress={() => update(arrival.id, 'arrive')} />
                  <AppButton title="Extend by 30 minutes" variant="ghost" disabled={busy} onPress={() => extend(arrival)} />
                  <AppButton title="Cancel arrival alert" variant="ghost" disabled={busy} onPress={() => {
                    Alert.alert('Cancel this arrival alert?', 'Your contact will no longer be alerted for this stop once the server confirms cancellation.', [
                      { text: 'Keep alert', style: 'cancel' },
                      { text: 'Cancel alert', style: 'destructive', onPress: () => update(arrival.id, 'cancel') },
                    ]);
                  }} />
                </>
              )}
            </Card>
          ))}
          {data?.sms_configured && (
            <Card style={styles.card}>
              <Text accessibilityRole="header" style={styles.heading}>Start a cab journey or add a stop</Text>
              <Text style={styles.copy}>Enter the time using this phone’s current time zone.</Text>
              {[
                { label: 'Expected stop', placeholder: 'e.g. restaurant name and city', value: stop, change: setStop, max: 80 },
                { label: 'Cab number or driver details (optional)', placeholder: 'e.g. plate number and driver name', value: cab, change: setCab, max: 80 },
                { label: 'Arrival date', placeholder: 'YYYY-MM-DD', value: date, change: setDate, max: 10 },
                { label: 'Arrival time', placeholder: 'HH:MM, 24-hour time', value: time, change: setTime, max: 5 },
              ].map(field => (
                <View key={field.label} style={styles.field}>
                  <Text style={styles.status}>{field.label}</Text>
                  <TextInput accessibilityLabel={field.label} placeholder={field.placeholder} placeholderTextColor={Theme.colors.subtleText} value={field.value} onChangeText={field.change} maxLength={field.max} style={styles.input} />
                </View>
              ))}
              <Collapsible title="Destination reminder (optional)">
                <View style={styles.card}>
                  <Text style={styles.copy}>Paste the destination’s coordinates from a map pin. Enable monitoring on the saved journey to be notified when you enter a 150 m area.</Text>
                  <TextInput accessibilityLabel="Destination latitude" placeholder="Latitude" value={latitude} onChangeText={setLatitude} maxLength={20} style={styles.input} />
                  <TextInput accessibilityLabel="Destination longitude" placeholder="Longitude" value={longitude} onChangeText={setLongitude} maxLength={20} style={styles.input} />
                </View>
              </Collapsible>
              <Text style={styles.status}>Trusted contact</Text>
              {contacts.map(item => <AppButton key={item.id} title={`${item.name} · ${item.phone}`} variant={item.id === contactId ? 'primary' : 'ghost'} onPress={() => { setContactId(item.id); if (backupContactId === item.id) setBackupContactId(''); }} />)}
              {data.acknowledgement_enabled && <>
                <Text style={styles.status}>Backup contact (optional)</Text>
                <AppButton title="No backup contact" variant={backupContactId ? 'ghost' : 'primary'} onPress={() => setBackupContactId('')} />
                {contacts.filter(item => item.id !== contactId).map(item => <AppButton key={item.id} title={item.name} variant={item.id === backupContactId ? 'primary' : 'ghost'} onPress={() => setBackupContactId(item.id)} />)}
              </>}
              <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
              <AppButton title="Review and schedule alert" loading={busy} onPress={schedule} />
            </Card>
          )}
        </>
      )}
      {!!feedback && <Text accessibilityLiveRegion="polite" style={styles.status}>{feedback}</Text>}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 15 },
  card: { gap: 12 },
  field: { gap: 5 },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 21 },
  heading: { color: Theme.colors.text, fontWeight: '700', fontSize: 20 },
  status: { color: Theme.colors.text, fontWeight: '600', lineHeight: 22 },
  input: { borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, paddingHorizontal: 12, minHeight: 48, color: Theme.colors.text },
});
