import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Button } from '@/components/ui';
import { promptBiometricUnlock } from '@/services/security/biometricService';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export function BiometricLockOverlay() {
  const { colors } = useTheme();
  const isAppLocked = useSettingsStore((s) => s.isAppLocked);
  const setLocked = useSettingsStore((s) => s.setLocked);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    const res = await promptBiometricUnlock('Unlock your BillKeeper vault');
    setBusy(false);
    if (res.success) {
      setLocked(false);
    } else if (res.error) {
      setError('Authentication cancelled or failed. Tap Unlock to retry.');
    }
  };

  useEffect(() => {
    if (!isAppLocked) return;
    let cancelled = false;
    void promptBiometricUnlock('Unlock your BillKeeper vault').then((res) => {
      if (cancelled) return;
      if (res.success) {
        setLocked(false);
      } else if (res.error) {
        setError('Authentication cancelled or failed. Tap Unlock to retry.');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isAppLocked, setLocked]);

  if (!isAppLocked) return null;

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
          onPress={() => void unlock()}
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
