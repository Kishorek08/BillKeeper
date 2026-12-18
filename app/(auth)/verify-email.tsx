import React, { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import { resendVerificationEmail } from '@/services/firebase/authService';
import { useAuthStore } from '@/store/authStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function VerifyEmailScreen() {
  const { colors } = useTheme();
  const { user, refreshVerification, logout } = useAuthStore();
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheckVerified = async () => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const verified = await refreshVerification();
      if (verified) {
        router.replace('/(tabs)');
      } else {
        setStatusMessage('Email is not verified yet. Please click the link sent to your inbox.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to check status.');
    } finally {
      setBusy(false);
    }
  };

  const handleResend = async () => {
    setBusy(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await resendVerificationEmail();
      setStatusMessage('Verification email sent again. Check your inbox and spam folder.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not resend email.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={['top', 'bottom']} contentContainerStyle={styles.container}>
      <View style={styles.center}>
        <View style={[styles.iconCircle, { backgroundColor: colors.primarySoft }]}>
          <Ionicons name="mail-unread-outline" size={44} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>Verify your email</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          We sent a verification link to{' '}
          <Text style={{ fontWeight: '700', color: colors.text }}>{user?.email ?? 'your email'}</Text>.
          Verify your address to protect and sync your vault.
        </Text>

        {statusMessage ? (
          <Card style={[styles.feedback, { backgroundColor: colors.infoSoft, borderColor: colors.info }]}>
            <Text style={[styles.feedbackText, { color: colors.info }]}>{statusMessage}</Text>
          </Card>
        ) : null}

        {errorMessage ? (
          <Card style={[styles.feedback, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
            <Text style={[styles.feedbackText, { color: colors.danger }]}>{errorMessage}</Text>
          </Card>
        ) : null}
      </View>

      <View style={styles.actions}>
        <Button
          title="I have verified my email"
          onPress={() => void handleCheckVerified()}
          loading={busy}
        />
        <Button
          title="Resend verification email"
          variant="outline"
          onPress={() => void handleResend()}
          disabled={busy}
        />
        <Button
          title="Continue to app for now"
          variant="ghost"
          onPress={() => router.replace('/(tabs)')}
          disabled={busy}
        />
        <Button
          title="Sign out"
          variant="ghost"
          onPress={() => void logout().then(() => router.replace('/(auth)/login'))}
          disabled={busy}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    paddingVertical: SPACING.xxl,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  title: {
    ...TYPOGRAPHY.display,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    maxWidth: 320,
    lineHeight: 22,
  },
  feedback: {
    marginTop: SPACING.lg,
    width: '100%',
    padding: SPACING.md,
  },
  feedbackText: {
    ...TYPOGRAPHY.captionMedium,
    textAlign: 'center',
  },
  actions: {
    gap: SPACING.sm,
  },
});
