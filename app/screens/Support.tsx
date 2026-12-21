import { Alert, Linking, StyleSheet, Text } from 'react-native';
import help from '../../backend/content/support.json';
import AppButton from '../../components/ui/AppButton';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { Theme } from '../../constants/theme';
import { SUPPORT_URL } from '../../src/lib/support';
import { errorMessage } from '../../src/lib/api';

export default function SupportScreen() {
  return <Screen scrollable contentStyle={styles.content}>
    <Text accessibilityRole="header" style={styles.title}>{help.title}</Text>
    <Text style={styles.copy}>{help.intro}</Text>
    {SUPPORT_URL && <AppButton title="Open operator support page" variant="ghost" onPress={() => {
      if (SUPPORT_URL) void Linking.openURL(SUPPORT_URL).catch(error => Alert.alert('Could not open support', errorMessage(error)));
    }} />}
    {help.sections.map(section => <Card key={section.heading} style={styles.card}>
      <Text accessibilityRole="header" style={styles.heading}>{section.heading}</Text>
      {section.paragraphs.map(paragraph => <Text key={paragraph} style={styles.copy}>{paragraph}</Text>)}
    </Card>)}
  </Screen>;
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 }, card: { gap: 12 },
  title: { color: Theme.colors.text, fontSize: 26, fontWeight: '700' },
  heading: { color: Theme.colors.text, fontSize: 19, fontWeight: '700' },
  copy: { color: Theme.colors.subtleText, fontSize: 14, lineHeight: 22 },
});
