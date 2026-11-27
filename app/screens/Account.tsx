import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { useAuthStore } from '../../src/store/use-auth-store';
import { useAppStore } from '../../src/store/use-app-store';
import { API_URL, ApiError, apiRequest, errorMessage } from '../../src/lib/api';
import { CloudBackup, parseBackup, snapshot } from '../../src/lib/backup';

export default function AccountScreen() {
  const { token, user, authenticate, signOut, clearSession } = useAuthStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [cloud, setCloud] = useState<CloudBackup | null>(null);
  const [message, setMessage] = useState('');
  const [events, setEvents] = useState<{ id: string; timestamp: string }[]>([]);
  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await work(); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401 && token) { clearSession(); setCloud(null); setEvents([]); }
      Alert.alert('Cloud action failed', errorMessage(error));
    } finally { setBusy(false); }
  };
  const login = () => run(async () => {
    await authenticate(email, password, register);
    setPassword(''); setEvents([]); setCloud(null); setMessage('Signed in. Local data stays on this device until you choose to upload it.');
  });
  const load = () => run(async () => {
    const [result, history] = await Promise.all([
      apiRequest<CloudBackup>('/api/backup', { token }),
      apiRequest<{ active_alerts: { id: string; timestamp: string }[] }>('/api/sos/active', { token }),
    ]);
    setEvents(history.active_alerts);
    setCloud(result); setMessage(result.data ? 'Cloud backup is available. Choose upload or restore below.' : 'No cloud backup yet.');
  });
  const upload = () => {
    if (!cloud) return;
    Alert.alert('Upload this device’s data?', 'Your profile, medical details, contacts, trips, reports, and preferences will replace the backup for this account. Upload only to a server you trust.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Upload', onPress: () => run(async () => {
        const data = snapshot();
        const result = await apiRequest<{ revision: number; updated_at: string }>('/api/backup', { method: 'PUT', token, body: { revision: cloud.revision, data } });
        setCloud({ ...result, data }); setMessage('Backup uploaded successfully.');
      }) },
    ]);
  };
  const restore = () => {
    if (!cloud?.data) return;
    let data: ReturnType<typeof parseBackup>;
    try { data = parseBackup(cloud.data); } catch (error) { Alert.alert('Cannot restore', errorMessage(error)); return; }
    Alert.alert('Replace local data?', 'This replaces your profile, trips, contacts, reports, and preferences with the cloud backup. Your current check-in and SOS state are kept.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Restore', style: 'destructive', onPress: () => { useAppStore.setState(data); setMessage('Cloud backup restored to this device.'); } },
    ]);
  };
  const deleteAccount = () => Alert.alert('Delete cloud account?', 'This permanently deletes your account, cloud backup, reports, and SOS history. Data saved on this device is kept.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete account', style: 'destructive', onPress: () => run(async () => {
      await apiRequest('/api/account', { method: 'DELETE', token }); clearSession(); setCloud(null); setEvents([]); setMessage('Cloud account deleted.');
    }) },
  ]);

  return <Screen><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Account & backup</Text>
    <Text style={styles.description}>The app works without an account. Sign in to submit reports and manually back up your data. Signing into another account does not upload or replace this device’s data.</Text>
    {!API_URL && <Card><Text style={styles.description}>Account services are unavailable in this build. You can keep using the app and saving your information on this device.</Text></Card>}
    {user ? <>
      <Card style={styles.card}><Text style={styles.subtitle}>{user.email}</Text>
        <AppButton title="Load cloud status" loading={busy} onPress={load} />
        {cloud && <Text style={styles.description}>{cloud.updated_at ? `Last backup: ${new Date(cloud.updated_at).toLocaleString()}` : 'No backup saved.'}</Text>}
        <AppButton title="Upload device data" disabled={busy || !cloud} onPress={upload} />
        <AppButton title="Restore cloud backup" variant="ghost" disabled={busy || !cloud?.data} onPress={restore} />
      </Card>
      {events.map(event => <Card key={event.id} style={styles.card}>
        <Text style={styles.subtitle}>Unresolved cloud SOS record</Text>
        <Text style={styles.description}>{new Date(event.timestamp).toLocaleString()}. This is a saved record, without emergency dispatch.</Text>
        <AppButton title="Mark record resolved" variant="ghost" disabled={busy} onPress={() => run(async () => {
          await apiRequest(`/api/sos/deactivate/${encodeURIComponent(event.id)}`, { method: 'POST', token });
          if (useAppStore.getState().sosId === event.id) useAppStore.getState().deactivateSOS();
          setEvents(current => current.filter(item => item.id !== event.id));
        })} />
      </Card>)}
      <AppButton title="Sign out" variant="ghost" disabled={busy} onPress={() => run(async () => { await signOut(); setCloud(null); setEvents([]); setMessage('Signed out.'); })} />
      <AppButton title="Delete cloud account" variant="ghost" disabled={busy} onPress={deleteAccount} />
    </> : <Card style={styles.card}>
      <Text style={styles.subtitle}>{register ? 'Create account' : 'Sign in'}</Text>
      <TextInput style={styles.input} placeholder="Email" placeholderTextColor={Theme.colors.subtleText} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password (10 or more characters)" placeholderTextColor={Theme.colors.subtleText} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={register ? 'newPassword' : 'password'} value={password} onChangeText={setPassword} />
      <AppButton title={register ? 'Create account' : 'Sign in'} loading={busy} disabled={!API_URL || !email.trim() || password.length < 10} onPress={login} />
      <AppButton title={register ? 'Already have an account? Sign in' : 'Create an account'} variant="ghost" disabled={busy} onPress={() => { setRegister(!register); setMessage(''); }} />
    </Card>}
    {!!message && <Text accessibilityLiveRegion="polite" style={styles.description}>{message}</Text>}
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 }, title: { fontSize: 26, color: Theme.colors.text, fontWeight: '700' },
  subtitle: { fontSize: 18, color: Theme.colors.text, fontWeight: '600' }, description: { color: Theme.colors.subtleText, lineHeight: 23 },
  input: { borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, padding: 14, color: Theme.colors.text },
});
