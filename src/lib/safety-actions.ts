import * as Location from 'expo-location';
import * as Linking from 'expo-linking';
import { Platform, Share } from 'react-native';
import { apiRequest } from './api';
import { useAppStore } from '../store/use-app-store';
import { useAuthStore } from '../store/use-auth-store';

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

export async function safetyMessage(prefix: string) {
  try {
    const location = await currentLocation();
    const { latitude, longitude } = location.coords;
    return `${prefix}\nMy location at ${new Date(location.timestamp).toLocaleString()}: https://maps.google.com/?q=${latitude},${longitude}`;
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

export async function recordEmergencyEvent(type: 'sos' | 'silent_sos' = 'sos') {
  const { sosId } = useAppStore.getState();
  const { token } = useAuthStore.getState();
  if (!token || !sosId) return false;
  let coordinates = {};
  try { const location = await currentLocation(); coordinates = { latitude: location.coords.latitude, longitude: location.coords.longitude }; }
  catch { /* An event can be saved without coordinates. */ }
  await apiRequest(`/api/sos/${encodeURIComponent(sosId)}`, { method: 'PUT', token, body: { id: sosId, type, ...coordinates } });
  const current = useAppStore.getState();
  if (!current.sosActive || current.sosId !== sosId) {
    await apiRequest(`/api/sos/deactivate/${encodeURIComponent(sosId)}`, { method: 'POST', token });
  }
  return true;
}
