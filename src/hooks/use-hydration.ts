import { useSyncExternalStore } from 'react';
import { useAppStore } from '../store/use-app-store';

export function useHydration() {
  return useSyncExternalStore(
    (notify) => {
      const start = useAppStore.persist.onHydrate(notify);
      const finish = useAppStore.persist.onFinishHydration(notify);
      return () => { start(); finish(); };
    },
    () => useAppStore.persist.hasHydrated(),
    () => false,
  );
}
