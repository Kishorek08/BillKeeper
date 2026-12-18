import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WarrantyStatus } from '@/types/models';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, TYPOGRAPHY } from '@/theme/tokens';

interface WarrantyProgressBarProps {
  status: WarrantyStatus;
  progressRatio: number; // 0..1 elapsed
  remainingLabel: string;
}

export function WarrantyProgressBar({
  status,
  progressRatio,
  remainingLabel,
}: WarrantyProgressBarProps) {
  const { colors } = useTheme();

  const barColor =
    status === 'active'
      ? colors.secondary
      : status === 'expiring_soon'
        ? colors.warning
        : status === 'expired'
          ? colors.danger
          : status === 'lifetime'
            ? colors.primary
            : colors.textMuted;

  const pct =
    status === 'lifetime'
      ? 100
      : status === 'none'
        ? 0
        : Math.round(Math.min(1, Math.max(0, progressRatio)) * 100);

  return (
    <View style={styles.wrap}>
      <View style={styles.header}>
        <Text style={[styles.label, { color: colors.textSecondary }]}>Warranty timeline</Text>
        <Text style={[styles.value, { color: barColor }]}>{remainingLabel}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
        <View
          style={[
            styles.fill,
            {
              width: `${pct}%`,
              backgroundColor: barColor,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 6,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    ...TYPOGRAPHY.small,
  },
  value: {
    ...TYPOGRAPHY.captionMedium,
  },
  track: {
    height: 7,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: RADII.full,
  },
});
