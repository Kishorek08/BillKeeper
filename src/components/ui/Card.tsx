import React from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING } from '@/theme/tokens';

export type CardVariant = 'default' | 'muted' | 'elevated';

interface CardProps {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  padded?: boolean;
  variant?: CardVariant;
  testID?: string;
}

export function Card({
  children,
  style,
  onPress,
  onLongPress,
  accessibilityLabel,
  padded = true,
  variant = 'default',
  testID,
}: CardProps) {
  const { colors, isDark } = useTheme();
  const backgroundColor =
    variant === 'muted'
      ? colors.surfaceMuted
      : variant === 'elevated'
        ? colors.surfaceElevated
        : colors.surface;

  const cardStyle: StyleProp<ViewStyle> = [
    styles.card,
    {
      backgroundColor,
      borderColor: colors.border,
      shadowColor: colors.shadow,
    },
    padded ? styles.padded : undefined,
    isDark || variant === 'muted' ? styles.flatShadow : undefined,
    style,
  ];

  if (onPress || onLongPress) {
    return (
      <Pressable
        testID={testID}
        onPress={onPress}
        onLongPress={onLongPress}
        delayLongPress={360}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        style={({ pressed }) => [...cardStyle, pressed && styles.pressed]}
      >
        {children}
      </Pressable>
    );
  }

  return (
    <View testID={testID} style={cardStyle}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 2,
  },
  padded: {
    padding: SPACING.lg,
  },
  flatShadow: {
    elevation: 0,
    shadowOpacity: 0,
  },
  pressed: {
    opacity: 0.92,
    transform: [{ scale: 0.99 }],
  },
});
