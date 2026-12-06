import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Pressable,
} from 'react-native';
import { uniqueId, validateTrip } from '../../src/lib/validation';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';
import Screen from '../../components/ui/Screen';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';

const interests = [
  { key: 'nightlife', label: 'Nightlife', icon: 'moon-outline' },
  { key: 'heritage', label: 'Heritage', icon: 'business-outline' },
  { key: 'nature', label: 'Nature', icon: 'leaf-outline' },
  { key: 'shopping', label: 'Shopping', icon: 'bag-outline' },
] as const;

const PlanTripScreen = () => {
  const router = useRouter();
  const { addTrip } = useAppStore();
  const [submitted, setSubmitted] = useState(false);
  const [city, setCity] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [toggles, setToggles] = useState({
    nightlife: false,
    heritage: false,
    nature: false,
    shopping: false,
  });

  const validationError = validateTrip(city, startDate.trim(), endDate.trim());

  const handleSave = () => {
    setSubmitted(true);
    if (validationError) return;
    const newTrip = {
      id: uniqueId(),
      city: city.trim(),
      startDate: startDate.trim(),
      endDate: endDate.trim(),
      riskLevel: 'unknown' as const,
      interests: Object.entries(toggles).filter(([, enabled]) => enabled).map(([key]) => key),
      checklist: [
        'Verify the local emergency number and save it in Settings',
        'Save a trusted contact with their country code',
        'Check your travel documents and insurance',
        'Save accommodation details for offline use',
        'Share your itinerary with someone you trust',
        ...(toggles.nightlife ? ['Plan transport back to your accommodation'] : []),
        ...(toggles.nature ? ['Check local weather and trail guidance'] : []),
      ].map(task => ({ id: uniqueId(), task, completed: false })),
    };
    addTrip(newTrip);
    if (router.canGoBack()) router.back();
    else router.replace('/screens/Trips');
  };

  return (
    <Screen scrollable contentStyle={styles.content}>
      <Text style={styles.intro}>Add a destination and dates to create your trip checklist.</Text>

      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Where and when</Text>
        <View style={styles.field}>
          <Text style={styles.label}>Destination city</Text>
          <TextInput
            accessibilityLabel="Destination city"
            autoCapitalize="words"
            style={styles.input}
            placeholder="e.g. Paris"
            placeholderTextColor={Theme.colors.subtleText}
            value={city}
            onChangeText={setCity}
          />
        </View>
        <View style={styles.dates}>
          {[
            { label: 'Start date', value: startDate, update: setStartDate },
            { label: 'End date', value: endDate, update: setEndDate },
          ].map(({ label, value, update }) => (
            <View key={label} style={[styles.field, styles.dateField]}>
              <Text style={styles.label}>{label}</Text>
              <TextInput
                accessibilityLabel={label}
                accessibilityHint="Year, month, day"
                autoCorrect={false}
                style={styles.input}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={Theme.colors.subtleText}
                value={value}
                onChangeText={update}
              />
            </View>
          ))}
        </View>
        {submitted && validationError && (
          <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{validationError}</Text>
        )}
      </Card>

      <Card style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>Interests</Text>
        <Text style={styles.copy}>Optional. Some interests add preparation tasks.</Text>
        <View style={styles.chips}>
          {interests.map(({ key, label, icon }) => {
            const selected = toggles[key];
            const color = selected ? Theme.colors.primaryDark : Theme.colors.text;
            return (
              <Pressable
                key={key}
                accessibilityRole="checkbox"
                accessibilityLabel={label}
                accessibilityState={{ checked: selected }}
                onPress={() => setToggles(previous => ({ ...previous, [key]: !previous[key] }))}
                style={({ pressed }) => [styles.chip, selected && styles.selectedChip, pressed && styles.pressed]}
              >
                <Ionicons name={selected ? 'checkmark-circle' : icon} size={19} color={color} />
                <Text style={[styles.label, { color }]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <AppButton title="Save trip" onPress={handleSave} />
    </Screen>
  );
};

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  intro: { paddingTop: 14, color: Theme.colors.subtleText, fontSize: 15, lineHeight: 23 },
  card: { gap: 14 },
  heading: { color: Theme.colors.text, fontSize: 20, fontWeight: '700', letterSpacing: -0.4 },
  field: { gap: 7 },
  label: { color: Theme.colors.text, fontSize: 14, fontWeight: '600' },
  input: {
    minHeight: 52,
    backgroundColor: Theme.colors.background,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 15,
    color: Theme.colors.text,
  },
  dates: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  dateField: { flexGrow: 1, flexBasis: 122 },
  error: { color: Theme.colors.emergencyDark, fontSize: 14, lineHeight: 21 },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 21 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  chip: {
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Theme.colors.border,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  selectedChip: { backgroundColor: '#EAF0E5', borderColor: Theme.colors.primary },
  pressed: { opacity: 0.7 },
});

export default PlanTripScreen;
