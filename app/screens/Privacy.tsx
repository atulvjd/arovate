import { Alert, Linking, StyleSheet, Text } from 'react-native';
import AppButton from '../../components/ui/AppButton';
import { PRIVACY_URL, SUPPORT_URL } from '../../src/lib/support';
import { errorMessage } from '../../src/lib/api';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';

export default function PrivacyScreen() {
  return (
    <Screen scrollable contentStyle={styles.content}>
      {SUPPORT_URL && <AppButton title="Contact support" variant="ghost" onPress={() => {
        if (!SUPPORT_URL) return;
        void Linking.openURL(SUPPORT_URL).catch(error => Alert.alert('Could not open support', errorMessage(error)));
      }} />}
      {PRIVACY_URL && <AppButton title="Public privacy policy" variant="ghost" onPress={() => {
        if (!PRIVACY_URL) return;
        void Linking.openURL(PRIVACY_URL).catch(error => Alert.alert('Could not open policy', errorMessage(error)));
      }} />}
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Your device</Text>
        <Text style={styles.copy}>Profile details, contacts, trips, reports, and recordings are saved in this app’s local storage. Profile data and audio are not application-encrypted. The account session token uses Keychain on iPhone.</Text>
        <Text style={styles.copy}>Use Settings to delete device data. Deleting device data keeps your cloud account and any scheduled server arrival alerts. Cancel those alerts online first.</Text>
      </Card>
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Your account</Text>
        <Text style={styles.copy}>Signing in allows SOS activity to sync to your account. Cloud backup uploads your profile, medical details, contacts, reports, trips, and preferences after confirmation. Audio files stay on the device unless shared separately.</Text>
        <Text style={styles.copy}>Deleting your account removes its server records and arrival alerts. Copies already sent to a contact or external provider are controlled by that recipient or provider.</Text>
      </Card>
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Location and messages</Text>
        <Text style={styles.copy}>Location is requested when you use a location feature. Messages include a location snapshot and its time. Itinerary checks use your manual arrival confirmation. If enabled for a journey, background geofencing uses your destination coordinates to notify you nearby. Your phone may delay these prompts.</Text>
        <Text style={styles.copy}>Missed-arrival texts share your name, expected stop, and saved cab details with the consenting contact through the configured SMS provider. Email codes are sent through the configured mail service. Loading weather shares approximate coordinates with Open-Meteo.</Text>
      </Card>
      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Help with alerts</Text>
        <Text style={styles.copy}>The arrival screen shows the latest server status. If delivery fails or is unconfirmed, call your contact directly. Confirm arrival, extend, or cancel while connected before an alert is processed.</Text>
        <Text style={styles.copy}>For immediate help, use the emergency number for your current location. AroVate does not dispatch responders.</Text>
      </Card>
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  card: { gap: 12 },
  heading: { color: Theme.colors.text, fontSize: 19, fontWeight: '700' },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 22 },
});
