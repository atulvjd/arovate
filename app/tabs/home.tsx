import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import ActionRow from '../../components/ui/ActionRow';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';

export default function HomeScreen() {
  const router = useRouter();
  const { trips, sosActive, checkIn } = useAppStore();
  const deadline = checkIn ? Date.parse(checkIn.deadline) : null;
  const [clock, setClock] = useState(Date.now);

  useEffect(() => {
    const refresh = () => setClock(Date.now());
    refresh();
    const timer = deadline === null ? null : setTimeout(refresh, Math.min(2_147_483_647, Math.max(0, deadline - Date.now())));
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') refresh(); });
    return () => {
      if (timer !== null) clearTimeout(timer);
      subscription.remove();
    };
  }, [deadline]);

  const today = new Date(clock);
  const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const trip = trips.filter(item => item.endDate >= localDate).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const overdue = deadline !== null && deadline <= clock;

  return (
    <Screen scrollable footerInset={TAB_BAR_OVERLAY_HEIGHT} contentStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.brandIcon}><Ionicons name="compass-outline" size={22} color={Theme.colors.white} /></View>
        <Text accessibilityRole="header" style={styles.title}>AroVate</Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push('/tabs/emergency')}
        style={({ pressed }) => [styles.sos, sosActive && styles.active, pressed && styles.pressed]}
      >
        <Ionicons name={sosActive ? 'alert-circle-outline' : 'shield-outline'} size={27} color={Theme.colors.emergencyDark} />
        <View style={styles.copy}>
          <Text style={styles.sosTitle}>{sosActive ? 'Local SOS active' : 'Emergency help'}</Text>
          <Text style={styles.detail}>Call for help or share your location</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={Theme.colors.emergencyDark} />
      </Pressable>

      <Card style={styles.menu}>
        <ActionRow
          title={checkIn ? overdue ? 'Check-in overdue' : 'Check-in scheduled' : 'Safety check-in'}
          detail={checkIn ? `Due ${new Date(checkIn.deadline).toLocaleString()}` : 'Set a reminder for yourself'}
          icon={overdue ? 'alert-circle-outline' : 'time-outline'}
          onPress={() => router.push('/screens/SafetyCheckIn')}
        />
        <ActionRow
          title="Itinerary arrival alerts"
          detail="Schedule a stop and a missed-arrival alert"
          icon="calendar-outline"
          onPress={() => router.push('/screens/ItineraryAlerts')}
        />
        <ActionRow
          title="Trips"
          detail={trip ? `${trip.city} · ${trip.checklist.filter(task => task.completed).length} of ${trip.checklist.length} tasks complete` : 'Plan a trip and prepare for it'}
          icon="airplane-outline"
          last
          onPress={() => router.push('/screens/Trips')}
        />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 16 },
  brandIcon: { backgroundColor: Theme.colors.primary, width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  title: { color: Theme.colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  sos: { backgroundColor: '#FFF8F4', borderColor: '#F0D6CC', borderWidth: 1, borderRadius: 20, padding: 17, flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 80 },
  active: { backgroundColor: Theme.colors.emergencyBg, borderColor: Theme.colors.emergency },
  pressed: { opacity: 0.7 },
  copy: { flex: 1, gap: 4 },
  sosTitle: { color: Theme.colors.emergencyDark, fontWeight: '700', fontSize: 19 },
  detail: { color: Theme.colors.textSecondary, fontSize: 13, lineHeight: 18 },
  menu: { padding: 0, overflow: 'hidden' },
});
