import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export interface SegmentedOption<T extends string> {
  key: T;
  label: string;
  count?: number;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  scrollable?: boolean;
  style?: ViewStyle;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  scrollable = false,
  style,
}: SegmentedControlProps<T>) {
  const { colors, isDark } = useTheme();

  const items = options.map((opt) => {
    const selected = opt.key === value;
    return (
      <Pressable
        key={opt.key}
        onPress={() => onChange(opt.key)}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        style={({ pressed }) => [
          styles.item,
          !scrollable && styles.flexItem,
          selected && [
            styles.activeItem,
            {
              backgroundColor: isDark ? colors.surfaceElevated : colors.surface,
              shadowColor: colors.shadow,
              borderColor: isDark ? colors.borderStrong : 'rgba(0,0,0,0.05)',
            },
          ],
          pressed && !selected && { opacity: 0.72 },
        ]}
      >
        <Text
          style={[
            styles.label,
            {
              color: selected ? colors.primary : colors.textSecondary,
              fontWeight: selected ? '700' : '600',
            },
          ]}
          numberOfLines={1}
        >
          {opt.label}
        </Text>
        {opt.count !== undefined ? (
          <View
            style={[
              styles.countPill,
              {
                backgroundColor: selected ? colors.primarySoft : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.countText,
                { color: selected ? colors.primary : colors.textSecondary },
              ]}
            >
              {opt.count}
            </Text>
          </View>
        ) : null}
      </Pressable>
    );
  });

  if (scrollable) {
    return (
      <View
        style={[
          styles.track,
          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
          style,
        ]}
      >
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scrollRow}
        >
          {items}
        </ScrollView>
      </View>
    );
  }

  return (
    <View
      style={[
        styles.track,
        styles.row,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
        style,
      ]}
    >
      {items}
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.sm,
    gap: 6,
  },
  flexItem: {
    flex: 1,
  },
  activeItem: {
    borderWidth: 1,
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    elevation: 1,
  },
  label: {
    fontSize: 13,
  },
  countPill: {
    minWidth: 20,
    height: 18,
    borderRadius: RADII.full,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countText: {
    ...TYPOGRAPHY.small,
    fontSize: 10,
  },
});
