import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import MapPreview from '../../components/ui/MapPreview';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { IncidentReport, useAppStore } from '../../src/store/use-app-store';
import { useAuthStore } from '../../src/store/use-auth-store';
import { apiRequest, errorMessage } from '../../src/lib/api';
import { currentLocation } from '../../src/lib/safety-actions';
import { uniqueId } from '../../src/lib/validation';

const categories = ['theft', 'harassment', 'danger', 'unsafe-feeling', 'other'] as const;
export default function ReportsScreen() {
  const router = useRouter();
  const { incidentReports, addIncidentReport, updateReportStatus } = useAppStore();
  const token = useAuthStore(state => state.token);
  const [category, setCategory] = useState<(typeof categories)[number]>('unsafe-feeling');
  const [location, setLocation] = useState('');
  const [description, setDescription] = useState('');
  const [coordinates, setCoordinates] = useState<{ latitude: number; longitude: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const recent = useMemo(() => [...incidentReports].reverse(), [incidentReports]);

  const upload = async (report: IncidentReport) => {
    if (!token) throw new Error('Sign in from Account & backup to submit a saved report.');
    const { id, category, location, description, timestamp, latitude, longitude } = report;
    await apiRequest(`/api/reports/${encodeURIComponent(id)}`, { method: 'PUT', token, body: { id, category, location, description, timestamp, latitude, longitude } });
    updateReportStatus(id, 'pending');
  };
  const submit = async () => {
    if (busy) return;
    if (location.trim().length < 2 || description.trim().length < 5) {
      Alert.alert('Add more detail', 'Enter a location and at least five characters describing what happened.'); return;
    }
    setBusy(true);
    const report: IncidentReport = { id: uniqueId(), category, location: location.trim(), description: description.trim(), timestamp: new Date().toISOString(), status: 'local', ...coordinates };
    addIncidentReport(report); setLocation(''); setDescription(''); setCoordinates(null);
    try {
      if (token) { await upload(report); Alert.alert('Report received', 'Saved to your account as pending. It has not been verified or published.'); }
      else Alert.alert('Saved on this device', 'Sign in to submit this report. It has not been sent or verified.');
    } catch (error) { Alert.alert('Saved locally', errorMessage(error)); }
    finally { setBusy(false); }
  };
  const attachPosition = async () => {
    setBusy(true);
    try { const result = await currentLocation(); setCoordinates({ latitude: result.coords.latitude, longitude: result.coords.longitude }); }
    catch (error) { Alert.alert('Location unavailable', errorMessage(error)); }
    finally { setBusy(false); }
  };
  const retry = async (report: IncidentReport) => {
    if (busy) return;
    setBusy(true);
    try { await upload(report); } catch (error) { Alert.alert('Could not submit', errorMessage(error)); }
    finally { setBusy(false); }
  };
  return <Screen><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Report an incident</Text>
    <Text style={styles.description}>For an emergency, open the SOS tab. Reports are private submissions and do not request emergency assistance.</Text>
    <Card style={styles.card}>
      <Text style={styles.label}>Category</Text>
      <View style={styles.options}>{categories.map(item => <AppButton key={item} title={item.replace('-', ' ')} variant={category === item ? 'primary' : 'ghost'} disabled={busy} onPress={() => setCategory(item)} />)}</View>
      <Text style={styles.label}>Location / landmark</Text>
      <TextInput style={styles.input} placeholder="Market, street, station…" placeholderTextColor={Theme.colors.subtleText} maxLength={300} value={location} onChangeText={setLocation} />
      <Text style={styles.label}>What happened?</Text>
      <TextInput style={[styles.input, { minHeight: 120, textAlignVertical: 'top' }]} multiline maxLength={3000} placeholder="Describe what you observed." placeholderTextColor={Theme.colors.subtleText} value={description} onChangeText={setDescription} />
      <AppButton title={coordinates ? 'Update attached GPS location' : 'Attach current GPS location'} variant="ghost" disabled={busy} onPress={attachPosition} />
      {coordinates && <><Text style={styles.description}>Attached: {coordinates.latitude.toFixed(5)}, {coordinates.longitude.toFixed(5)}. Only use this for an incident at your current position.</Text>
        <MapPreview region={{ ...coordinates, latitudeDelta: 0.015, longitudeDelta: 0.015 }} markers={[{ id: 'position', coordinate: coordinates, label: location || 'Attached location' }]} />
        <AppButton title="Remove location" variant="ghost" disabled={busy} onPress={() => setCoordinates(null)} /></>}
      <AppButton title={token ? 'Save and submit report' : 'Save report on this device'} loading={busy} onPress={submit} />
      {!token && <AppButton title="Sign in to submit" variant="ghost" onPress={() => router.push('/screens/Account')} />}
    </Card>
    <Text style={styles.title}>Your reports</Text>
    {recent.length === 0 && <Text style={styles.description}>No reports saved yet.</Text>}
    {recent.map(report => <Card key={report.id} style={styles.card}>
      <Text style={styles.label}>{report.category.replace('-', ' ')} · {report.location}</Text>
      <Text style={styles.description}>{new Date(report.timestamp).toLocaleString()} · {report.status === 'pending' ? 'Submitted · unverified' : 'Saved locally · not sent'}</Text>
      <Text style={styles.body}>{report.description}</Text>
      {report.status !== 'pending' && <AppButton title="Submit saved report" variant="ghost" disabled={busy} onPress={() => retry(report)} />}
    </Card>)}
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 14 }, options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 24, fontWeight: '700', color: Theme.colors.text }, label: { fontWeight: '600', color: Theme.colors.text, fontSize: 16 },
  description: { color: Theme.colors.subtleText, lineHeight: 22 }, body: { color: Theme.colors.text, lineHeight: 22 },
  input: { borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, padding: 14, color: Theme.colors.text },
});
