import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SyncState } from '@/types/models';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

interface SyncStatusPillProps {
  syncState: SyncState;
}

export function SyncStatusPill({ syncState }: SyncStatusPillProps) {
  const { colors } = useTheme();

  const config: Record<
    SyncState,
    { label: string; icon: keyof typeof Ionicons.glyphMap; bg: string; fg: string }
  > = {
    synced: {
      label: 'Synced',
      icon: 'cloud-done-outline',
      bg: colors.secondarySoft,
      fg: colors.secondary,
    },
    pending: {
      label: 'Pending sync',
      icon: 'cloud-upload-outline',
      bg: colors.warningSoft,
      fg: colors.warning,
    },
    offline: {
      label: 'Offline mode',
      icon: 'cloud-offline-outline',
      bg: colors.surfaceMuted,
      fg: colors.textSecondary,
    },
    error: {
      label: 'Sync failed',
      icon: 'alert-circle-outline',
      bg: colors.dangerSoft,
      fg: colors.danger,
    },
  };

  const item = config[syncState];

  return (
    <View style={[styles.pill, { backgroundColor: item.bg }]}>
      <Ionicons name={item.icon} size={14} color={item.fg} />
      <Text style={[styles.text, { color: item.fg }]}>{item.label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  text: {
    ...TYPOGRAPHY.small,
  },
});
