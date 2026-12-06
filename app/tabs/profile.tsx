import { useRouter } from 'expo-router';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import ActionRow from '../../components/ui/ActionRow';
import Card from '../../components/ui/Card';
import Screen from '../../components/ui/Screen';
import { TAB_BAR_OVERLAY_HEIGHT } from '../../constants/layout';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';

export default function ProfileScreen() {
  const router = useRouter();
  const name = useAppStore(state => state.userProfile.name).trim();

  return (
    <Screen scrollable footerInset={TAB_BAR_OVERLAY_HEIGHT} contentStyle={styles.content}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Profile</Text>
        {!!name && <Text style={styles.name}>{name}</Text>}
      </View>
      <Card style={styles.menu}>
        <ActionRow title="Personal and medical details" icon="person-outline" onPress={() => router.push('/screens/UserProfile')} />
        <ActionRow title="Trusted contacts" icon="people-outline" onPress={() => router.push('/screens/ManageContacts')} />
        <ActionRow title="Private incident reports" icon="document-text-outline" last onPress={() => router.push('/screens/Reports')} />
      </Card>
      <Card style={styles.menu}>
        <ActionRow title="Settings" detail="Emergency number, permissions, and data" icon="options-outline" onPress={() => router.push('/screens/Settings')} />
        <ActionRow title="Account and backup" icon="cloud-outline" last onPress={() => router.push('/screens/Account')} />
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: 20, gap: 16 },
  header: { paddingTop: 16, gap: 5 },
  title: { color: Theme.colors.text, fontSize: 30, fontWeight: '700', letterSpacing: -1 },
  name: { fontSize: 15, color: Theme.colors.subtleText },
  menu: { padding: 0, overflow: 'hidden' },
});
