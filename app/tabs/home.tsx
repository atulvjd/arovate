import React, { useEffect, useState } from 'react';
import { Alert, AppState, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import WeatherCard from '../../components/ui/WeatherCard';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { useAppStore } from '../../src/store/use-app-store';
import { shareSafetyUpdate } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';

const actions = [
  { title: 'Check in', detail: 'Set a reminder', icon: 'time-outline', route: '/screens/SafetyCheckIn', color: '#EAF1DB' },
  { title: 'Directions', detail: 'Open Maps', icon: 'navigate-outline', route: '/screens/TravelRoutes', color: '#E2EFEB' },
  { title: 'Plan a trip', detail: 'Dates and checklist', icon: 'airplane-outline', route: '/screens/PlanTrip', color: '#F6E9DA' },
  { title: 'Report incident', detail: 'Save a private report', icon: 'flag-outline', route: '/screens/Reports', color: '#F4E7E3' },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { userProfile, trustedContacts, trips, sosActive, checkIn } = useAppStore();
  const deadline = checkIn ? Date.parse(checkIn.deadline) : null;
  const [clock, setClock] = useState(Date.now);

  useEffect(() => {
    if (deadline === null) return;
    const updateClock = () => setClock(Date.now());
    updateClock();
    const timer = setTimeout(updateClock, Math.min(Math.max(deadline - Date.now(), 0), 2_147_483_647));
    const subscription = AppState.addEventListener('change', state => {
      if (state === 'active') updateClock();
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [deadline]);

  const overdue = deadline !== null && deadline <= clock;
  const today = new Date();
  const dateOnly = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const upcomingTrip = [...trips].filter(trip => trip.endDate >= dateOnly).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const taskCount = upcomingTrip?.checklist.length ?? 0;
  const completedTasks = upcomingTrip?.checklist.filter(task => task.completed).length ?? 0;
  const shareSafe = async () => {
    try { await shareSafetyUpdate('I am safe. Here is my current location.'); }
    catch (error) { Alert.alert('Sharing unavailable', errorMessage(error)); }
  };
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
    <View style={styles.header}>
      <View style={styles.brand}><View style={styles.brandIcon}><Ionicons name="compass" size={22} color={Theme.colors.white} /></View><Text style={styles.brandName}>arovate<Text style={styles.brandDot}>.</Text></Text></View>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Open your profile" onPress={() => router.push('/tabs/profile')} style={styles.avatar}><Text style={styles.initial}>{userProfile.name.trim().charAt(0).toUpperCase() || 'A'}</Text></TouchableOpacity>
    </View>
    <View style={styles.greeting}>
      <Text style={styles.eyebrow}>{today.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}</Text>
      <Text accessibilityRole="header" style={styles.title}>
        {userProfile.name.trim() ? `Hi, ${userProfile.name.trim().split(/\s+/)[0]}.` : 'Your travel dashboard'}
      </Text>
    </View>

    <TouchableOpacity
      activeOpacity={0.9}
      accessibilityRole="button"
      accessibilityLabel={sosActive ? 'Local SOS active. Open emergency tools' : 'Open emergency tools'}
      onPress={() => router.push('/tabs/emergency')}
    >
      <LinearGradient
        colors={sosActive ? ['#9B382F', '#662C26'] : ['#175D52', '#103D36']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.hero}
      >
        <View pointerEvents="none" style={styles.orbitOne} />
        <View pointerEvents="none" style={styles.orbitTwo} />
        <View style={styles.heroIcon}><Ionicons name={sosActive ? 'alert-circle-outline' : 'shield-outline'} size={25} color="#E5EFCC" /></View>
        <View style={styles.flex}>
          <Text style={styles.heroTitle}>{sosActive ? 'Local SOS active' : 'Emergency tools'}</Text>
          <Text style={styles.heroDescription}>{sosActive ? 'Open emergency tools to call or share an update.' : 'Call for help, share your location, or sound the alarm.'}</Text>
        </View>
        <Ionicons name="arrow-forward" size={21} color="#E5EFCC" />
      </LinearGradient>
    </TouchableOpacity>

    {checkIn && (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${overdue ? 'Check-in overdue' : 'Check-in scheduled'} for ${checkIn.contact.name}`}
        onPress={() => router.push('/screens/SafetyCheckIn')}
        style={[styles.reminder, overdue && styles.overdueReminder]}
      >
        <View style={styles.reminderIcon}>
          <Ionicons name={overdue ? 'alert-circle-outline' : 'time-outline'} size={24} color={overdue ? Theme.colors.emergencyDark : Theme.colors.primary} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle}>{overdue ? 'Check-in overdue' : 'Check-in scheduled'}</Text>
          <Text style={styles.body}>Due {new Date(checkIn.deadline).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} · {checkIn.contact.name}</Text>
        </View>
        <Ionicons name="chevron-forward" size={20} color={Theme.colors.text} />
      </TouchableOpacity>
    )}

    <Text accessibilityRole="header" style={styles.sectionTitle}>Quick actions</Text>
    <View style={styles.grid}>{actions.map(action => <TouchableOpacity key={action.title} activeOpacity={0.7} style={styles.action} accessibilityRole="button" accessibilityLabel={action.title} accessibilityHint={action.detail} onPress={() => router.push(action.route)}><View style={styles.actionTop}><View style={[styles.actionIcon, { backgroundColor: action.color }]}><Ionicons name={action.icon} size={23} color={Theme.colors.primaryDark} /></View><Ionicons name="arrow-forward" style={{ transform: [{ rotate: '-45deg' }] }} size={16} color={Theme.colors.subtleText} /></View><Text style={styles.actionTitle}>{action.title}</Text><Text style={styles.actionDetail}>{action.detail}</Text></TouchableOpacity>)}</View>
    <View style={styles.section}><Text style={styles.sectionTitle}>Trips</Text><TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/Trips')} style={styles.textButton}><Text style={styles.textLink}>All trips</Text><Ionicons name="arrow-forward" size={16} color={Theme.colors.primary} /></TouchableOpacity></View>
    {upcomingTrip ? <Card style={styles.tripCard}>
      <View style={styles.tripHeading}><View style={styles.tripIcon}><Ionicons name="airplane-outline" size={25} color={Theme.colors.primary} /></View><View style={styles.flex}><Text style={styles.eyebrow}>TRIP PLAN</Text><Text style={styles.tripCity}>{upcomingTrip.city}</Text></View></View>
      <Text style={styles.body}>{new Date(`${upcomingTrip.startDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} — {new Date(`${upcomingTrip.endDate}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}</Text>
      <View accessibilityRole="progressbar" accessibilityLabel="Trip preparation" accessibilityValue={{ text: `${completedTasks} of ${taskCount} tasks complete` }} style={styles.progressTrack}><View style={[styles.progressFill, { width: `${taskCount ? completedTasks / taskCount * 100 : 0}%` }]} /></View>
      <View style={styles.section}><Text style={styles.body}>{completedTasks}/{taskCount} tasks complete</Text><TouchableOpacity accessibilityRole="button" onPress={() => router.push('/screens/Trips')} style={styles.textButton}><Text style={styles.textLink}>View checklist</Text><Ionicons name="arrow-forward" size={16} color={Theme.colors.primary} /></TouchableOpacity></View>
    </Card> : <Card style={styles.tripCard}><View style={styles.tripHeading}><View style={styles.tripIcon}><Ionicons name="earth-outline" size={27} color={Theme.colors.primary} /></View><View style={styles.flex}><Text style={styles.rowTitle}>No upcoming trips</Text><Text style={styles.body}>Add a destination and dates to get a preparation checklist.</Text></View></View><AppButton title="Plan a trip" variant="ghost" onPress={() => router.push('/screens/PlanTrip')} /></Card>}
    <Card style={styles.connectionCard}><View style={styles.section}><View style={styles.flex}><Text style={styles.sectionTitle}>Trusted contacts</Text><Text style={styles.body}>{trustedContacts.length ? `${trustedContacts.length} trusted ${trustedContacts.length === 1 ? 'contact' : 'contacts'}, saved.` : 'Add someone you can contact while travelling.'}</Text></View><View style={styles.connectionIcon}><Ionicons name="people-outline" size={27} color={Theme.colors.primary} /></View></View><AppButton title={trustedContacts.length ? 'Share an “I’m safe” update' : 'Add a trusted contact'} onPress={trustedContacts.length ? shareSafe : () => router.push('/screens/ManageContacts')} /><Text style={styles.caption}>You choose when and who to message.</Text></Card>
    <WeatherCard />
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 22, gap: 22 }, flex: { flex: 1 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, brand: { flexDirection: 'row', alignItems: 'center', gap: 8 }, brandIcon: { width: 34, height: 34, borderRadius: 12, backgroundColor: Theme.colors.primary, alignItems: 'center', justifyContent: 'center' }, brandName: { fontSize: 26, fontWeight: '800', letterSpacing: -1.3, color: Theme.colors.text }, brandDot: { color: '#C77846' }, avatar: { width: 44, height: 44, backgroundColor: '#E8ECDD', borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: '#FFF' }, initial: { color: Theme.colors.primary, fontWeight: '700', fontSize: 16 },
  greeting: { gap: 7, paddingTop: 9 }, eyebrow: { color: Theme.colors.subtleText, fontSize: 10, fontWeight: '700', letterSpacing: 1.8 }, title: { color: Theme.colors.text, fontSize: 35, fontWeight: '700', letterSpacing: -1.4, lineHeight: 41 },
  hero: { flexDirection: 'row', alignItems: 'center', padding: 18, borderRadius: 24, overflow: 'hidden', gap: 14 },
  heroIcon: { width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffff1c' },
  heroTitle: { fontSize: 21, fontWeight: '700', letterSpacing: -0.5, color: '#FFF' },
  heroDescription: { color: '#E2EFE9', fontSize: 13, lineHeight: 19, marginTop: 4 },
  orbitOne: { position: 'absolute', width: 170, height: 170, borderRadius: 85, borderWidth: 1, borderColor: '#ffffff22', right: -54, top: -23 },
  orbitTwo: { position: 'absolute', width: 210, height: 210, borderRadius: 105, borderWidth: 1, borderColor: '#ffffff18', right: -74, top: -43 },
  overdueReminder: { backgroundColor: Theme.colors.emergencyBg },
  section: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }, sectionTitle: { fontSize: 20, fontWeight: '700', letterSpacing: -0.5, color: Theme.colors.text, flexShrink: 1 }, grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, action: { flexBasis: '45%', flexGrow: 1, backgroundColor: '#FFF', borderWidth: 1, borderColor: Theme.colors.borderLight, padding: 17, borderRadius: 22, gap: 7 }, actionTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }, actionIcon: { width: 43, height: 43, borderRadius: 15, alignItems: 'center', justifyContent: 'center' }, actionTitle: { color: Theme.colors.text, fontSize: 17, fontWeight: '700', letterSpacing: -0.4 }, actionDetail: { color: Theme.colors.subtleText, fontSize: 13, lineHeight: 18 },
  textButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6 }, textLink: { color: Theme.colors.primary, fontWeight: '600', fontSize: 13 }, tripCard: { gap: 15 }, tripHeading: { flexDirection: 'row', alignItems: 'center', gap: 14 }, tripIcon: { width: 54, height: 54, borderRadius: 18, backgroundColor: '#EAF0E7', alignItems: 'center', justifyContent: 'center' }, tripCity: { fontSize: 25, fontWeight: '700', color: Theme.colors.text, letterSpacing: -0.8, marginTop: 5 }, body: { color: Theme.colors.subtleText, fontSize: 13, lineHeight: 21 }, rowTitle: { color: Theme.colors.text, fontSize: 16, fontWeight: '600', marginBottom: 4 }, progressTrack: { height: 5, borderRadius: 4, backgroundColor: '#EDF0E9', overflow: 'hidden' }, progressFill: { height: '100%', borderRadius: 4, backgroundColor: Theme.colors.primary },
  reminder: { padding: 15, borderRadius: 20, backgroundColor: '#E8EEDC', flexDirection: 'row', alignItems: 'center', gap: 12 }, reminderIcon: { width: 40, height: 40, borderRadius: 14, backgroundColor: '#ffffff99', alignItems: 'center', justifyContent: 'center' }, connectionCard: { backgroundColor: '#EDF1E5', gap: 17, borderColor: '#E2E8D8' }, connectionIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E0E8D3' }, caption: { color: Theme.colors.subtleText, fontSize: 11, textAlign: 'center' },
});
