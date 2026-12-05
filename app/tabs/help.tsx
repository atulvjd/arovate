import React from 'react';
import { Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as Linking from 'expo-linking';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { callNumber, openDirections } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';

export default function HelpScreen() {
  const router = useRouter();
  const open = async (action: () => Promise<unknown>) => {
    try { await action(); } catch (error) { Alert.alert('Could not open', errorMessage(error)); }
  };
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
    <View><Text style={styles.eyebrow}>A HELPING HAND</Text><Text style={styles.title}>You have options.</Text><Text style={styles.description}>Find the right help for the moment.</Text></View>
    <Card style={styles.emergency}><View style={styles.heading}><View style={styles.urgentIcon}><Ionicons name="call-outline" size={24} color={Theme.colors.emergency} /></View><View style={styles.flex}><Text style={styles.subtitle}>Need urgent help?</Text><Text style={styles.description}>Emergency services in India</Text></View><Text style={styles.number}>112</Text></View><AppButton title="Open emergency dialer · 112" style={{ backgroundColor: Theme.colors.emergency }} onPress={() => open(() => callNumber('112'))} /><Text style={styles.small}>AroVate opens your dialer. It does not dispatch responders.</Text></Card>
    <Text style={styles.sectionTitle}>Find help nearby</Text>
    <View style={styles.grid}>{[{title:'Hospital', detail:'Find medical assistance', icon:'medical-outline', target:'hospital'}, {title:'Police station', detail:'Find local assistance', icon:'shield-outline', target:'police station'}].map(item => <TouchableOpacity key={item.title} accessibilityRole="button" activeOpacity={0.7} style={styles.resource} onPress={() => open(() => openDirections(item.target))}><View style={styles.resourceIcon}><Ionicons name={item.icon as 'medical-outline' | 'shield-outline'} size={25} color={Theme.colors.primary} /></View><Text style={styles.resourceTitle}>{item.title}</Text><Text style={styles.small}>{item.detail}</Text><View style={styles.linkRow}><Text style={styles.link}>Open Maps</Text><Ionicons name="arrow-forward" size={16} color={Theme.colors.primary} /></View></TouchableOpacity>)}</View>
    <Text style={styles.small}>Check the place details and opening hours in Maps.</Text>
    <Text style={styles.sectionTitle}>A little preparation goes a long way</Text>
    <Card style={styles.card}><View style={styles.heading}><Ionicons name="people-outline" size={25} color={Theme.colors.primary} /><Text style={styles.subtitle}>Keep your people close</Text></View><Text style={styles.description}>Save someone you trust, then share a check-in when you choose.</Text><AppButton title="Manage trusted contacts" variant="ghost" onPress={() => router.push('/screens/ManageContacts')} /></Card>
    <Card style={styles.card}><View style={styles.heading}><Ionicons name="time-outline" size={25} color={Theme.colors.primary} /><Text style={styles.subtitle}>Make time to check in</Text></View><Text style={styles.description}>Set a reminder for yourself. When it’s due, mark yourself safe or prepare a message to your contact.</Text><Text style={styles.small}>Reminders notify your device. Contacts aren’t alerted automatically.</Text><AppButton title="Set a check-in reminder" variant="ghost" onPress={() => router.push('/screens/SafetyCheckIn')} /></Card>
    <Card style={styles.card}><View style={styles.heading}><Ionicons name="document-text-outline" size={25} color={Theme.colors.primary} /><Text style={styles.subtitle}>Details, when you need them</Text></View><Text style={styles.description}>Keep your accommodation, medical information, and travel details together on this device.</Text><AppButton title="Update your details" variant="ghost" onPress={() => router.push('/screens/UserProfile')} /></Card>
    <TouchableOpacity accessibilityRole="link" style={styles.official} onPress={() => open(() => Linking.openURL('https://112.gov.in/'))}><Text style={styles.link}>Official 112 India information</Text><Ionicons name="open-outline" size={16} color={Theme.colors.primary} /></TouchableOpacity>
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 22, gap: 20 }, flex: { flex: 1 }, eyebrow: { fontSize: 10, fontWeight: '700', letterSpacing: 1.8, color: Theme.colors.subtleText, marginBottom: 8 }, title: { fontSize: 33, fontWeight: '700', letterSpacing: -1.2, color: Theme.colors.text, marginBottom: 8 }, description: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 23 }, emergency: { backgroundColor: '#FCF0EA', borderColor: '#F2D9D0', gap: 18 }, heading: { flexDirection: 'row', gap: 12, alignItems: 'center' }, urgentIcon: { width: 44, height: 44, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FAE0D6' }, subtitle: { fontSize: 17, fontWeight: '600', color: Theme.colors.text, flexShrink: 1 }, number: { fontSize: 30, fontWeight: '700', color: Theme.colors.emergency, letterSpacing: -1 }, small: { color: Theme.colors.subtleText, fontSize: 11, lineHeight: 18 }, sectionTitle: { fontSize: 20, fontWeight: '700', color: Theme.colors.text, letterSpacing: -0.5 }, grid: { flexDirection: 'row', gap: 12 }, resource: { flex: 1, backgroundColor: '#FFF', borderRadius: 22, borderWidth: 1, borderColor: Theme.colors.borderLight, padding: 17, gap: 10 }, resourceIcon: { backgroundColor: '#EAF0E5', borderRadius: 15, width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginBottom: 5 }, resourceTitle: { fontSize: 16, fontWeight: '600', color: Theme.colors.text }, linkRow: { flexDirection: 'row', gap: 6, alignItems: 'center', paddingTop: 5 }, link: { fontSize: 12, fontWeight: '600', color: Theme.colors.primary }, card: { gap: 15 }, official: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 44 },
});
