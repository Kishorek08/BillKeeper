import React from 'react';
import { Image, StyleSheet, type ImageStyle, type StyleProp } from 'react-native';

const MARK_LIGHT = require('../../../assets/brand-mark.png');
const MARK_DARK = require('../../../assets/brand-mark-dark.png');
const WORDMARK = require('../../../assets/brand-wordmark.png');

interface BrandLogoProps {
  variant?: 'mark' | 'mark-dark' | 'wordmark';
  size?: number;
  style?: StyleProp<ImageStyle>;
}

export function BrandLogo({
  variant = 'mark',
  size = 48,
  style,
}: BrandLogoProps) {
  if (variant === 'wordmark') {
    const width = Math.round(size * 3);
    return (
      <Image
        source={WORDMARK}
        style={[styles.base, { width, height: size }, style]}
        resizeMode="contain"
        accessibilityLabel="BillKeeper logo"
      />
    );
  }

  return (
    <Image
      source={variant === 'mark-dark' ? MARK_DARK : MARK_LIGHT}
      style={[styles.base, { width: size, height: size }, style]}
      resizeMode="contain"
      accessibilityLabel="BillKeeper mark"
    />
  );
}

const styles = StyleSheet.create({
  base: {
    alignSelf: 'center',
  },
});
