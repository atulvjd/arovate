import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, ScrollView, StyleSheet, Text, View, Vibration } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useAudioPlayer, useAudioRecorder, useAudioRecorderState, useAudioPlayerStatus, AudioModule, RecordingPresets, setAudioModeAsync } from 'expo-audio';
import * as Sharing from 'expo-sharing';
import * as Clipboard from 'expo-clipboard';
import { File } from 'expo-file-system';
import AppButton from '../../components/ui/AppButton';
import EmergencyDialAction from '../../components/ui/EmergencyDialAction';
import { localEmergencyNumber } from '../../src/lib/emergency-dialing';
import Card from '../../components/ui/Card';
import PanicSlider from '../../components/ui/PanicSlider';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';
import { useAuthStore } from '../../src/store/use-auth-store';
import { ApiError, apiRequest, errorMessage } from '../../src/lib/api';
import { callNumber, composeSMS, safetyMessage, shareSafetyUpdate, openDirections, captureLocationSnapshot, locationMapLink } from '../../src/lib/safety-actions';

type Props = { footerInset?: number };
export default function EmergencyScreen({ footerInset = 0 }: Props) {
  const router = useRouter();
  const { sosActive, sosId, sosOwnerId, pendingSOS, sosStartTime, sosSettings, emergencyDestination, openDialerOnSOS, triggerSOS, deactivateSOS, trustedContacts, userProfile, recordings, addRecording, removeRecording } = useAppStore();
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, directory: 'document' }, status => {
    if (status.isFinished && status.url && !status.hasError) addRecording(status.url);
  });
  const recorderState = useAudioRecorderState(recorder);
  const siren = useAudioPlayer(require('../../assets/audio/siren.wav'));
  const sirenStatus = useAudioPlayerStatus(siren);
  const [busy, setBusy] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [location, setLocation] = useState<Awaited<ReturnType<typeof captureLocationSnapshot>> | null>(null);
  const [locating, setLocating] = useState(false);
  const [locationStatus, setLocationStatus] = useState('');
  const [showProfile, setShowProfile] = useState(false);
  const shareInProgress = useRef(false);
  const accountId = useAuthStore(state => state.user?.id);
  const cloudPending = pendingSOS.some(event => event.id === sosId && event.ownerId === accountId);
  const emergencyNumber = localEmergencyNumber(emergencyDestination?.number ?? '');
  const opensDialer = Boolean(emergencyNumber && openDialerOnSOS);
  const sosMessage = 'EMERGENCY: I need help. Please contact me and call local emergency services if I cannot respond.';
  const [fakeCallAt, setFakeCallAt] = useState<number | null>(null);
  const [fakeCallVisible, setFakeCallVisible] = useState(false);
  const [answered, setAnswered] = useState(false);
  const [now, setNow] = useState(Date.now);
  const audioBusy = useRef(false);
  const contacts = [...trustedContacts, ...userProfile.familyContacts.filter(contact => contact.phone.trim()).map((contact, index) => ({ id: `family-${index}`, name: contact.name || 'Family contact', phone: contact.phone }))];
  const uniqueContacts = contacts.filter((contact, index) => contacts.findIndex(other => other.phone.replace(/\D/g, '') === contact.phone.replace(/\D/g, '')) === index);
  const emergencyDetails = [
    ['Name', userProfile.name],
    ['Blood type', userProfile.medicalInfo.bloodType],
    ['Allergies', userProfile.medicalInfo.allergies],
    ['Medical conditions', userProfile.medicalInfo.medicalConditions],
    ['Medications', userProfile.medicalInfo.medications],
  ].filter(([, value]) => value?.trim());

  const stopRecording = useCallback(async () => {
    if (!recorder.getStatus().isRecording) return;
    await recorder.stop();
    if (recorder.uri) addRecording(recorder.uri);
    await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
  }, [recorder, addRecording]);

  useFocusEffect(useCallback(() => () => {
    siren.pause(); Vibration.cancel();
    setShowProfile(false);
    void stopRecording().catch(() => {});
  }, [siren, stopRecording]));
  useEffect(() => {
    const listener = AppState.addEventListener('change', state => {
      if (state !== 'active') { siren.pause(); Vibration.cancel(); setShowProfile(false); void stopRecording().catch(() => {}); }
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
  const prepareMessage = async (work: () => Promise<unknown>) => {
    if (shareInProgress.current) return;
    shareInProgress.current = true;
    setSharing(true);
    try { await work(); }
    catch (error) { Alert.alert('Could not open sharing', errorMessage(error)); }
    finally {
      shareInProgress.current = false;
      setSharing(false);
    }
  };
  const captureLocation = async () => {
    setLocating(true);
    setLocationStatus('');
    try {
      setLocation(await captureLocationSnapshot());
    } catch (error) {
      setLocationStatus(errorMessage(error));
    } finally {
      setLocating(false);
    }
  };

  const copyLocation = async () => {
    if (!location) return;
    const coordinates = `${location.latitude.toFixed(5)}, ${location.longitude.toFixed(5)}`;
    const text = `Location captured ${new Date(location.timestamp).toLocaleString()}
${coordinates}
${locationMapLink(location)}`;
    try {
      const copied = await Clipboard.setStringAsync(text, { android: { isSensitive: true } });
      if (!copied) throw new Error('Copy is unavailable. Select the coordinates to copy them manually.');
      setLocationStatus('Location copied. Paste it into a message or another app.');
    } catch (error) {
      setLocationStatus(errorMessage(error));
    }
  };

  const startSOS = () => {
    if (useAppStore.getState().sosActive) return;
    triggerSOS(accountId);
    if (opensDialer && emergencyNumber) {
      void callNumber(emergencyNumber).catch(error => Alert.alert('Dialer unavailable', errorMessage(error)));
    }
  };
  const confirmStart = () => {
    const message = opensDialer
      ? `This starts local SOS and opens your dialer for ${emergencyNumber}. You choose whether to place the call.`
      : 'This starts local SOS on this device. Call or share a message to reach someone.';
    Alert.alert('Start local SOS?', message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Start SOS', onPress: startSOS },
    ]);
  };
  const finishSOS = () => Alert.alert('End local SOS?', 'This ends the emergency state in the app. To update a contact, send them a message separately.', [
    { text: 'Keep active', style: 'cancel' }, { text: 'I’m safe', onPress: () => {
      const token = useAuthStore.getState().token;
      deactivateSOS(); siren.pause(); Vibration.cancel();
      if (token && sosId && !sosOwnerId) void apiRequest(`/api/sos/deactivate/${encodeURIComponent(sosId)}`, { method: 'POST', token }).catch(error => {
        // A pending cloud write resolves itself if the local SOS has already ended.
        if (error instanceof ApiError && error.status === 404) return;
        Alert.alert('Cloud update unavailable', 'Local SOS ended. The account record may still show as active.');
      });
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
    <Text accessibilityRole="header" style={styles.pageTitle}>Emergency help</Text>
    <Card style={styles.hero}>
      <EmergencyDialAction />
      <AppButton
        title="Share SOS with location"
        variant="ghost"
        loading={sharing}
        onPress={() => prepareMessage(() => shareSafetyUpdate(sosMessage))}
      />
      <Text style={styles.description}>Choose a recipient and send the message from your share sheet.</Text>
    </Card>
    <Card style={styles.card}>
      <View style={styles.row}>
        <Ionicons name={sosActive ? 'alert-circle' : 'shield-outline'} size={24} color={Theme.colors.emergencyDark} />
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.subtitle}>
          {sosActive ? 'Local SOS is active' : 'Local SOS'}
        </Text>
      </View>
      <Text style={styles.description}>Call or send a message to reach someone. AroVate does not dispatch responders.</Text>
      {sosActive && sosStartTime && <Text style={styles.description}>Started {new Date(sosStartTime).toLocaleString()}</Text>}
      {sosActive && sosOwnerId && sosOwnerId === accountId && (
        <Text accessibilityLiveRegion="polite" style={styles.description}>
          {cloudPending ? 'Account sync pending. It will retry while the app is open.' : 'Activity saved to your account.'}
        </Text>
      )}
      {sosActive ? (
        <>
          <AppButton title="Share an “I’m safe” update" variant="ghost" disabled={sharing} onPress={() => prepareMessage(() => shareSafetyUpdate('I am safe. Here is my current location.'))} />
          <AppButton title="End local SOS" variant="ghost" onPress={finishSOS} />
        </>
      ) : (
        <PanicSlider
          label={opensDialer ? 'Start local SOS and open dialer' : 'Start local SOS'}
          onActivate={startSOS}
          onRequestConfirmation={confirmStart}
        />
      )}
    </Card>
    <Text style={styles.subtitle}>Trusted contacts</Text>
    {uniqueContacts.length === 0 && <Text style={styles.description}>Add a trusted contact to call or prepare a message.</Text>}
    {uniqueContacts.map(contact => <Card key={contact.id} style={styles.card}>
      <Text style={styles.label}>{contact.name} · {contact.phone}</Text><View style={styles.row}>
        <AppButton title={`Call ${contact.name}`} variant="ghost" onPress={() => perform(() => callNumber(contact.phone))} />
        <AppButton title={`Message ${contact.name}`} variant="ghost" disabled={sharing} onPress={() => prepareMessage(async () => composeSMS(contact.phone, await safetyMessage(sosMessage)))} />
      </View>
    </Card>)}
    <AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} />
    <Card style={styles.card}>
      <Text accessibilityRole="header" style={styles.subtitle}>Location snapshot</Text>
      {location && (
        <>
          <Text selectable style={styles.label}>{location.latitude.toFixed(5)}, {location.longitude.toFixed(5)}</Text>
          <Text style={styles.description}>
            Captured {new Date(location.timestamp).toLocaleString()}
            {typeof location.accuracy === 'number' ? ` · GPS accuracy ±${Math.round(location.accuracy)} m` : ''}
          </Text>
          <AppButton title="Copy location and map link" variant="ghost" onPress={copyLocation} />
        </>
      )}
      {!!locationStatus && <Text accessibilityLiveRegion="polite" style={styles.description}>{locationStatus}</Text>}
      <AppButton title={location ? 'Refresh location' : 'Get my location'} variant="ghost" loading={locating} onPress={captureLocation} />
    </Card>
    <Card style={styles.card}>
      <Text accessibilityRole="header" style={styles.subtitle}>Emergency card</Text>
      <Text style={styles.description}>Show selected profile details to someone helping you.</Text>
      {showProfile && (
        <View style={styles.card}>
          {emergencyDetails.length === 0 && <Text style={styles.description}>No emergency details are saved yet.</Text>}
          {emergencyDetails.map(([label, value]) => (
            <View key={label}>
              <Text style={styles.label}>{label}</Text>
              <Text style={styles.description}>{value}</Text>
            </View>
          ))}
          <AppButton title="Edit profile details" variant="ghost" onPress={() => router.push('/screens/UserProfile')} />
        </View>
      )}
      <AppButton title={showProfile ? 'Hide details' : 'Show details'} variant="ghost" onPress={() => setShowProfile(previous => !previous)} />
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
  content: { padding: 20, gap: 16 },
  pageTitle: { fontSize: 34, fontWeight: '800', letterSpacing: -1.2, color: Theme.colors.text },
  hero: { gap: 12, borderColor: '#F0D6CC', backgroundColor: '#FFF9F5' },
  card: { gap: 13 },
  subtitle: { fontSize: 20, fontWeight: '700', color: Theme.colors.text, flexShrink: 1 },
  label: { fontSize: 16, fontWeight: '600', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 23 }, row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  call: { flex: 1, backgroundColor: '#0F172A', justifyContent: 'center', alignItems: 'center', gap: 32, padding: 24 }, callName: { color: '#FFF', fontSize: 38 }, callText: { color: '#CBD5E1', fontSize: 20 },
});
