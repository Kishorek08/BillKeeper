import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function SettingsHomeScreen() {
  const { colors } = useTheme();

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Settings</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>PREFERENCES</Text>
      <Card padded={false} style={styles.groupCard}>
        <SettingsRow
          icon="notifications-outline"
          title="Reminder Preferences"
          subtitle="Lead days, return alerts & quiet hours"
          onPress={() => router.push('/settings/reminders')}
        />
        <SettingsRow
          icon="color-palette-outline"
          title="Appearance"
          subtitle="Light, Dark, or System theme"
          onPress={() => router.push('/settings/appearance')}
        />
        <SettingsRow
          icon="finger-print-outline"
          title="Biometric App Lock"
          subtitle="Fingerprint / device lock & inactivity timeout"
          onPress={() => router.push('/settings/security')}
          isLast
        />
      </Card>

      <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>DATA & VAULT</Text>
      <Card padded={false} style={styles.groupCard}>
        <SettingsRow
          icon="archive-outline"
          title="Backup & Restore"
          subtitle="Export or restore bills & local attachments (.zip)"
          onPress={() => router.push('/settings/backup')}
          isLast
        />
      </Card>

      <Text style={[styles.groupLabel, { color: colors.textSecondary }]}>LEGAL & SUPPORT</Text>
      <Card padded={false} style={styles.groupCard}>
        <SettingsRow
          icon="shield-checkmark-outline"
          title="Privacy Policy"
          subtitle="How BillKeeper protects your receipts"
          onPress={() => router.push('/settings/privacy-policy')}
        />
        <SettingsRow
          icon="document-text-outline"
          title="Terms & Conditions"
          subtitle="Usage terms and warranty disclaimers"
          onPress={() => router.push('/settings/terms')}
        />
        <SettingsRow
          icon="help-circle-outline"
          title="Help & Support"
          subtitle="FAQs, offline sync & troubleshooting"
          onPress={() => router.push('/settings/support')}
          isLast
        />
      </Card>

      <Text style={[styles.groupLabel, { color: colors.danger }]}>DANGER ZONE</Text>
      <Card padded={false} style={styles.groupCard}>
        <SettingsRow
          icon="trash-outline"
          title="Delete Account & Data"
          subtitle="Permanently remove cloud & local records"
          danger
          onPress={() => router.push('/settings/delete-account')}
          isLast
        />
      </Card>
    </Screen>
  );
}

function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  danger = false,
  isLast = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  danger?: boolean;
  isLast?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View
        style={[
          styles.iconBox,
          { backgroundColor: danger ? colors.dangerSoft : colors.primarySoft },
        ]}
      >
        <Ionicons name={icon} size={20} color={danger ? colors.danger : colors.primary} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.rowTitle, { color: danger ? colors.danger : colors.text }]}>
          {title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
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
  groupLabel: {
    ...TYPOGRAPHY.small,
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  groupCard: {
    marginBottom: SPACING.lg,
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    ...TYPOGRAPHY.h3,
  },
  rowSub: {
    ...TYPOGRAPHY.caption,
  },
});
