import React, { useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, TextInput } from 'react-native';
import Screen from '../../components/ui/Screen';
import Card from '../../components/ui/Card';
import AppButton from '../../components/ui/AppButton';
import { Theme } from '../../constants/theme';
import { openDirections } from '../../src/lib/safety-actions';
import { errorMessage } from '../../src/lib/api';
import { useAppStore } from '../../src/store/use-app-store';

export default function TravelRoutesScreen() {
  const { savedPlaces, userProfile } = useAppStore();
  const [destination, setDestination] = useState('');
  const navigate = async (target: string) => {
    if (!target.trim()) { Alert.alert('Choose a destination', 'Enter an address or a landmark.'); return; }
    try { await openDirections(target.trim()); } catch (error) { Alert.alert('Maps unavailable', errorMessage(error)); }
  };
  return <Screen><ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
    <Text style={styles.title}>Directions</Text>
    <Text style={styles.description}>Open your destination in Maps to choose a route and travel mode. AroVate does not assess route safety or provide live crime data.</Text>
    <Card style={styles.card}><TextInput style={styles.input} placeholder="Destination address or landmark" placeholderTextColor={Theme.colors.subtleText} value={destination} onChangeText={setDestination} />
      <AppButton title="Open directions in Maps" disabled={!destination.trim()} onPress={() => navigate(destination)} />
    </Card>
    {!!userProfile.hotelAddress.trim() && <Card><AppButton title={`Return to ${userProfile.currentHotel || 'accommodation'}`} onPress={() => navigate(userProfile.hotelAddress)} /></Card>}
    {savedPlaces.map(place => <Card key={place.id} style={styles.card}><Text style={styles.label}>{place.name}</Text><Text style={styles.description}>{place.location}</Text><AppButton title="Directions" variant="ghost" onPress={() => navigate(place.location)} /></Card>)}
  </ScrollView></Screen>;
}
const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 }, card: { gap: 16 }, title: { fontSize: 26, fontWeight: '700', color: Theme.colors.text },
  label: { fontSize: 18, color: Theme.colors.text }, description: { color: Theme.colors.subtleText, lineHeight: 24 },
  input: { padding: 14, borderWidth: 1, borderColor: Theme.colors.border, borderRadius: 12, color: Theme.colors.text },
});
