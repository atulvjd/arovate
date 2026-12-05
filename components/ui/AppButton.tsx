// UI Revamp - New AppButton component
import React from 'react';
import { TouchableOpacity, Text, StyleSheet, ViewStyle, TextStyle, View, StyleProp, ActivityIndicator } from 'react-native';
import { Theme } from '@/constants/theme';

type Variant = 'primary' | 'secondary' | 'ghost';

interface AppButtonProps {
  title: string;
  onPress: () => void;
  variant?: Variant;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
  loading?: boolean;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
}

const AppButton: React.FC<AppButtonProps> = ({
  title,
  onPress,
  disabled = false,
  loading = false,
  variant = 'primary',
  style,
  textStyle,
  icon,
  iconPosition = 'left',
  fullWidth = false,
}) => {
  const iconElement = icon ? <View style={styles.iconSlot}>{icon}</View> : null;
  return (
    <TouchableOpacity activeOpacity={0.76} accessibilityRole="button" accessibilityState={{ disabled: disabled || loading, busy: loading }} disabled={disabled || loading} style={[styles.button, styles[variant], fullWidth && styles.fullWidth, style, (disabled || loading) && { opacity: 0.5 }]} onPress={onPress}>
      {loading ? <ActivityIndicator color={variant === 'ghost' ? Theme.colors.primary : Theme.colors.white} /> : null}
      {iconPosition === 'left' ? iconElement : null}
      <Text style={[styles.text, styles[`${variant}Text`], textStyle]}>{title}</Text>
      {iconPosition === 'right' ? iconElement : null}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    paddingVertical: 13,
    paddingHorizontal: Theme.spacing.lg,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: Theme.spacing.xs,
  },
  fullWidth: {
    width: '100%',
  },
  text: {
    fontSize: Theme.font.size.md,
    fontFamily: Theme.font.family.sansBold,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'center',
  },
  primary: {
    backgroundColor: Theme.colors.primary,
  },
  primaryText: {
    color: Theme.colors.white,
  },
  secondary: {
    backgroundColor: Theme.colors.secondary,
  },
  secondaryText: {
    color: Theme.colors.white,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(15,23,42,0.12)',
  },
  ghostText: {
    color: Theme.colors.primary,
  },
  iconSlot: {
    justifyContent: 'center',
    alignItems: 'center',
  },
});

export default AppButton;
