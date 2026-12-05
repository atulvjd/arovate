// Enhanced Safety Theme - Tourist Safety App for India
import { Platform } from 'react-native';

const COLORS = {
  // Primary - Trust & Safety
  primary: '#145A52', // Deep blue - trust, safety
  primaryLight: '#39877C',
  primaryDark: '#103F3A',
  
  // Secondary - Calm & Support  
  secondary: '#27776B', // Teal - calm, supportive
  secondaryLight: '#51A495',
  secondaryDark: '#195E54',
  
  // Accent
  accent: '#C77846', // Indigo
  
  // Emergency Colors
  emergency: '#C64437', // Bright red for SOS
  emergencyLight: '#DE6657',
  emergencyDark: '#A63229',
  emergencyBg: '#FCEDE8',
  
  // Warning
  warning: '#F59E0B',
  warningLight: '#FBBF24',
  warningDark: '#D97706',
  warningBg: '#FEF3C7',
  
  // Success/Safe
  success: '#059669',
  successLight: '#10B981',
  successDark: '#047857',
  successBg: '#D1FAE5',
  
  // Risk Zone Colors
  riskCritical: '#C64437',
  riskHigh: '#EA580C',
  riskMedium: '#F59E0B',
  riskLow: '#22C55E',
  
  // Backgrounds
  background: '#F7F6F2',
  backgroundSecondary: '#EFEFE9',
  card: '#FFFFFF',
  cardElevated: '#FFFFFF',
  
  // Text
  text: '#1C302D',
  textSecondary: '#52655F',
  subtleText: '#63756E',
  mutedText: '#798981',
  
  // Neutrals
  white: '#FFFFFF',
  black: '#1C302D',
  lightGray: '#E0E5DD',
  mediumGray: '#CDD7CE',
  darkGray: '#3D534A',
  
  // Borders
  border: '#E0E5DD',
  borderLight: '#EFEFE9',
  borderDark: '#CDD7CE',
  
  // Legacy compatibility
  danger: '#C64437',
  riskLowLegacy: '#FFD700',
  riskMediumLegacy: '#FFA500',
  riskHighLegacy: '#FF4500',
};

const FONT_FAMILY = {
  sans: Platform.select({
    ios: 'System',
    android: 'Roboto',
    default: 'sans-serif',
  }),
  sansBold: Platform.select({
    ios: 'System',
    android: 'Roboto',
    default: 'sans-serif',
  }),
  mono: Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }),
};

const FONT_SIZE = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  '2xl': 28,
  '3xl': 34,
};

const FONT_WEIGHT = {
  light: '300' as const,
  regular: '400' as const,
  medium: '500' as const,
  semibold: '600' as const,
  bold: '700' as const,
};

const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  '2xl': 48,
};

const BORDER_RADIUS = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  full: 9999,
};

const SHADOWS = {
  sm: {
    shadowColor: '#1C302D',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.025,
    shadowRadius: 2,
    elevation: 1,
  },
  md: {
    shadowColor: '#1C302D',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 3,
  },
  lg: {
    shadowColor: '#1C302D',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.07,
    shadowRadius: 8,
    elevation: 5,
  },
  xl: {
    shadowColor: '#1C302D',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.15,
    shadowRadius: 16,
    elevation: 8,
  },
  emergency: {
    shadowColor: '#C64437',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 8,
  },
};

export const Theme = {
  colors: COLORS,
  font: {
    family: FONT_FAMILY,
    size: FONT_SIZE,
    weight: FONT_WEIGHT,
  },
  spacing: SPACING,
  radius: BORDER_RADIUS,
  shadows: SHADOWS,
};

export const Colors = {
  light: COLORS,
  dark: COLORS,
};
