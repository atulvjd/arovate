import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, ScrollView, StyleSheet, Text, View, Vibration } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAudioPlayer, useAudioRecorder, useAudioRecorderState, useAudioPlayerStatus, AudioModule, RecordingPresets, setAudioModeAsync } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import { File } from 'expo-file-system';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import PanicSlider from '../../components/ui/PanicSlider';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';
import { useAuthStore } from '../../src/store/use-auth-store';
import { apiRequest, errorMessage } from '../../src/lib/api';
import { callNumber, composeSMS, safetyMessage, shareSafetyUpdate, recordEmergencyEvent, openDirections } from '../../src/lib/safety-actions';

type Props = { footerInset?: number };
export default function EmergencyScreen({ footerInset = 0 }: Props) {
  const router = useRouter();
  const { sosActive, sosId, sosSettings, triggerSOS, deactivateSOS, trustedContacts, userProfile, recordings, addRecording, removeRecording } = useAppStore();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: 'document' }, status => {
    if (status.isFinished && status.url && !status.hasError) addRecording(status.url);
  });
  const recorderState = useAudioRecorderState(recorder);
  const siren = useAudioPlayer(require('../../assets/audio/siren.wav'));
  const sirenStatus = useAudioPlayerStatus(siren);
  const [busy, setBusy] = useState(false);
  const [eventStatus, setEventStatus] = useState('');
  const [fakeCallAt, setFakeCallAt] = useState<number | null>(null);
  const [fakeCallVisible, setFakeCallVisible] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [now, setNow] = useState(Date.now);
  const audioBusy = useRef(false);
  const contacts = [...trustedContacts, ...userProfile.familyContacts.filter(contact => contact.phone.trim()).map((contact, index) => ({ id: `family-${index}`, name: contact.name || 'Family contact', phone: contact.phone }))];
  const uniqueContacts = contacts.filter((contact, index) => contacts.findIndex(other => other.phone.replace(/\D/g, '') === contact.phone.replace(/\D/g, '')) === index);

  const stopRecording = useCallback(async () => {
    if (!recorder.getStatus().isRecording) return;
    await recorder.stop();
    if (recorder.uri) addRecording(recorder.uri);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }, [recorder, addRecording]);

  useFocusEffect(useCallback(() => () => {
    siren.pause(); Vibration.cancel();
    void stopRecording().catch(() => {});
  }, [siren, stopRecording]));
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') { siren.pause(); Vibration.cancel(); void stopRecording().catch(() => {}); }
    });
    return () => listener.remove();
  }, [siren, stopRecording]);
  useEffect(() => {
    if (!fakeCallAt) return;
    const timer = setInterval(() => {
      const timestamp = Date.now(); setNow(timestamp);
      if (timestamp >= fakeCallAt) { setFakeCallAt(null); setFakeCallVisible(true); setAnswered(false); Vibration.vibrate([0, 400, 200, 400]); }
    }, 250);
    return () => clearInterval(timer);
  }, [fakeCallAt]);

  const perform = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try { await work(); } catch (error) { Alert.alert('Action unavailable', errorMessage(error)); }
    finally { setBusy(false); }
  };
  const startSOS = () => {
    if (useAppStore.getState().sosActive) return;
    triggerSOS();
    setEventStatus('SOS saved on this device. Contacts have not been notified.');
    void recordEmergencyEvent().then(saved => {
      if (saved) setEventStatus('SOS recorded in your account. Contacts and emergency services have not been notified.');
    }).catch(() => setEventStatus('SOS saved locally. Cloud recording failed. Contacts have not been notified.'));
    if (sosSettings.autoCallEmergency) void callNumber(sosSettings.emergencyNumber).catch(error => Alert.alert('Dialer unavailable', errorMessage(error)));
  };
  const finishSOS = () => Alert.alert('End local SOS?', 'This ends the emergency state in the app. To update a contact, send them a message separately.', [
    { text: 'Keep active', style: 'cancel' }, { text: 'I’m safe', onPress: () => {
      const token = useAuthStore.getState().token;
      deactivateSOS(); setEventStatus(''); siren.pause(); Vibration.cancel();
      if (token && sosId) void apiRequest(`/api/sos/deactivate/${encodeURIComponent(sosId)}`, { method: 'POST', token }).catch(() => Alert.alert('Cloud update unavailable', 'Local SOS ended. The cloud event could not be marked resolved. Retry from your account when connected.'));
    } },
  ]);
  const toggleSiren = () => perform(async () => {
    if (sirenStatus.playing) { siren.pause(); return; }
    if (recorder.getStatus().isRecording) throw new Error('Stop recording before playing the alarm.');
    await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: false });
    siren.loop = true; siren.volume = 1; await siren.seekTo(0); siren.play();
  });
  const toggleRecording = async () => {
    if (audioBusy.current) return;
    audioBusy.current = true;
    await perform(async () => {
      if (recorder.getStatus().isRecording) { await stopRecording(); return; }
      siren.pause();
      const permission = await AudioModule.requestRecordingPermissionsAsync();
      if (!permission.granted) throw new Error('Microphone access is off. Enable it in iPhone settings to record.');
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync(); recorder.record();
    });
    audioBusy.current = false;
  };
  const shareRecording = (uri: string) => perform(async () => {
    if (!await Sharing.isAvailableAsync()) throw new Error('File sharing is unavailable on this device.');
    await Sharing.shareAsync(uri, { mimeType: 'audio/mp4', UTI: 'public.mpeg-4-audio' });
  });
  const deleteRecording = (id: string, uri: string) => Alert.alert('Delete recording?', 'This permanently deletes the audio file from this device.', [
    { text: 'Cancel', style: 'cancel' }, { text: 'Delete', style: 'destructive', onPress: () => perform(async () => { const file = new File(uri); if (file.exists) file.delete(); removeRecording(id); }) },
  ]);
  const endFakeCall = () => { setFakeCallVisible(false); Vibration.cancel(); };

  return <Screen footerInset={footerInset}><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.pageHeading}><Text style={styles.eyebrow}>HERE WHEN YOU NEED IT</Text><Text style={styles.pageTitle}>Help, within reach.</Text></View>
    <Card style={styles.hero}>
      <View style={styles.emergencyBadge}><Ionicons name="shield-outline" size={20} color={Theme.colors.emergency} /><Text style={styles.badgeText}>EMERGENCY TOOLS</Text></View>
      <Text style={styles.title}>{sosActive ? 'Local SOS is active' : 'Emergency help'}</Text>
      <Text style={styles.description}>Call emergency services directly. AroVate does not dispatch responders or automatically send messages.</Text>
      <AppButton style={{ backgroundColor: Theme.colors.emergency }} title={`Call ${sosSettings.emergencyNumber || '112'}`} onPress={() => perform(() => callNumber(sosSettings.emergencyNumber || '112'))} />
      {sosActive ? <AppButton title="I’m safe — end SOS" variant="ghost" onPress={finishSOS} /> : <PanicSlider label={sosSettings.autoCallEmergency ? 'Hold to start SOS and open dialer' : 'Hold to start local SOS'} onActivate={startSOS} />}
      {!!eventStatus && <Text accessibilityLiveRegion="polite" style={styles.description}>{eventStatus}</Text>}
      <AppButton title="Share an SOS message" variant="ghost" disabled={busy} onPress={() => perform(() => shareSafetyUpdate('EMERGENCY: I need help. Please contact me and call local emergency services if I cannot respond.'))} />
    </Card>
    <Text style={styles.subtitle}>Safety tools</Text>
    <Card style={styles.card}>
      <AppButton title={sirenStatus.playing ? 'Stop alarm' : 'Play audible alarm'} disabled={busy} onPress={toggleSiren} />
      <Text style={styles.description}>Uses your device volume. The alarm stops when you leave this screen or the app goes to the background.</Text>
      <AppButton title={recorderState.isRecording ? `Stop & save audio · ${Math.floor(recorderState.durationMillis / 1000)}s` : 'Record audio evidence'} disabled={busy} onPress={toggleRecording} />
      <Text style={styles.description}>Audio stays on this device. Recording stops and saves when you leave this screen or open another app.</Text>
      <AppButton title={fakeCallAt ? `Cancel fake call · ${Math.max(0, Math.ceil((fakeCallAt - now) / 1000))}s` : `Fake call from ${sosSettings.fakeCallerName || 'Mom'}`} variant="ghost" onPress={() => { setNow(Date.now()); setFakeCallAt(fakeCallAt ? null : Date.now() + Math.max(1, sosSettings.fakeCallDelay) * 1000); }} />
      <Text style={styles.description}>An in-app pretend call. Keep this screen open until it appears.</Text>
    </Card>
    <Text style={styles.subtitle}>Your contacts</Text>
    {uniqueContacts.length === 0 && <Text style={styles.description}>Add a trusted contact to call or prepare a message.</Text>}
    {uniqueContacts.map(contact => <Card key={contact.id} style={styles.card}>
      <Text style={styles.label}>{contact.name} · {contact.phone}</Text><View style={styles.row}>
        <AppButton title="Call" variant="ghost" onPress={() => perform(() => callNumber(contact.phone))} />
        <AppButton title="Message location" variant="ghost" disabled={busy} onPress={() => perform(async () => composeSMS(contact.phone, await safetyMessage('Please check in with me. I may need help.')))} />
      </View>
    </Card>)}
    <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
    <AppButton title="Find a hospital in Maps" variant="ghost" onPress={() => perform(() => openDirections('hospital'))} />
    <AppButton title="Find a police station in Maps" variant="ghost" onPress={() => perform(() => openDirections('police station'))} />
    <Text style={styles.subtitle}>Saved audio</Text>
    {recordings.length === 0 && <Text style={styles.description}>No recordings yet.</Text>}
    {recordings.map(recording => <Card key={recording.id} style={styles.card}>
      <Text style={styles.label}>{new Date(recording.createdAt).toLocaleString()}</Text>
      <View style={styles.row}><AppButton title="Share audio" disabled={busy} onPress={() => shareRecording(recording.uri)} /><AppButton title="Delete" variant="ghost" disabled={busy} onPress={() => deleteRecording(recording.id, recording.uri)} /></View>
    </Card>)}
  </ScrollView>
    <Modal visible={fakeCallVisible} animationType="slide" onRequestClose={endFakeCall}>
      <View style={styles.call}><Text style={styles.callName}>{sosSettings.fakeCallerName || 'Mom'}</Text><Text style={styles.callText}>{answered ? 'Pretend call connected' : 'Incoming pretend call…'}</Text>
        {!answered && <AppButton title="Answer" onPress={() => { setAnswered(true); Vibration.cancel(); }} />}<AppButton title="End call" variant="secondary" onPress={endFakeCall} />
      </View>
    </Modal>
  </Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 22, gap: 22 }, pageHeading: { gap: 8 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.8, color: Theme.colors.subtleText }, pageTitle: { fontSize: 33, fontWeight: '700', letterSpacing: -1.2, color: Theme.colors.text }, emergencyBadge: { flexDirection: 'row', alignItems: 'center', gap: 8 }, badgeText: { fontSize: 10, fontWeight: '700', letterSpacing: 1.5, color: Theme.colors.emergency }, hero: { gap: 18, borderWidth: 1, borderColor: '#F0D6CC', backgroundColor: '#FFF9F5' }, card: { gap: 16 },
  title: { fontSize: 28, fontWeight: '700', color: Theme.colors.emergency }, subtitle: { fontSize: 22, fontWeight: '700', color: Theme.colors.text },
  label: { fontSize: 16, fontWeight: '600', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 23 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  call: { flex: 1, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', gap: 32, padding: 24 }, callName: { color: '#FFF', fontSize: 38 }, callText: { color: '#CBD5E1', fontSize: 20 },
});
