import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import MapPreview from '../../components/ui/MapPreview';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { useAppStore } from '../../src/store/use-app-store';
import { currentLocation, openDirections } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';

type Position = { latitude: number; longitude: number };
export default function SafetyMapScreen() {
  const router = useRouter();
  const reports = useAppStore(state => state.incidentReports);
  const [position, setPosition] = useState<Position | null>(null);
  const [locatedAt, setLocatedAt] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const plottedReports = useMemo(() => reports.filter(report => typeof report.latitude === 'number' && Number.isFinite(report.latitude) && Math.abs(report.latitude) <= 90 && typeof report.longitude === 'number' && Number.isFinite(report.longitude) && Math.abs(report.longitude) <= 180), [reports]);
  const centre = position ?? (plottedReports.length > 0 ? { latitude: plottedReports[plottedReports.length - 1].latitude!, longitude: plottedReports[plottedReports.length - 1].longitude! } : { latitude: 28.6139, longitude: 77.209 });
  const locate = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await currentLocation();
      setPosition({ latitude: result.coords.latitude, longitude: result.coords.longitude });
      setLocatedAt(new Date(result.timestamp).toLocaleTimeString());
    } catch (error) { Alert.alert('Location unavailable', errorMessage(error)); }
    finally { setBusy(false); }
  };
  return <Screen footerInset={TAB_BAR_OVERLAY_HEIGHT}><ScrollView contentContainerStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.title}>Your safety map</Text>
    <Text style={styles.description}>View your position and reports where you attached GPS coordinates. Reports are your observations and have not been independently verified.</Text>
    <Card style={styles.card}><MapPreview interactive height={360} region={{ ...centre, latitudeDelta: 0.04, longitudeDelta: 0.04 }} markers={[
      ...(position ? [{ id: 'me', coordinate: position, label: `Your position at ${locatedAt}` }] : []),
      ...plottedReports.map(report => ({ id: report.id, coordinate: { latitude: report.latitude!, longitude: report.longitude! }, label: `${report.category} · ${report.location}` })),
    ]} />
      <Text style={styles.description}>{locatedAt ? `Position captured at ${locatedAt}. Refresh to update it.` : plottedReports.length ? 'Showing saved report locations.' : 'Default view: Delhi. Tap “Use my location” to centre the map on you.'}</Text>
      <AppButton title="Use my location" loading={busy} onPress={locate} />
    </Card>
    <Card style={styles.card}><Text style={styles.subtitle}>Need directions?</Text><Text style={styles.description}>Open Maps for route options. AroVate does not calculate safety scores or provide a live incident feed.</Text><AppButton title="Choose a destination" variant="ghost" onPress={() => router.push('/screens/TravelRoutes')} /></Card>
    <Text style={styles.subtitle}>Your mapped reports · {plottedReports.length}</Text>
    {plottedReports.length === 0 && <Card style={styles.empty}><Ionicons name="map-outline" size={32} color={Theme.colors.primary} /><Text style={styles.subtitle}>No reports with a location</Text><Text style={styles.description}>Attach a location to an incident report to see it here.</Text></Card>}
    {plottedReports.map(report => <Card key={report.id} style={styles.card}><Text style={styles.subtitle}>{report.location}</Text><Text style={styles.description}>{report.category.replace('-', ' ')} · {new Date(report.timestamp).toLocaleDateString()}</Text><Text style={styles.description}>{report.description}</Text><AppButton title="Open location in Maps" variant="ghost" onPress={() => { void openDirections(`${report.latitude},${report.longitude}`).catch(error => Alert.alert('Maps unavailable', errorMessage(error))); }} /></Card>)}
    <AppButton title="Report an incident" onPress={() => router.push('/screens/Reports')} />
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 22, gap: 20 }, empty: { gap: 14, backgroundColor: '#EDF1E7' }, card: { gap: 16 }, title: { fontSize: 33, fontWeight: '700', letterSpacing: -1.2, color: Theme.colors.text },
  subtitle: { fontSize: 18, fontWeight: '600', color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 24 },
});
