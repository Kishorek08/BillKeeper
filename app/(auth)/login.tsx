import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, Input, Screen } from '@/components/ui';
import { APP_TAGLINE } from '@/constants/config';
import { useAuthStore } from '@/store/authStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { loginSchema } from '@/validation/schemas';

type LoginFormValues = z.infer<typeof loginSchema>;

export default function LoginScreen() {
  const { colors } = useTheme();
  const { login, loginWithGoogle, loading } = useAuthStore();
  const [formError, setFormError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onSubmit = async (values: LoginFormValues) => {
    setFormError(null);
    try {
      await login(values.email, values.password);
      router.replace('/');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to sign in.');
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    try {
      await loginWithGoogle();
      router.replace('/');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Google Sign-In failed.');
    }
  };

  return (
    <Screen scroll keyboardAvoiding edges={['top', 'bottom']}>
      <View style={styles.header}>
        <View
          style={[
            styles.logoBox,
            { backgroundColor: colors.primarySoft, borderColor: colors.border },
          ]}
        >
          <Ionicons name="receipt" size={30} color={colors.primary} />
        </View>
        <Text style={[styles.title, { color: colors.text }]}>Welcome back</Text>
        <Text style={[styles.tagline, { color: colors.textSecondary }]}>{APP_TAGLINE}</Text>
      </View>

      {formError ? (
        <Card style={[styles.errorCard, { borderColor: colors.danger, backgroundColor: colors.dangerSoft }]}>
          <View style={styles.errorRow}>
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={[styles.errorText, { color: colors.danger }]}>{formError}</Text>
          </View>
        </Card>
      ) : null}

      <Controller
        control={control}
        name="email"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Email address"
            placeholder="you@example.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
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
            placeholder="Enter your password"
            isPassword
            autoComplete="password"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.password?.message}
            leftIcon={<Ionicons name="lock-closed-outline" size={18} color={colors.textMuted} />}
          />
        )}
      />

      <View style={styles.forgotRow}>
        <Link href="/(auth)/forgot-password" asChild>
          <Pressable hitSlop={8}>
            <Text style={[styles.linkText, { color: colors.primary }]}>Forgot password?</Text>
          </Pressable>
        </Link>
      </View>

      <Button title="Sign In" onPress={handleSubmit(onSubmit)} loading={loading} />

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerLabel, { color: colors.textMuted }]}>OR</Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <Button
        title="Continue with Google"
        variant="outline"
        onPress={() => void handleGoogleSignIn()}
        disabled={loading}
        leftIcon={<Ionicons name="logo-google" size={18} color={colors.text} />}
      />

      <View style={styles.bottomRow}>
        <Text style={[styles.bottomText, { color: colors.textSecondary }]}>
          New to BillKeeper?{' '}
        </Text>
        <Link href="/(auth)/register" asChild>
          <Pressable hitSlop={8}>
            <Text style={[styles.linkText, { color: colors.primary }]}>Create account</Text>
          </Pressable>
        </Link>
      </View>

      <Text style={[styles.privacyFooter, { color: colors.textMuted }]}>
        Bill images and PDFs stay on this device. Only structured purchase records sync to your private Firestore vault.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    alignItems: 'center',
    marginTop: SPACING.xxl,
    marginBottom: SPACING.xxl,
  },
  logoBox: {
    width: 68,
    height: 68,
    borderRadius: RADII.xl,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.display,
    marginBottom: SPACING.xs,
  },
  tagline: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  errorCard: {
    marginBottom: SPACING.lg,
    padding: SPACING.md,
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  errorText: {
    ...TYPOGRAPHY.captionMedium,
    flex: 1,
  },
  forgotRow: {
    alignItems: 'flex-end',
    marginBottom: SPACING.lg,
  },
  linkText: {
    ...TYPOGRAPHY.captionMedium,
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: SPACING.xl,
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
    marginTop: SPACING.xxl,
  },
  bottomText: {
    ...TYPOGRAPHY.body,
  },
  privacyFooter: {
    ...TYPOGRAPHY.small,
    textAlign: 'center',
    marginTop: SPACING.xl,
    lineHeight: 16,
  },
});
