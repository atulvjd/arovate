import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { apiRequest } from '../lib/api';

type Session = { token: string; user: { id: string; email: string } };
type AuthState = {
  token: string | null;
  user: Session['user'] | null;
  authenticate: (email: string, password: string, register: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  clearSession: () => void;
};

export const useAuthStore = create<AuthState>()(persist((set, get) => ({
  token: null,
  user: null,
  authenticate: async (email, password, register) => {
    const session = await apiRequest<Session>(`/api/auth/${register ? 'register' : 'login'}`, {
      method: 'POST', body: { email: email.trim(), password },
    });
    set({ token: session.token, user: session.user });
  },
  signOut: async () => {
    const token = get().token;
    // A failed revocation is shown to the user. Do not pretend the server session ended.
    if (token) await apiRequest('/api/auth/logout', { method: 'POST', token });
    set({ token: null, user: null });
  },
  clearSession: () => set({ token: null, user: null }),
}), {
  name: 'arovate-session',
  storage: createJSONStorage(() => ({
    getItem: async (key) => Platform.OS === 'web'
      ? (typeof sessionStorage === 'undefined' ? null : sessionStorage.getItem(key))
      : SecureStore.getItemAsync(key),
    setItem: async (key, value) => {
      if (Platform.OS === 'web') { if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(key, value); }
      else await SecureStore.setItemAsync(key, value);
    },
    removeItem: async (key) => {
      if (Platform.OS === 'web') { if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key); }
      else await SecureStore.deleteItemAsync(key);
    },
  })),
  partialize: ({ token, user }) => ({ token, user }),
}));
