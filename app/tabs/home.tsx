import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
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
import { useAuthStore } from '../../src/store/use-auth-store';
import { callNumber, shareSafetyUpdate } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';

const actions = [
  { title: 'Directions', detail: 'Open Apple Maps', icon: 'navigate-outline', route: '/screens/TravelRoutes' },
  { title: 'Plan a trip', detail: 'Dates & checklist', icon: 'airplane-outline', route: '/screens/PlanTrip' },
  { title: 'Check-in', detail: 'Set a reminder', icon: 'time-outline', route: '/screens/SafetyCheckIn' },
  { title: 'Report', detail: 'Save an incident', icon: 'flag-outline', route: '/screens/Reports' },
] as const;

export default function HomeScreen() {
  const router = useRouter();
  const { userProfile, trustedContacts, trips, incidentReports, sosActive, checkIn, lastCheckIn } = useAppStore();
  const user = useAuthStore(state => state.user);
  const today = new Date();
  const dateOnly = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
  const upcomingTrip = [...trips].filter(trip => trip.endDate >= dateOnly).sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
  const profileFields = [userProfile.name, userProfile.phone, trustedContacts[0]?.phone || userProfile.familyContacts[0]?.phone, userProfile.medicalInfo.bloodType];
  const completion = Math.round(profileFields.filter(field => field?.trim()).length / profileFields.length * 100);
  const shareSafe = async () => {
    try { await shareSafetyUpdate('I am safe. Here is my current location.'); }
    catch (error) { Alert.alert('Sharing unavailable', errorMessage(error)); }
  };
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView contentContainerStyle={styles.content}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>YOUR TRAVEL COMPANION</Text><Text style={styles.title}>Hello, {userProfile.name.split(' ')[0] || 'traveller'}</Text></View>
      <TouchableOpacity accessibilityLabel="Open profile" onPress={() => router.push('/tabs/profile')} style={styles.avatar}><Ionicons name="person-outline" size={24} color={Theme.colors.primary} /></TouchableOpacity>
    </View>
    <LinearGradient colors={['#1E40AF', '#172554']} style={styles.hero}>
      <Text style={styles.heroEyebrow}>{sosActive ? 'LOCAL SOS ACTIVE' : 'HELP WHEN YOU NEED IT'}</Text>
      <Text style={styles.heroTitle}>Keep help within reach.</Text>
      <Text style={styles.heroDescription}>Call emergency services, prepare a message with your location, or open your safety tools.</Text>
      <AppButton title="Open emergency tools" variant="secondary" onPress={() => router.push('/tabs/emergency')} />
      <AppButton title="Call 112 in India" variant="ghost" textStyle={{ color: '#FFF' }} onPress={() => { void callNumber('112').catch(error => Alert.alert('Dialer unavailable', errorMessage(error))); }} />
    </LinearGradient>
    {completion < 100 && <Card style={styles.card}><Text style={styles.subtitle}>Build your safety profile · {completion}%</Text><Text style={styles.description}>Add your name, phone, a trusted contact, and blood type so the information is handy when you need it.</Text><AppButton title="Complete profile" variant="ghost" onPress={() => router.push('/tabs/profile')} /></Card>}
    <View style={styles.grid}>{actions.map(action => <TouchableOpacity key={action.title} style={styles.action} accessibilityRole="button" onPress={() => router.push(action.route)}><Ionicons name={action.icon} size={28} color={Theme.colors.primary} /><Text style={styles.actionTitle}>{action.title}</Text><Text style={styles.description}>{action.detail}</Text></TouchableOpacity>)}</View>
    <WeatherCard />
    {checkIn && <Card style={styles.card}><Text style={styles.subtitle}>Check-in reminder</Text><Text style={styles.description}>Due {new Date(checkIn.deadline).toLocaleString()} · {checkIn.contact.name}</Text><AppButton title="View countdown" onPress={() => router.push('/screens/SafetyCheckIn')} /></Card>}
    <Card style={styles.card}><Text style={styles.subtitle}>Stay in touch</Text><Text style={styles.description}>{lastCheckIn ? `Last marked safe: ${new Date(lastCheckIn).toLocaleString()}` : 'No completed check-ins yet.'}</Text><AppButton title="Share an “I’m safe” update" onPress={shareSafe} /><Text style={styles.description}>Choose an app and recipient to send your update.</Text></Card>
    <View style={styles.stats}><Card style={styles.stat}><Text style={styles.statValue}>{trustedContacts.length}</Text><Text style={styles.description}>Trusted contacts</Text></Card><Card style={styles.stat}><Text style={styles.statValue}>{trips.length}</Text><Text style={styles.description}>Saved trips</Text></Card><Card style={styles.stat}><Text style={styles.statValue}>{incidentReports.length}</Text><Text style={styles.description}>Your reports</Text></Card></View>
    <Card style={styles.card}><View style={styles.header}><Text style={styles.subtitle}>Trusted contacts</Text><AppButton title="Manage" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} /></View>
      {trustedContacts.length === 0 && <Text style={styles.description}>Add someone you can call or message while travelling.</Text>}
      {trustedContacts.slice(0, 3).map(contact => <TouchableOpacity key={contact.id} style={styles.contact} onPress={() => { void callNumber(contact.phone).catch(error => Alert.alert('Dialer unavailable', errorMessage(error))); }}><View><Text style={styles.actionTitle}>{contact.name}</Text><Text style={styles.description}>{contact.phone}</Text></View><Ionicons name="call-outline" size={22} color={Theme.colors.primary} /></TouchableOpacity>)}
    </Card>
    {upcomingTrip && <Card style={styles.card}><Text style={styles.subtitle}>{upcomingTrip.city}</Text><Text style={styles.description}>{upcomingTrip.startDate} → {upcomingTrip.endDate}</Text><Text style={styles.description}>{upcomingTrip.checklist.filter(task => task.completed).length} of {upcomingTrip.checklist.length} preparation tasks done</Text><AppButton title="View trips" variant="ghost" onPress={() => router.push('/screens/Trips')} /></Card>}
    <AppButton title={user ? `Account & backup · ${user.email}` : 'Account & backup'} variant="ghost" onPress={() => router.push('/screens/Account')} />
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 22 }, header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  eyebrow: { color: Theme.colors.subtleText, fontSize: 11, letterSpacing: 1.6, marginBottom: 7 }, title: { fontSize: 28, fontWeight: '700', color: Theme.colors.text },
  avatar: { backgroundColor: '#DBEAFE', borderRadius: 26, padding: 14 }, hero: { padding: 24, borderRadius: 24, gap: 17 },
  heroEyebrow: { color: '#BFDBFE', fontSize: 11, letterSpacing: 1.4 }, heroTitle: { color: '#FFF', fontSize: 32, fontWeight: '700' }, heroDescription: { color: '#DBEAFE', lineHeight: 24, fontSize: 16 },
  card: { gap: 14 }, subtitle: { fontSize: 18, fontWeight: '700', color: Theme.colors.text, flexShrink: 1 }, description: { color: Theme.colors.subtleText, lineHeight: 22, fontSize: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 }, action: { flexBasis: '46%', flexGrow: 1, backgroundColor: Theme.colors.white, padding: 20, borderRadius: 20, gap: 10 },
  actionTitle: { color: Theme.colors.text, fontSize: 16, fontWeight: '600' }, stats: { flexDirection: 'row', gap: 8 }, stat: { flex: 1, gap: 8 }, statValue: { fontSize: 28, fontWeight: '700', color: Theme.colors.primary },
  contact: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
