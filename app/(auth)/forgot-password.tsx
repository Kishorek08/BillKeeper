import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, Input, Screen } from '@/components/ui';
import {
  completePasswordReset,
  sendResetPasswordEmail,
} from '@/services/firebase/authService';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { forgotPasswordSchema } from '@/validation/schemas';

type ForgotFormValues = z.infer<typeof forgotPasswordSchema>;

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
  const { oobCode } = useLocalSearchParams<{ oobCode?: string }>();
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resetDone, setResetDone] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const onSubmit = async (values: ForgotFormValues) => {
    setError(null);
    setLoading(true);
    try {
      await sendResetPasswordEmail(values.email);
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset email.');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!oobCode || newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      await completePasswordReset(oobCode, newPassword);
      setResetDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete password reset.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll keyboardAvoiding edges={['top', 'bottom']}>
      <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
        <Ionicons name="arrow-back" size={24} color={colors.text} />
      </Pressable>

      <Text style={[styles.title, { color: colors.text }]}>
        {oobCode ? 'Set a new password' : 'Reset your password'}
      </Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        {oobCode
          ? 'Enter your new BillKeeper password below.'
          : 'Enter your registered email and we will send you a password reset link.'}
      </Text>

      {error ? (
        <Card style={[styles.banner, { backgroundColor: colors.dangerSoft, borderColor: colors.danger }]}>
          <Text style={[styles.bannerText, { color: colors.danger }]}>{error}</Text>
        </Card>
      ) : null}

      {oobCode ? (
        resetDone ? (
          <Card style={styles.successCard}>
            <Ionicons name="checkmark-circle" size={40} color={colors.secondary} />
            <Text style={[styles.successTitle, { color: colors.text }]}>Password updated</Text>
            <Text style={[styles.successBody, { color: colors.textSecondary }]}>
              You can now sign in with your new password.
            </Text>
            <Button title="Go to Sign In" onPress={() => router.replace('/(auth)/login')} />
          </Card>
        ) : (
          <View>
            <Input
              label="New password"
              placeholder="Minimum 8 characters"
              isPassword
              value={newPassword}
              onChangeText={setNewPassword}
            />
            <Button
              title="Update Password"
              onPress={() => void handleConfirmReset()}
              loading={loading}
            />
          </View>
        )
      ) : sent ? (
        <Card style={styles.successCard}>
          <Ionicons name="mail-open-outline" size={40} color={colors.secondary} />
          <Text style={[styles.successTitle, { color: colors.text }]}>Check your inbox</Text>
          <Text style={[styles.successBody, { color: colors.textSecondary }]}>
            We have sent a password reset link to your email address. Follow the link and return here to sign in.
          </Text>
          <Button title="Back to Sign In" onPress={() => router.replace('/(auth)/login')} />
        </Card>
      ) : (
        <View>
          <Controller
            control={control}
            name="email"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Email address"
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.email?.message}
                leftIcon={<Ionicons name="mail-outline" size={18} color={colors.textMuted} />}
              />
            )}
          />
          <Button title="Send Reset Link" onPress={handleSubmit(onSubmit)} loading={loading} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  backBtn: {
    marginTop: SPACING.md,
    marginBottom: SPACING.lg,
    alignSelf: 'flex-start',
  },
  title: {
    ...TYPOGRAPHY.display,
    marginBottom: SPACING.xs,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    marginBottom: SPACING.xl,
  },
  banner: {
    marginBottom: SPACING.lg,
    padding: SPACING.md,
  },
  bannerText: {
    ...TYPOGRAPHY.captionMedium,
  },
  successCard: {
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.xl,
  },
  successTitle: {
    ...TYPOGRAPHY.h2,
  },
  successBody: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
});
