import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useAuthStore } from '../store/use-auth-store';
import { reconcileJourneyGeofence } from '../lib/journey-geofence';

export function useJourneyGeofence() {
  const owner = useAuthStore(state => state.user?.id);
  useEffect(() => {
    const reconcile = () => {
      if (useAuthStore.persist.hasHydrated()) {
        void reconcileJourneyGeofence(useAuthStore.getState().user?.id).catch(() => {});
      }
    };
    reconcile();
    const hydrate = useAuthStore.persist.onFinishHydration(reconcile);
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') reconcile(); });
    return () => { hydrate(); subscription.remove(); };
  }, [owner]);
}
