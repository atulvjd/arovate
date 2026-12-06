import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { API_URL, apiRequest } from '../lib/api';
import { useAppStore } from '../store/use-app-store';
import { useAuthStore } from '../store/use-auth-store';
import { useHydration } from './use-hydration';

export function useSOSSync() {
  const hydrated = useHydration();
  const pending = useAppStore(state => state.pendingSOS);
  const token = useAuthStore(state => state.token);
  const accountId = useAuthStore(state => state.user?.id);
  const running = useRef(false);

  useEffect(() => {
    if (!API_URL || !hydrated || !token || !accountId || !pending.some(event => event.ownerId === accountId)) return;
    const sync = async () => {
      if (running.current || AppState.currentState === 'background') return;
      running.current = true;
      try {
        while (useAuthStore.getState().token === token && AppState.currentState !== 'background') {
          const event = useAppStore.getState().pendingSOS.find(item => item.ownerId === accountId);
          if (!event) break;
          const saved = await apiRequest<{ status: 'active' | 'resolved' }>(`/api/sos/${encodeURIComponent(event.id)}`, {
            method: 'PUT',
            token,
            body: { id: event.id, started_at: event.startedAt, status: event.status },
          });
          // Older servers may accept a payload but ignore the requested resolution.
          if (event.status === 'resolved' && saved.status !== 'resolved') break;
          // Ending SOS during the upload replaces the queued item. Keep that newer update.
          useAppStore.setState(state => ({ pendingSOS: state.pendingSOS.filter(item => item !== event) }));
        }
      } catch {
        // Keep the event on this device for the next foreground retry or sign-in.
      } finally {
        running.current = false;
      }
    };
    void sync();
    const retry = setInterval(sync, 15_000);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void sync(); });
    return () => {
      clearInterval(retry);
      subscription.remove();
    };
  }, [hydrated, pending, token, accountId]);
}
