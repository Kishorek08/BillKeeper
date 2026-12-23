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
  primarySoft: 'rgba(59, 130, 246, 0.16)',
  secondary: '#10A37F',
  secondarySoft: 'rgba(16, 163, 127, 0.16)',
  warning: '#F59E0B',
  warningSoft: 'rgba(245, 158, 11, 0.16)',
  danger: '#EF4444',
  dangerSoft: 'rgba(239, 68, 68, 0.16)',
  info: '#38BDF8',
  infoSoft: 'rgba(56, 189, 248, 0.16)',
  background: '#0D0D0D',
  surface: '#171717',
  surfaceElevated: '#212121',
  surfaceMuted: '#121212',
  heroCard: '#171717',
  heroCardBorder: '#2F2F2F',
  heroText: '#ECECEC',
  heroSubtext: 'rgba(236, 236, 236, 0.72)',
  text: '#ECECEC',
  textSecondary: '#B4B4B4',
  textMuted: '#8E8E8E',
  border: '#262626',
  borderStrong: '#383838',
  shadow: 'rgba(0, 0, 0, 0.45)',
  tabBar: '#121212',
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
