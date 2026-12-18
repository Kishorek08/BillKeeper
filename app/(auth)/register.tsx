import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { registerSchema } from '@/validation/schemas';

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function RegisterScreen() {
  const { colors } = useTheme();
  const { register, loginWithGoogle, loading } = useAuthStore();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { displayName: '', email: '', password: '', confirmPassword: '' },
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setFormError(null);
    try {
      await register(values.displayName, values.email, values.password);
      router.replace('/(auth)/verify-email');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to register.');
    }
  };

  return (
    <Screen scroll keyboardAvoiding edges={['top', 'bottom']}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Create your vault</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Protect every purchase, warranty, and service claim in one place.
        </Text>
      </View>

      {formError ? (
        <Card style={[styles.errorCard, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}>
          <Text style={[styles.errorText, { color: colors.danger }]}>{formError}</Text>
        </Card>
      ) : null}

      <Controller
        control={control}
        name="displayName"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Full name"
            placeholder="e.g., Aarav Sharma"
            autoCapitalize="words"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.displayName?.message}
            leftIcon={<Ionicons name="person-outline" size={18} color={colors.textMuted} />}
          />
        )}
      />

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

      <Controller
        control={control}
        name="password"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Password"
            placeholder="Minimum 8 characters with letters & numbers"
            isPassword
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.password?.message}
            leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />}
          />
        )}
      />

      <Controller
        control={control}
        name="confirmPassword"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Confirm password"
            placeholder="Re-enter your password"
            isPassword
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.confirmPassword?.message}
            leftIcon={<Ionicons name="shield-checkmark-outline" size={18} color={colors.textMuted} />}
          />
        )}
      />

      <Button title="Create Account" onPress={handleSubmit(onSubmit)} loading={loading} />

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerLabel, { color: colors.textMuted }]}>OR</Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <Button
        title="Sign up with Google"
        variant="outline"
        onPress={() => {
          setFormError(null);
          void loginWithGoogle()
            .then(() => router.replace('/'))
            .catch((err) => setFormError(err instanceof Error ? err.message : 'Google Sign-In failed.'));
        }}
        disabled={loading}
        leftIcon={<Ionicons name="logo-google" size={18} color={colors.text} />}
      />

      <View style={styles.bottomRow}>
        <Text style={[styles.bottomText, { color: colors.textSecondary }]}>
          Already have an account?{' '}
        </Text>
        <Link href="/(auth)/login" asChild>
          <Pressable hitSlop={8}>
            <Text style={[styles.linkText, { color: colors.primary }]}>Sign in</Text>
          </Pressable>
        </Link>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    marginTop: SPACING.md,
    marginBottom: SPACING.xl,
  },
  backBtn: {
    marginBottom: SPACING.md,
    alignSelf: 'flex-start',
  },
  title: {
    ...TYPOGRAPHY.display,
    marginBottom: SPACING.xs,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
  },
  errorCard: {
    marginBottom: SPACING.lg,
    padding: SPACING.md,
  },
  errorText: {
    ...TYPOGRAPHY.captionMedium,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: SPACING.lg,
    gap: SPACING.md,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerLabel: {
    ...TYPOGRAPHY.small,
  },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: SPACING.xl,
  },
  bottomText: {
    ...TYPOGRAPHY.body,
  },
  linkText: {
    ...TYPOGRAPHY.bodyMedium,
  },
});
