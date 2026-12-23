export interface ThemeColors {
  primary: string;
  primaryDark: string;
  primarySoft: string;
  secondary: string;
  secondarySoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  heroCard: string;
  heroCardBorder: string;
  heroText: string;
  heroSubtext: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderStrong: string;
  shadow: string;
  tabBar: string;
  onPrimary: string;
  statusBarStyle: 'light' | 'dark';
}

export const LIGHT_COLORS: ThemeColors = {
  primary: '#0052CC',
  primaryDark: '#003E9E',
  primarySoft: '#E8F1FF',
  secondary: '#00997A',
  secondarySoft: '#E6F7F3',
  warning: '#D97706',
  warningSoft: '#FEF3C7',
  danger: '#DC2626',
  dangerSoft: '#FEE2E2',
  info: '#0284C7',
  infoSoft: '#E0F2FE',
  background: '#F6F8FC',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#EEF2F8',
  heroCard: '#071738',
  heroCardBorder: '#132B5E',
  heroText: '#F8FAFC',
  heroSubtext: 'rgba(248, 250, 252, 0.76)',
  text: '#0A162E',
  textSecondary: '#475569',
  textMuted: '#64748B',
  border: '#E2E8F0',
  borderStrong: '#CBD5E1',
  shadow: 'rgba(7, 23, 56, 0.06)',
  tabBar: '#FFFFFF',
  onPrimary: '#FFFFFF',
  statusBarStyle: 'dark',
};

export const DARK_COLORS: ThemeColors = {
  primary: '#3B82F6',
  primaryDark: '#2563EB',
  primarySoft: '#12274F',
  secondary: '#14B8A6',
  secondarySoft: '#0B3832',
  warning: '#F59E0B',
  warningSoft: '#451A03',
  danger: '#EF4444',
  dangerSoft: '#450A0A',
  info: '#38BDF8',
  infoSoft: '#0C4A6E',
  background: '#071022',
  surface: '#0F1C36',
  surfaceElevated: '#162647',
  surfaceMuted: '#0C162B',
  heroCard: '#0E1E3F',
  heroCardBorder: '#1E3566',
  heroText: '#F8FAFC',
  heroSubtext: 'rgba(248, 250, 252, 0.74)',
  text: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#94A3B8',
  border: '#1E2D4A',
  borderStrong: '#33486E',
  shadow: 'rgba(0, 0, 0, 0.35)',
  tabBar: '#0B162C',
  onPrimary: '#FFFFFF',
  statusBarStyle: 'light',
};

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const RADII = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 22,
  full: 9999,
} as const;

export const TYPOGRAPHY = {
  display: { fontSize: 26, fontWeight: '700' as const, lineHeight: 32, letterSpacing: -0.45 },
  h1: { fontSize: 22, fontWeight: '700' as const, lineHeight: 28, letterSpacing: -0.3 },
  h2: { fontSize: 18, fontWeight: '600' as const, lineHeight: 24, letterSpacing: -0.2 },
  h3: { fontSize: 15, fontWeight: '600' as const, lineHeight: 21 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyMedium: { fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  captionMedium: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  small: { fontSize: 11, fontWeight: '600' as const, lineHeight: 15 },
} as const;
