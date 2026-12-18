import React, { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { APP_NAME, APP_TAGLINE } from '@/constants/config';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function SplashRoute() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const authInitialized = useAuthStore((s) => s.initialized);
  const hydrated = useSettingsStore((s) => s.hydrated);
  const onboardingCompleted = useSettingsStore((s) => s.preferences.onboardingCompleted);

  useEffect(() => {
    if (!authInitialized || !hydrated) return;

    if (!onboardingCompleted && !user) {
      router.replace('/(auth)/onboarding');
      return;
    }

    if (!user) {
      router.replace('/(auth)/login');
      return;
    }

    const usesPassword = user.providerIds.includes('password');
    if (usesPassword && !user.emailVerified) {
      router.replace('/(auth)/verify-email');
      return;
    }

    router.replace('/(tabs)');
  }, [authInitialized, hydrated, onboardingCompleted, user]);

  return (
    <View style={[styles.container, { backgroundColor: colors.primary }]}>
      <View style={styles.logoCard}>
        <Ionicons name="receipt" size={50} color={colors.primary} />
      </View>
      <Text style={styles.title}>{APP_NAME}</Text>
      <Text style={styles.tagline}>{APP_TAGLINE}</Text>
      <ActivityIndicator color="#FFFFFF" size="small" style={styles.spinner} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xxl,
  },
  logoCard: {
    width: 96,
    height: 96,
    borderRadius: RADII.xl,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#FFFFFF',
    marginBottom: SPACING.xs,
  },
  tagline: {
    ...TYPOGRAPHY.caption,
    color: 'rgba(255,255,255,0.88)',
    textAlign: 'center',
  },
  spinner: {
    marginTop: SPACING.xxxl,
  },
});
