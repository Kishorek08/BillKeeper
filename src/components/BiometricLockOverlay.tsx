import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui';
import { promptBiometricUnlock } from '@/services/security/biometricService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export function BiometricLockOverlay() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const isAppLocked = useSettingsStore((s) => s.isAppLocked);
  const setLocked = useSettingsStore((s) => s.setLocked);
  const setBiometricPromptActive = useSettingsStore((s) => s.setBiometricPromptActive);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autoPromptTriggeredRef = useRef(false);

  const runUnlockPrompt = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setBiometricPromptActive(true);
    try {
      const res = await promptBiometricUnlock('Unlock your BillKeeper vault');
      if (res.success) {
        setLocked(false);
      } else if (res.error) {
        setError('Authentication cancelled or failed. Tap Unlock Vault to try again.');
      }
    } finally {
      setBiometricPromptActive(false);
      setBusy(false);
    }
  };

  useEffect(() => {
    if (!isAppLocked || !user) {
      autoPromptTriggeredRef.current = false;
      return;
    }
    if (autoPromptTriggeredRef.current) return;
    autoPromptTriggeredRef.current = true;
    void runUnlockPrompt();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAppLocked, user]);

  if (!isAppLocked || !user) return null;

  return (
    <View style={[styles.overlay, { backgroundColor: colors.background }]}>
      <View style={[styles.iconWrap, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name="finger-print" size={52} color={colors.primary} />
      </View>
      <Text style={[styles.title, { color: colors.text }]}>BillKeeper Locked</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Verify with fingerprint or device security to view your bills and warranties.
      </Text>
      {error ? (
        <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
      ) : null}
      <View style={styles.btnWrap}>
        <Button
          title="Unlock Vault"
          onPress={() => void runUnlockPrompt()}
          loading={busy}
          leftIcon={<Ionicons name="lock-open-outline" size={18} color={colors.onPrimary} />}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 9999,
    justifyContent: 'center',
    alignItems: 'center',
    padding: SPACING.xxl,
  },
  iconWrap: {
    width: 104,
    height: 104,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  title: {
    ...TYPOGRAPHY.display,
    marginBottom: SPACING.sm,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: SPACING.xl,
  },
  errorText: {
    ...TYPOGRAPHY.captionMedium,
    textAlign: 'center',
    marginBottom: SPACING.md,
  },
  btnWrap: {
    width: '100%',
    maxWidth: 260,
  },
});
