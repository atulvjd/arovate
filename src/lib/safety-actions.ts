import * as Location from 'expo-location';
import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';

export async function currentLocation() {
  const permission = await Location.requestForegroundPermissionsAsync();
  if (!permission.granted) throw new Error('Location access is off. Enable it in device settings to include your position.');
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error('Could not get your location. Try again outdoors.')), 10000); }),
    ]);
  } finally { clearTimeout(timeout); }
}

export async function captureLocationSnapshot() {
  const location = await currentLocation();
  const { latitude, longitude, accuracy } = location.coords;
  return { latitude, longitude, accuracy, timestamp: location.timestamp };
}

export function locationMapLink({ latitude, longitude }: { latitude: number; longitude: number }) {
  return `https://maps.google.com/?q=${latitude},${longitude}`;
}

export async function safetyMessage(prefix: string) {
  try {
    const snapshot = await captureLocationSnapshot();
    return `${prefix}\nMy location at ${new Date(snapshot.timestamp).toLocaleString()}: ${locationMapLink(snapshot)}`;
  } catch {
    return `${prefix}\nGPS location is unavailable. Please ask me for my current address.\n${new Date().toLocaleString()}`;
  }
}

export async function shareSafetyUpdate(prefix: string) {
  const message = await safetyMessage(prefix);
  return Share.share({ message });
}

export async function composeSMS(phone: string, message: string) {
  const recipient = phone.replace(/[^\d+]/g, '');
  if (!recipient) throw new Error('Add a contact with a phone number first.');
  await Linking.openURL(`sms:${recipient}${Platform.OS === 'ios' ? '&' : '?'}body=${encodeURIComponent(message)}`);
}

export async function callNumber(number: string) {
  const normalized = number.replace(/[^\d+]/g, '');
  if (!normalized) throw new Error('No phone number is available.');
  try { await Linking.openURL(`tel:${normalized}`); }
  catch { throw new Error(`The dialer is unavailable. Please call ${normalized} from a phone.`); }
}

export function openDirections(destination: string) {
  return Linking.openURL(Platform.OS === 'ios'
    ? `https://maps.apple.com/?daddr=${encodeURIComponent(destination)}`
    : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`);
}
