import React from 'react';
import { View, StyleSheet, ViewStyle, ScrollView, StyleProp } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHeaderHeight } from 'expo-router/build/react-navigation/elements';
import { Theme } from '../../constants/theme';

type ScreenProps = {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  scrollable?: boolean;
  footerInset?: number;
};

export default function Screen({ children, style, contentStyle, scrollable = false, footerInset = 0 }: ScreenProps) {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const content = [styles.content, { paddingTop: headerHeight > 0 ? 0 : insets.top, paddingBottom: footerInset + insets.bottom }, contentStyle];
  return <View style={[styles.container, style]}>
    {scrollable ? <ScrollView contentContainerStyle={content} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={[...content, { flex: 1 }]}>{children}</View>}
  </View>;
}
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Theme.colors.background },
  content: { flexGrow: 1 },
});
