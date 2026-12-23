import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen, ToggleSwitch } from '@/components/ui';
import {
  BiometricCapability,
  getBiometricCapability,
  promptBiometricUnlock,
} from '@/services/security/biometricService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

const TIMEOUT_OPTIONS = [
  { seconds: 0, label: 'Immediately on background' },
  { seconds: 60, label: 'After 1 minute of inactivity' },
  { seconds: 300, label: 'After 5 minutes of inactivity' },
];

export default function BiometricLockSettingsScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const preferences = useSettingsStore((s) => s.preferences);
  const updatePreferences = useSettingsStore((s) => s.updatePreferences);
  const setBiometricPromptActive = useSettingsStore((s) => s.setBiometricPromptActive);
  const [capability, setCapability] = useState<BiometricCapability | null>(null);
  const [toggling, setToggling] = useState(false);

  useEffect(() => {
    void getBiometricCapability().then(setCapability);
  }, []);

  const handleToggleLock = async (enable: boolean) => {
    if (toggling) return;
    setToggling(true);
    try {
      if (enable) {
        if (!capability?.hasHardware || !capability?.isEnrolled) {
          Alert.alert(
            'Biometric Unavailable',
            'Set up a fingerprint or screen lock in your Android device settings first.'
          );
          return;
        }
        setBiometricPromptActive(true);
        const check = await promptBiometricUnlock('Confirm biometrics to enable App Lock');
        setBiometricPromptActive(false);
        if (!check.success) return;
      }
      await updatePreferences({ appLockEnabled: enable }, user?.uid);
    } finally {
      setBiometricPromptActive(false);
      setToggling(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Biometric App Lock</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.card}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Require Biometric Unlock
            </Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              Uses Android fingerprint or device authentication when opening BillKeeper
            </Text>
          </View>
          <ToggleSwitch
            value={preferences.appLockEnabled}
            disabled={toggling}
            accessibilityLabel="Require biometric unlock"
            onValueChange={(val) => void handleToggleLock(val)}
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Auto-Lock Timing</Text>
        <View style={styles.timeoutList}>
          {TIMEOUT_OPTIONS.map((opt) => {
            const active = preferences.autoLockTimeoutSeconds === opt.seconds;
            return (
              <Pressable
                key={opt.seconds}
                onPress={() =>
                  void updatePreferences({ autoLockTimeoutSeconds: opt.seconds }, user?.uid)
                }
                style={[
                  styles.timeoutRow,
                  {
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primarySoft : 'transparent',
                  },
                ]}
              >
                <Text style={[styles.timeoutLabel, { color: colors.text }]}>{opt.label}</Text>
                {active ? (
                  <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Security Scope Note</Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          App Lock protects access to the BillKeeper interface on your device using Android biometric / device credentials. It does not perform standalone file-level encryption of local receipt images beyond Android OS storage sandboxing.
        </Text>
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  card: {
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
  },
  sub: {
    ...TYPOGRAPHY.caption,
    lineHeight: 19,
  },
  timeoutList: {
    gap: SPACING.sm,
  },
  timeoutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  timeoutLabel: {
    ...TYPOGRAPHY.bodyMedium,
  },
});
