import React, { useEffect, useState } from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Keyboard, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Theme } from '../../constants/theme';
import { useAppStore } from '../../src/store/use-app-store';

type TabBarProps = Parameters<NonNullable<React.ComponentProps<typeof Tabs>['tabBar']>>[0];
const icons = { home: 'grid-outline', risk: 'map-outline', emergency: 'shield-outline', help: 'chatbubble-ellipses-outline', profile: 'person-outline' } as const;
function TabBar({ state, descriptors, emitter, navigateToTab }: TabBarProps) {
  const insets = useSafeAreaInsets();
  const sosActive = useAppStore(s => s.sosActive);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  if (keyboardVisible) return null;
  return <View style={[styles.container, { bottom: Math.max(insets.bottom, 12) }]}>
    <View style={styles.dock}>{state.routes.map((route, index) => {
      const selected = state.index === index;
      const emergency = route.name === 'emergency';
      const color = emergency ? Theme.colors.emergency : selected ? Theme.colors.primary : Theme.colors.subtleText;
      return <TouchableOpacity key={route.key} activeOpacity={0.7} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={emergency && sosActive ? 'SOS active' : descriptors[route.key].options.title || route.name} style={[styles.tab, selected && styles.selected, emergency && styles.emergency, emergency && selected && styles.emergencySelected]} onPress={() => {
        const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
        if (!selected && !event.defaultPrevented) navigateToTab(route.key);
      }} onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}>
        <Ionicons name={emergency && sosActive ? 'alert-circle' : icons[route.name as keyof typeof icons] || 'ellipse-outline'} size={22} color={color} />
        <Text style={[styles.label, { color }, selected && styles.selectedLabel]}>{emergency && sosActive ? 'Active' : descriptors[route.key].options.title}</Text>
      </TouchableOpacity>;
    })}</View>
  </View>;
}
export default function TabLayout() {
  return <Tabs tabBar={props => <TabBar {...props} />} screenOptions={{ headerShown: false, tabBarHideOnKeyboard: true }}>
    <Tabs.Screen name="home" options={{ title: 'Home' }} />
    <Tabs.Screen name="risk" options={{ title: 'Map' }} />
    <Tabs.Screen name="emergency" options={{ title: 'SOS' }} />
    <Tabs.Screen name="help" options={{ title: 'Help' }} />
    <Tabs.Screen name="profile" options={{ title: 'Profile' }} />
  </Tabs>;
}
const styles = StyleSheet.create({
  container: { position: 'absolute', left: 18, right: 18 },
  dock: { backgroundColor: '#FFFFFF', padding: 7, borderRadius: 25, flexDirection: 'row', gap: 4, borderWidth: 1, borderColor: '#E1E6DD', shadowColor: '#203B30', shadowOffset: { width: 0, height: 7 }, shadowOpacity: 0.1, shadowRadius: 20, elevation: 8 },
  tab: { flex: 1, minHeight: 57, borderRadius: 18, justifyContent: 'center', alignItems: 'center', gap: 4 }, selected: { backgroundColor: '#EAF0E5' }, emergency: { backgroundColor: '#FCF1EC' }, emergencySelected: { backgroundColor: '#F8DED6' }, label: { fontSize: 10, fontWeight: '500' }, selectedLabel: { fontWeight: '700' },
});
