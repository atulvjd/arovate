import React, { useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { useAuthStore } from '../../src/store/use-auth-store';
import { useAppStore } from '../../src/store/use-app-store';
import { API_URL, ApiError, apiRequest, errorMessage } from '../../src/lib/api';
import { CloudBackup, parseBackup, snapshot } from '../../src/lib/backup';

type SOSEvent = { id: string; timestamp: string; status: 'active' | 'resolved'; resolved_at?: string | null };
type SOSHistory = { events: SOSEvent[]; next_offset: number | null };
type Services = { email: boolean; arrival_sms: boolean };

export default function AccountScreen() {
  const { token, user, authenticate, signOut, clearSession } = useAuthStore();
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [recovery, setRecovery] = useState(false);
  const [verified, setVerified] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const actionInProgress = useRef(false);
  const [cloud, setCloud] = useState<CloudBackup | null>(null);
  const [message, setMessage] = useState('');
  const [events, setEvents] = useState<SOSEvent[]>([]);
  const [nextOffset, setNextOffset] = useState<number | null>(null);
  const [services, setServices] = useState<Services | null>(null);
  const [serviceError, setServiceError] = useState(false);
  const [serviceAttempt, setServiceAttempt] = useState(0);
  const [checkingServices, setCheckingServices] = useState(!!API_URL);
  useEffect(() => {
    if (!API_URL) return;
    let active = true;
    void apiRequest<Services>('/api/capabilities').then(result => {
      if (active) setServices(result);
    }).catch(() => {
      if (active) { setServices(null); setServiceError(true); }
    }).finally(() => { if (active) setCheckingServices(false); });
    return () => { active = false; };
  }, [serviceAttempt]);
  const emailUnavailable = services?.email === false;
  const run = async (work: () => Promise<void>) => {
    if (actionInProgress.current) return;
    if (token && useAuthStore.getState().token !== token) return;
    actionInProgress.current = true;
    setBusy(true);
    try { await work(); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401 && token && useAuthStore.getState().token === token) { clearSession(); setCloud(null); setEvents([]); setNextOffset(null); }
      Alert.alert('Cloud action failed', errorMessage(error));
    } finally { actionInProgress.current = false; setBusy(false); }
  };
  const login = () => run(async () => {
    await authenticate(email, password, register);
    setCode(''); setRecovery(false); setVerified(null); setPassword(''); setEvents([]); setNextOffset(null); setCloud(null); setMessage('Signed in. Local data stays on this device until you choose to upload it.');
  });
  const load = () => run(async () => {
    const [result, history] = await Promise.all([
      apiRequest<CloudBackup>('/api/backup', { token }),
      apiRequest<SOSHistory>('/api/sos', { token }),
    ]);
    if (useAuthStore.getState().token !== token) return;
    setEvents(history.events);
    setNextOffset(history.next_offset);
    setCloud(result); setMessage(result.data ? 'Cloud backup is available. Choose upload or restore below.' : 'No cloud backup yet.');
  });
  const loadMore = () => run(async () => {
    if (nextOffset === null) return;
    const history = await apiRequest<SOSHistory>(`/api/sos?offset=${nextOffset}`, { token });
    if (useAuthStore.getState().token !== token) return;
    setEvents(current => [...new Map([...current, ...history.events].map(event => [event.id, event])).values()]);
    setNextOffset(history.next_offset);
  });
  const upload = () => {
    if (!cloud) return;
    Alert.alert('Upload this device’s data?', 'Your profile, medical details, contacts, trips, reports, and preferences will replace the backup for this account. Upload only to a server you trust.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Upload', onPress: () => run(async () => {
        const data = snapshot();
        const result = await apiRequest<{ revision: number; updated_at: string }>('/api/backup', { method: 'PUT', token, body: { revision: cloud.revision, data } });
        if (useAuthStore.getState().token !== token) return;
        setCloud({ ...result, data }); setMessage('Backup uploaded successfully.');
      }) },
    ]);
  };
  const restore = () => {
    if (!cloud?.data) return;
    let data: ReturnType<typeof parseBackup>;
    try { data = parseBackup(cloud.data); } catch (error) { Alert.alert('Cannot restore', errorMessage(error)); return; }
    Alert.alert('Replace local data?', 'This replaces your profile, trips, contacts, reports, and preferences with the cloud backup. Your current check-in and SOS state are kept.', [
      { text: 'Cancel', style: 'cancel' }, { text: 'Restore', style: 'destructive', onPress: () => { if (useAuthStore.getState().token !== token) return; useAppStore.setState(data); setMessage('Cloud backup restored to this device.'); } },
    ]);
  };
  const deleteAccount = () => Alert.alert('Delete cloud account?', 'This permanently deletes your account, cloud backup, reports, and SOS history. Data saved on this device is kept.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete account', style: 'destructive', onPress: () => run(async () => {
      await apiRequest('/api/account', { method: 'DELETE', token });
      useAppStore.setState(state => ({
        pendingSOS: state.pendingSOS.filter(event => event.ownerId !== user?.id),
        sosOwnerId: state.sosOwnerId === user?.id ? null : state.sosOwnerId,
      }));
      clearSession(); setCloud(null); setEvents([]); setNextOffset(null); setMessage('Cloud account deleted.');
    }) },
  ]);

  return <Screen><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Account & backup</Text>
    <Text style={styles.description}>The app works without an account. Sign in to submit reports and manually back up your data. Signing into another account does not upload or replace this device’s data.</Text>
    {!API_URL && <Card><Text style={styles.description}>Account services are unavailable in this build. You can keep using the app and saving your information on this device.</Text></Card>}
    {!!API_URL && <Card style={styles.card}>
      <Text style={styles.subtitle}>Account services</Text>
      <Text style={styles.description}>{checkingServices ? 'Checking connection…' : serviceError ? 'Could not reach account services. Your saved device data remains available.' : services ? 'Connected. Accounts, backups, private reports and SOS records are available.' : 'Service status has not been checked.'}</Text>
      {services && !checkingServices && <Text style={styles.description}>{services.email ? 'Email is configured; delivery depends on the provider.' : 'Email verification and password recovery will be available when email is configured.'}{'\n'}{services.arrival_sms ? 'Arrival SMS is configured; delivery depends on the provider.' : 'Automatic arrival SMS is awaiting provider configuration. Saved device check-in reminders remain available.'}</Text>}
      <AppButton title="Refresh service status" variant="ghost" disabled={checkingServices} onPress={() => { setCheckingServices(true); setServiceError(false); setServiceAttempt(value => value + 1); }} />
    </Card>}
    {user ? <>
      <Card style={styles.card}>
        <Text style={styles.subtitle}>Email verification</Text>
        <Text style={styles.description}>{verified === null ? 'Check your verification status.' : verified ? 'Your email is verified.' : 'Your email has not been verified.'}</Text>
        <AppButton title="Check email status" disabled={busy} variant="ghost" onPress={() => run(async () => {
          const result = await apiRequest<{ verified: boolean }>('/api/auth/email-status', { token });
          setVerified(result.verified);
        })} />
        <AppButton title="Email verification code" disabled={busy || emailUnavailable} variant="ghost" onPress={() => run(async () => {
          const result = await apiRequest<{ message: string }>('/api/auth/request-verification', { method: 'POST', token });
          setMessage(result.message);
        })} />
        <TextInput accessibilityLabel="Email verification code" placeholder="Code from your email" style={styles.input} autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} />
        <AppButton title="Verify email" disabled={busy || code.trim().length < 32} onPress={() => run(async () => {
          await apiRequest('/api/auth/verify-email', { method: 'POST', token, body: { code: code.trim() } });
          setVerified(true); setCode(''); setMessage('Email verified.');
        })} />
      </Card>
      <Card style={styles.card}><Text style={styles.subtitle}>{user.email}</Text>
        <AppButton title="Load cloud status" loading={busy} onPress={load} />
        {cloud && <Text style={styles.description}>{cloud.updated_at ? `Last backup: ${new Date(cloud.updated_at).toLocaleString()}` : 'No backup saved.'}</Text>}
        <AppButton title="Upload device data" disabled={busy || !cloud} onPress={upload} />
        <AppButton title="Restore cloud backup" variant="ghost" disabled={busy || !cloud?.data} onPress={restore} />
      </Card>
      {events.map(event => <Card key={event.id} style={styles.card}>
        <Text style={styles.subtitle}>{event.status === 'active' ? 'Unresolved SOS record' : 'Resolved SOS record'}</Text>
        <Text style={styles.description}>Started {new Date(event.timestamp).toLocaleString()}</Text>
        {event.resolved_at && <Text style={styles.description}>Resolution saved {new Date(event.resolved_at).toLocaleString()}</Text>}
        {event.status === 'active' && <AppButton title="Mark record resolved" variant="ghost" disabled={busy} onPress={() => run(async () => {
          const resolved = await apiRequest<Pick<SOSEvent, 'status' | 'resolved_at'>>(
            `/api/sos/deactivate/${encodeURIComponent(event.id)}`, { method: 'POST', token },
          );
          const state = useAppStore.getState();
          if (state.sosId === event.id && (!state.sosOwnerId || state.sosOwnerId === user.id)) state.deactivateSOS();
          setEvents(current => current.map(item => item.id === event.id ? { ...item, ...resolved } : item));
        })} />}
      </Card>)}
      {nextOffset !== null && <AppButton title="Load older SOS records" variant="ghost" disabled={busy} onPress={loadMore} />}
      <AppButton title="Sign out" variant="ghost" disabled={busy} onPress={() => run(async () => { await signOut(); setCloud(null); setEvents([]); setNextOffset(null); setMessage('Signed out.'); })} />
      <AppButton title="Delete cloud account" variant="ghost" disabled={busy} onPress={deleteAccount} />
    </> : <Card style={styles.card}>
      <Text style={styles.subtitle}>{recovery ? 'Reset password' : register ? 'Create account' : 'Sign in'}</Text>
      <TextInput style={styles.input} placeholder="Email" placeholderTextColor={Theme.colors.subtleText} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoComplete="email" value={email} onChangeText={setEmail} />
      <TextInput style={styles.input} placeholder="Password (10 or more characters)" placeholderTextColor={Theme.colors.subtleText} secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={register ? 'newPassword' : 'password'} value={password} onChangeText={setPassword} />
      {recovery ? <>
        <AppButton title="Email reset code" disabled={busy || emailUnavailable || !API_URL || !email.trim()} variant="ghost" onPress={() => run(async () => {
          const result = await apiRequest<{ message: string }>('/api/auth/request-reset', { method: 'POST', body: { email: email.trim() } });
          setMessage(result.message);
        })} />
        <TextInput accessibilityLabel="Password reset code" placeholder="Reset code from your email" style={styles.input} autoCapitalize="none" autoCorrect={false} value={code} onChangeText={setCode} />
        <AppButton title="Save new password" disabled={busy || !API_URL || code.trim().length < 32 || password.length < 10} onPress={() => run(async () => {
          const result = await apiRequest<{ message: string }>('/api/auth/reset-password', { method: 'POST', body: { code: code.trim(), password } });
          setRecovery(false); setPassword(''); setCode(''); setMessage(result.message);
        })} />
        <AppButton title="Back to sign in" disabled={busy} variant="ghost" onPress={() => { setRecovery(false); setCode(''); setPassword(''); }} />
      </> : <>
        <AppButton title={register ? 'Create account' : 'Sign in'} loading={busy} disabled={!API_URL || !email.trim() || password.length < 10} onPress={login} />
        <AppButton title={register ? 'Already have an account? Sign in' : 'Create an account'} variant="ghost" disabled={busy} onPress={() => { setRegister(!register); setMessage(''); }} />
        <AppButton title="Forgot password?" variant="ghost" disabled={busy || emailUnavailable} onPress={() => { setRecovery(true); setCode(''); setPassword(''); setMessage(''); }} />
      </>}
    </Card>}
    {!!message && <Text accessibilityLiveRegion="polite" style={styles.description}>{message}</Text>}
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 }, title: { fontSize: 26, color: Theme.colors.text, fontWeight: '700' },
  subtitle: { fontSize: 18, color: Theme.colors.text, fontWeight: '600' }, description: { color: Theme.colors.subtleText, lineHeight: 23 },
  input: { borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, padding: 14, color: Theme.colors.text },
});
