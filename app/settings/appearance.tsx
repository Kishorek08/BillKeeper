import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ThemeMode } from '@/types/models';

const OPTIONS: Array<{
  mode: ThemeMode;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  swatches: [string, string, string];
}> = [
  {
    mode: 'system',
    title: 'System Default',
    description: 'Automatically follow your Android Light or Dark theme.',
    icon: 'phone-portrait-outline',
    swatches: ['#F6F8FC', '#071022', '#0052CC'],
  },
  {
    mode: 'light',
    title: 'Light Mode',
    description: 'Clean alabaster canvas (#F6F8FC) with Royal Cobalt Blue accents.',
    icon: 'sunny-outline',
    swatches: ['#F6F8FC', '#FFFFFF', '#0052CC'],
  },
  {
    mode: 'dark',
    title: 'Dark Mode',
    description: 'Deep Midnight Navy studio (#071022) with luminous Cobalt & Teal accents.',
    icon: 'moon-outline',
    swatches: ['#071022', '#0F1C36', '#3B82F6'],
  },
];

export default function AppearanceSettingsScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const themeMode = useSettingsStore((s) => s.preferences.themeMode);
  const setThemeMode = useSettingsStore((s) => s.setThemeMode);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Appearance</Text>
        <View style={{ width: 24 }} />
      </View>

      <View style={styles.list}>
        {OPTIONS.map((opt) => {
          const selected = themeMode === opt.mode;
          return (
            <Card
              key={opt.mode}
              onPress={() => void setThemeMode(opt.mode, user?.uid)}
              style={[
                styles.card,
                selected && { borderColor: colors.primary, borderWidth: 2 },
              ]}
            >
              <View style={styles.row}>
                <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name={opt.icon} size={22} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.optTitle, { color: colors.text }]}>{opt.title}</Text>
                  <Text style={[styles.optDesc, { color: colors.textSecondary }]}>
                    {opt.description}
                  </Text>
                  <View style={styles.swatchRow}>
                    {opt.swatches.map((hex, i) => (
                      <View
                        key={`${opt.mode}-${i}`}
                        style={[
                          styles.swatchDot,
                          { backgroundColor: hex, borderColor: colors.borderStrong },
                        ]}
                      />
                    ))}
                  </View>
                </View>
                {selected ? (
                  <Ionicons name="checkmark-circle" size={24} color={colors.primary} />
                ) : null}
              </View>
            </Card>
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  list: {
    gap: SPACING.md,
  },
  card: {
    padding: SPACING.lg,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optTitle: {
    ...TYPOGRAPHY.h3,
  },
  optDesc: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  swatchRow: {
    flexDirection: 'row',
    gap: 6,
    marginTop: SPACING.sm,
  },
  swatchDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1,
  },
});
