import { useRouter } from 'expo-router';
import React from 'react';
import { Alert, Linking, Platform, StyleSheet, Text } from 'react-native';
import ActionRow from '../../components/ui/ActionRow';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { Theme } from '../../constants/theme';
import { errorMessage } from '../../src/lib/api';
import { IPHONE_SOS_GUIDE } from '../../src/lib/emergency-dialing';
import { openDirections } from '../../src/lib/safety-actions';

export default function HelpScreen() {
  const router = useRouter();
  const open = (action: () => Promise<unknown>) => {
    void action().catch(error => Alert.alert('Could not open', errorMessage(error)));
  };
  return (
    <Screen scrollable footerInset={TAB_BAR_OVERLAY_HEIGHT} contentStyle={styles.content}>
      <Text accessibilityRole="header" style={styles.title}>Help</Text>
      <Card style={styles.menu}>
        <ActionRow title="Emergency help" icon="shield-outline" onPress={() => router.push('/tabs/emergency')} />
        <ActionRow title="Find a hospital" detail="Open in Maps" icon="medkit-outline" onPress={() => open(() => openDirections('hospital'))} />
        <ActionRow title="Find a police station" detail="Open in Maps" icon="navigate-outline" last onPress={() => open(() => openDirections('police station'))} />
      </Card>
      <Card style={styles.menu}>
        <ActionRow title="Practice a journey alert" icon="play-circle-outline" onPress={() => router.push('/screens/Practice')} />
        <ActionRow title="Set your emergency number" icon="call-outline" onPress={() => router.push('/screens/Settings')} />
        <ActionRow title="iPhone Emergency SOS guide" detail={Platform.OS === 'ios' ? 'On the passcode screen, tap Emergency to dial the local number' : undefined} icon="open-outline" onPress={() => open(() => Linking.openURL(IPHONE_SOS_GUIDE))} />
        <ActionRow title="App support and troubleshooting" icon="help-circle-outline" onPress={() => router.push('/screens/Support')} />
        <ActionRow title="Privacy and your data" icon="lock-closed-outline" last onPress={() => router.push('/screens/Privacy')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  title: { paddingTop: 16, color: Theme.colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  menu: { padding: 0, overflow: 'hidden' },
});
