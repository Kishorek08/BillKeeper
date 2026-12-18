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
  primary: '#D97757',
  primaryDark: '#C05F40',
  primarySoft: '#FBECE6',
  secondary: '#2E7D60',
  secondarySoft: '#E8F5EF',
  warning: '#C97A2B',
  warningSoft: '#FDF3E6',
  danger: '#C84B4B',
  dangerSoft: '#FCECEC',
  info: '#3A769E',
  infoSoft: '#EBF4F9',
  background: '#FAF9F5',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFDF9',
  surfaceMuted: '#F2EFE7',
  heroCard: '#262421',
  heroCardBorder: '#3A3631',
  heroText: '#FAF9F5',
  heroSubtext: 'rgba(250, 249, 245, 0.74)',
  text: '#1D1B18',
  textSecondary: '#59554D',
  textMuted: '#857F74',
  border: '#E7E3D9',
  borderStrong: '#D4CEC1',
  shadow: 'rgba(29, 27, 24, 0.06)',
  tabBar: '#FAF9F5',
  onPrimary: '#FFFFFF',
  statusBarStyle: 'dark',
};

export const DARK_COLORS: ThemeColors = {
  primary: '#E08667',
  primaryDark: '#C96D4E',
  primarySoft: '#3B251D',
  secondary: '#47A885',
  secondarySoft: '#163328',
  warning: '#E69B47',
  warningSoft: '#3A2814',
  danger: '#E06C6C',
  dangerSoft: '#3D1C1C',
  info: '#63A4CE',
  infoSoft: '#18303F',
  background: '#191816',
  surface: '#242320',
  surfaceElevated: '#2D2B27',
  surfaceMuted: '#1F1E1B',
  heroCard: '#2B2925',
  heroCardBorder: '#3D3A34',
  heroText: '#F3F1EB',
  heroSubtext: 'rgba(243, 241, 235, 0.72)',
  text: '#F3F1EB',
  textSecondary: '#C3BEB4',
  textMuted: '#8D877D',
  border: '#36332E',
  borderStrong: '#4A463F',
  shadow: 'rgba(0, 0, 0, 0.30)',
  tabBar: '#1E1D1A',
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
  xl: 24,
  full: 9999,
} as const;

export const TYPOGRAPHY = {
  display: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34, letterSpacing: -0.5 },
  h1: { fontSize: 23, fontWeight: '700' as const, lineHeight: 29, letterSpacing: -0.35 },
  h2: { fontSize: 18, fontWeight: '700' as const, lineHeight: 24, letterSpacing: -0.2 },
  h3: { fontSize: 16, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '400' as const, lineHeight: 22 },
  bodyMedium: { fontSize: 15, fontWeight: '500' as const, lineHeight: 22 },
  caption: { fontSize: 13, fontWeight: '400' as const, lineHeight: 18 },
  captionMedium: { fontSize: 13, fontWeight: '600' as const, lineHeight: 18 },
  small: { fontSize: 11, fontWeight: '600' as const, lineHeight: 15 },
} as const;
