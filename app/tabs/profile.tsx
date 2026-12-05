import React from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { useAppStore } from '../../src/store/use-app-store';
import { useAuthStore } from '../../src/store/use-auth-store';

const links = [
  { title: 'Personal & medical details', detail: 'Name, accommodation, and medical info', icon: 'person-outline', route: '/screens/UserProfile' },
  { title: 'Trusted contacts', detail: 'Add or edit emergency contacts', icon: 'people-outline', route: '/screens/ManageContacts' },
  { title: 'Saved trips', detail: 'Trips and preparation checklists', icon: 'airplane-outline', route: '/screens/Trips' },
  { title: 'Your incident reports', detail: 'Private observations saved by you', icon: 'document-text-outline', route: '/screens/Reports' },
  { title: 'Account & backup', detail: 'Sign in, back up, and restore', icon: 'cloud-outline', route: '/screens/Account' },
  { title: 'Settings', detail: 'Permissions and safety preferences', icon: 'options-outline', route: '/screens/Settings' },
] as const;
export default function ProfileScreen() {
  const router = useRouter();
  const { userProfile, trustedContacts, trips, incidentReports } = useAppStore();
  const user = useAuthStore(s => s.user);
  const fields = [userProfile.name, userProfile.phone, trustedContacts[0]?.phone || userProfile.familyContacts[0]?.phone, userProfile.medicalInfo.bloodType];
  const completion = Math.round(fields.filter(field => field?.trim()).length / fields.length * 100);
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
    <View><Text accessibilityRole="header" style={styles.title}>Your profile</Text></View>
    <Card style={styles.identity}><View style={styles.avatar}><Text style={styles.initial}>{userProfile.name.trim().charAt(0).toUpperCase() || 'A'}</Text></View><Text style={styles.name}>{userProfile.name.trim() || 'Hello, traveller'}</Text><Text style={styles.description}>{user?.email || 'Profile saved on this device'}</Text><TouchableOpacity style={styles.edit} accessibilityRole="button" onPress={() => router.push('/screens/UserProfile')}><Text style={styles.editText}>Edit your details</Text><Ionicons name="arrow-forward" size={16} color={Theme.colors.primary} /></TouchableOpacity></Card>
    <View style={styles.stats}>{[{ value: trips.length, label: 'Journeys' }, { value: trustedContacts.length, label: 'Contacts' }, { value: incidentReports.length, label: 'Reports' }].map(item => <View key={item.label} style={styles.stat}><Text style={styles.statNumber}>{item.value}</Text><Text style={styles.statLabel}>{item.label}</Text></View>)}</View>
    {completion < 100 && <Card style={styles.completion}><View style={styles.row}><Ionicons name="shield-checkmark-outline" size={24} color={Theme.colors.primary} /><Text style={styles.cardTitle}>Make your profile ready</Text><Text style={styles.percent}>{completion}%</Text></View><View style={styles.track}><View style={[styles.fill, { width: `${completion}%` }]} /></View><Text style={styles.description}>Add your name, phone, a contact, and blood type so they’re easy to find.</Text><AppButton title="Complete your profile" variant="ghost" onPress={() => router.push('/screens/UserProfile')} /></Card>}
    <Text style={styles.sectionTitle}>Your essentials</Text>
    <Card style={styles.menu}>{links.map((link, index) => <TouchableOpacity key={link.title} activeOpacity={0.65} accessibilityRole="button" onPress={() => router.push(link.route)} style={[styles.menuRow, index < links.length - 1 && styles.divider]}><View style={styles.menuIcon}><Ionicons name={link.icon} size={21} color={Theme.colors.primary} /></View><View style={styles.flex}><Text style={styles.menuTitle}>{link.title}</Text><Text style={styles.menuDetail}>{link.detail}</Text></View><Ionicons name="chevron-forward" size={17} color={Theme.colors.subtleText} /></TouchableOpacity>)}</Card>
    <View style={styles.privacy}><Ionicons name="lock-closed-outline" size={15} color={Theme.colors.subtleText} /><Text style={styles.privacyText}>Saved on this device. Cloud backup is your choice.</Text></View>
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 22, gap: 22 }, flex: { flex: 1 }, title: { fontSize: 34, fontWeight: '700', color: Theme.colors.text, letterSpacing: -1.3 }, identity: { alignItems: 'center', gap: 8, paddingVertical: 26 }, avatar: { width: 76, height: 76, borderRadius: 27, backgroundColor: '#E8EEDC', alignItems: 'center', justifyContent: 'center', marginBottom: 6 }, initial: { fontSize: 32, color: Theme.colors.primary, fontWeight: '600' }, name: { fontSize: 24, fontWeight: '700', color: Theme.colors.text, letterSpacing: -0.7 }, description: { fontSize: 13, color: Theme.colors.subtleText, lineHeight: 21 }, edit: { flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44 }, editText: { fontSize: 13, fontWeight: '600', color: Theme.colors.primary }, stats: { flexDirection: 'row', backgroundColor: '#EDEFE5', borderRadius: 22, paddingVertical: 19 }, stat: { flex: 1, alignItems: 'center', gap: 5 }, statNumber: { fontSize: 25, fontWeight: '600', color: Theme.colors.primary }, statLabel: { color: Theme.colors.subtleText, fontSize: 11 }, completion: { gap: 13 }, row: { flexDirection: 'row', alignItems: 'center', gap: 9 }, cardTitle: { flex: 1, fontSize: 15, fontWeight: '600', color: Theme.colors.text }, percent: { color: Theme.colors.primary, fontSize: 13, fontWeight: '700' }, track: { height: 5, backgroundColor: '#ECF0E8', borderRadius: 4, overflow: 'hidden' }, fill: { height: '100%', backgroundColor: Theme.colors.primary }, sectionTitle: { fontSize: 20, fontWeight: '700', color: Theme.colors.text, letterSpacing: -0.5 }, menu: { paddingVertical: 2 }, menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 18 }, menuIcon: { width: 38, height: 38, borderRadius: 13, backgroundColor: '#EFF2E9', alignItems: 'center', justifyContent: 'center' }, menuTitle: { fontSize: 14, fontWeight: '600', color: Theme.colors.text }, menuDetail: { fontSize: 11, color: Theme.colors.subtleText, marginTop: 5 }, divider: { borderBottomWidth: 1, borderBottomColor: Theme.colors.borderLight }, privacy: { flexDirection: 'row', justifyContent: 'center', gap: 7, alignItems: 'center' }, privacyText: { fontSize: 10, color: Theme.colors.subtleText, flexShrink: 1 },
});
