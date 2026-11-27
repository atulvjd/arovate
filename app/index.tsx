import { useRouter } from 'expo-router';
import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Theme } from '../constants/theme';
import { useAppStore } from '../src/store/use-app-store';
import { useHydration } from '../src/hooks/use-hydration';

export default function AppLoader() {
  const router = useRouter();
  const hydrated = useHydration();
  const onboardingCompleted = useAppStore(state => state.onboardingCompleted);
  useEffect(() => {
    if (hydrated) router.replace(onboardingCompleted ? '/tabs/home' : '/screens/Permissions');
  }, [hydrated, onboardingCompleted, router]);
  return <View style={styles.container}><Text style={styles.title}>AroVate</Text><ActivityIndicator color={Theme.colors.primary} /></View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: Theme.colors.background, gap: 24 },
  title: { color: Theme.colors.primary, fontSize: 32, fontWeight: '700' },
});
