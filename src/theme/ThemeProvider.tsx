import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import { DARK_COLORS, LIGHT_COLORS, ThemeColors } from './tokens';
import { useSettingsStore } from '@/store/settingsStore';

interface ThemeContextValue {
  colors: ThemeColors;
  isDark: boolean;
}

const ThemeContext = createContext<ThemeContextValue>({
  colors: LIGHT_COLORS,
  isDark: false,
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const themeMode = useSettingsStore((s) => s.preferences.themeMode);

  const value = useMemo<ThemeContextValue>(() => {
    const isDark =
      themeMode === 'dark' || (themeMode === 'system' && systemScheme === 'dark');
    return {
      isDark,
      colors: isDark ? DARK_COLORS : LIGHT_COLORS,
    };
  }, [themeMode, systemScheme]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
