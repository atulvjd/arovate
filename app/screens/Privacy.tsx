import { Alert, Linking, StyleSheet, Text } from 'react-native';
import { useRouter } from 'expo-router';
import privacy from '../../backend/content/privacy.json';
import AppButton from '../../components/ui/AppButton';
import { PRIVACY_URL, SUPPORT_URL } from '../../src/lib/support';
import { errorMessage } from '../../src/lib/api';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';

export default function PrivacyScreen() {
  const router = useRouter();
  return (
    <Screen scrollable contentStyle={styles.content}>
      {SUPPORT_URL && <AppButton title="Contact support" variant="ghost" onPress={() => {
        if (!SUPPORT_URL) return;
        void Linking.openURL(SUPPORT_URL).catch(error => Alert.alert('Could not open support', errorMessage(error)));
      }} />}
      {PRIVACY_URL && <AppButton title="Public privacy policy" variant="ghost" onPress={() => {
        if (!PRIVACY_URL) return;
        void Linking.openURL(PRIVACY_URL).catch(error => Alert.alert('Could not open policy', errorMessage(error)));
      }} />}
      <Text accessibilityRole="header" style={styles.heading}>{privacy.title}</Text>
      <Text style={styles.copy}>{privacy.intro}</Text>
      <AppButton title="Help and troubleshooting" variant="ghost" onPress={() => router.push('/screens/Support')} />
      {privacy.sections.map(section => <Card key={section.heading} style={styles.card}>
        <Text accessibilityRole="header" style={styles.heading}>{section.heading}</Text>
        {section.paragraphs.map(paragraph => <Text key={paragraph} style={styles.copy}>{paragraph}</Text>)}
      </Card>)}
    </Screen>
  );
}
const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  card: { gap: 12 },
  heading: { color: Theme.colors.text, fontSize: 19, fontWeight: '700' },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 22 },
});
