import { API_URL } from './api';

function httpsURL(value: string | undefined) {
  try {
    const url = new URL(value ?? '');
    return url.protocol === 'https:' ? url.toString() : null;
  } catch { return null; }
}

export const PRIVACY_URL = httpsURL(process.env.EXPO_PUBLIC_PRIVACY_URL) || (API_URL ? `${API_URL}/privacy` : null);
export const SUPPORT_URL = httpsURL(process.env.EXPO_PUBLIC_SUPPORT_URL) || (API_URL ? `${API_URL}/support` : null);
