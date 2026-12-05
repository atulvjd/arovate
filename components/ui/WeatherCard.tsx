import React, { useEffect, useRef, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Card from './Card';
import AppButton from './AppButton';
import { Theme } from '../../constants/theme';
import { currentLocation } from '../../src/lib/safety-actions';
import { fetchWeatherForCoords, type Weather } from '../../src/lib/weather';
import { errorMessage } from '../../src/lib/api';

export default function WeatherCard() {
  const [weather, setWeather] = useState<Weather | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const mounted = useRef(true);
  const loading = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  const refresh = async () => {
    if (loading.current) return;
    loading.current = true;
    setBusy(true); setError('');
    try {
      const location = await currentLocation();
      const result = await fetchWeatherForCoords(location.coords.latitude, location.coords.longitude);
      if (mounted.current) setWeather(result);
    } catch (error) { if (mounted.current) setError(errorMessage(error)); }
    finally { loading.current = false; if (mounted.current) setBusy(false); }
  };

  return <Card style={styles.card}>
    <Text style={styles.title}>Weather near you</Text>
    {weather ? <>
      <View style={styles.row}><Ionicons name={weather.icon} size={36} color={Theme.colors.primary} /><Text style={styles.temperature}>{Math.round(weather.temperature)}°C</Text><Text style={styles.description}>{weather.condition}</Text></View>
      <Text style={styles.description}>Feels like {Math.round(weather.feelsLike)}°C · Wind {Math.round(weather.windSpeed)} km/h</Text>
      <Text style={styles.description}>Conditions for {new Date(weather.observedAt).toLocaleString()}. Refresh to update weather and location.</Text>
    </> : <Text style={styles.description}>Check current conditions before heading out.</Text>}
    {!!error && <Text accessibilityLiveRegion="polite" style={styles.error}>{weather ? 'Could not refresh. Showing the previous conditions. ' : ''}{error}</Text>}
    <Text style={styles.description}>Loading weather shares your approximate location with Open-Meteo. Conditions are model estimates.</Text>
    <AppButton title={weather ? 'Refresh weather & location' : 'Load weather for my location'} loading={busy} disabled={busy} onPress={refresh} />
    <Text accessibilityRole="link" style={styles.link} onPress={() => { void Linking.openURL('https://open-meteo.com/').catch(() => { if (mounted.current) setError('Could not open the weather provider website.'); }); }}>Weather data by Open-Meteo</Text>
  </Card>;
}
const styles = StyleSheet.create({
  card: { gap: 14 }, title: { fontSize: 18, fontWeight: '700', color: Theme.colors.text },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, alignItems: 'center' },
  temperature: { fontSize: 32, fontWeight: '700', color: Theme.colors.text },
  description: { color: Theme.colors.subtleText, lineHeight: 22, fontSize: 14 },
  error: { color: Theme.colors.danger, lineHeight: 22 }, link: { color: Theme.colors.primary, textDecorationLine: 'underline' },
});
