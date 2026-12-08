import React, { useState } from 'react';
import { StyleSheet, Text } from 'react-native';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';

const steps = [
  { title: 'Journey scheduled', detail: 'Example destination at 7:00 PM. You have until 7:10 PM to confirm arrival or extend the time.' },
  { title: 'Are you okay?', detail: 'When the reminder appears, open the app and confirm your arrival, extend the deadline, or open emergency help.' },
  { title: 'Missed-arrival alert', detail: 'The server attempts to text your chosen contact with your name, expected stop, and cab details.' },
  { title: 'Contact acknowledged', detail: 'Your contact opened the link and confirmed they will follow up. The app displays the acknowledgement. You still need to confirm that you are safe.' },
];

export default function PracticeScreen() {
  const [step, setStep] = useState(0);
  const selected = steps[step];
  return (
    <Screen scrollable contentStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Practice journey</Text>
      <Text style={styles.copy}>This is a simulation. Buttons here change only this practice screen. You can explore the steps without calling anyone or sending messages.</Text>
      <Card style={styles.card}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.heading}>{selected.title}</Text>
        <Text style={styles.copy}>{selected.detail}</Text>
        {step < steps.length - 1 && <AppButton title="Simulate next step" onPress={() => setStep(previous => previous + 1)} />}
        <AppButton title="Restart practice" variant="ghost" onPress={() => setStep(0)} />
      </Card>
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 18 },
  title: { color: Theme.colors.text, fontSize: 28, fontWeight: '700' },
  heading: { color: Theme.colors.text, fontSize: 20, fontWeight: '600' },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 22 },
  card: { gap: 16 },
});
