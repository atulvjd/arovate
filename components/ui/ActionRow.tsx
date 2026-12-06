import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Theme } from '../../constants/theme';

type Props = {
  title: string;
  detail?: string;
  icon: ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
  last?: boolean;
};

export default function ActionRow({ title, detail, icon, onPress, last }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      onPress={onPress}
      style={({ pressed }) => [styles.row, !last && styles.divider, pressed && styles.pressed]}
    >
      <View style={styles.icon}><Ionicons name={icon} size={21} color={Theme.colors.primary} /></View>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {!!detail && <Text style={styles.detail}>{detail}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={17} color={Theme.colors.subtleText} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 62, paddingHorizontal: 14, paddingVertical: 10 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: Theme.colors.border },
  pressed: { backgroundColor: Theme.colors.backgroundSecondary },
  icon: { alignItems: 'center', justifyContent: 'center', width: 38, height: 38, borderRadius: 13, backgroundColor: '#EAF0E5' },
  copy: { flex: 1, gap: 3 },
  title: { color: Theme.colors.text, fontSize: 16, fontWeight: '600' },
  detail: { color: Theme.colors.subtleText, fontSize: 13, lineHeight: 18 },
});
