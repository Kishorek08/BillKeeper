import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  Screen,
  SyncStatusPill,
} from '@/components/ui';
import { cancelAllTrackedReminders } from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function ProfileTabScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const syncState = useVaultStore((s) => s.syncState);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const initials = (user?.displayName ?? 'B')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      if (user?.uid) {
        await cancelAllTrackedReminders(user.uid);
      }
      await logout();
      setConfirmLogout(false);
      router.replace('/(auth)/login');
    } finally {
      setLoggingOut(false);
    }
  };

  return (
    <Screen scroll>
      <Text style={[styles.screenTitle, { color: colors.text }]}>Profile</Text>

      <Card style={styles.profileCard}>
        <View style={styles.profileTop}>
          <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
            <Text style={styles.avatarText}>{initials}</Text>
          </View>
          <View style={styles.userInfo}>
            <Text style={[styles.name, { color: colors.text }]}>
              {user?.displayName ?? 'BillKeeper User'}
            </Text>
            <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
              {user?.email ?? ''}
            </Text>
            <View style={styles.badgesRow}>
              <Badge
                label={user?.emailVerified ? 'Verified' : 'Unverified Email'}
                tone={user?.emailVerified ? 'success' : 'warning'}
              />
              <SyncStatusPill syncState={syncState} />
            </View>
          </View>
        </View>

        <View style={[styles.metricsRow, { borderTopColor: colors.border }]}>
          <View style={styles.metricItem}>
            <Text style={[styles.metricNum, { color: colors.text }]}>
              {bills.filter((b) => !b.isDeleted).length}
            </Text>
            <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>Saved Bills</Text>
          </View>
          <View style={styles.metricItem}>
            <Text style={[styles.metricNum, { color: colors.text }]}>
              {products.filter((p) => !p.isDeleted).length}
            </Text>
            <Text style={[styles.metricLbl, { color: colors.textSecondary }]}>Products</Text>
          </View>
        </View>
      </Card>

      {!user?.emailVerified && user?.providerIds.includes('password') ? (
        <Card
          onPress={() => router.push('/(auth)/verify-email')}
          style={[styles.verifyBanner, { backgroundColor: colors.warningSoft, borderColor: colors.warning }]}
        >
          <Text style={[styles.verifyText, { color: colors.text }]}>
            Verify your email address to secure account recovery. Tap here →
          </Text>
        </Card>
      ) : null}

      <Card padded={false} style={styles.menuCard}>
        <MenuRow
          icon="bar-chart-outline"
          title="Purchase Analytics"
          subtitle="Spending trends, categories & warranty coverage"
          onPress={() => router.push('/analytics')}
        />
        <MenuRow
          icon="download-outline"
          title="PDF & CSV Export"
          subtitle="Generate warranty certificates & purchase reports"
          onPress={() => router.push('/export')}
        />
        <MenuRow
          icon="notifications-outline"
          title="Notification Centre"
          subtitle="Scheduled reminders & alert history"
          onPress={() => router.push('/notifications')}
        />
        <MenuRow
          icon="cloud-upload-outline"
          title="Backup & Restore"
          subtitle="Export or restore local bills and attachments (.zip)"
          onPress={() => router.push('/settings/backup')}
        />
        <MenuRow
          icon="settings-outline"
          title="Settings"
          subtitle="Theme, biometric app lock, reminders & legal"
          onPress={() => router.push('/settings')}
          isLast
        />
      </Card>

      <Button
        title="Sign Out"
        variant="outline"
        onPress={() => setConfirmLogout(true)}
        leftIcon={<Ionicons name="log-out-outline" size={18} color={colors.danger} />}
      />

      <ConfirmDialog
        visible={confirmLogout}
        title="Sign out of BillKeeper?"
        message="Local attachment files remain safely on this device, while cloud-synced records require signing back in."
        confirmLabel="Sign Out"
        destructive
        loading={loggingOut}
        onConfirm={() => void handleLogout()}
        onCancel={() => setConfirmLogout(false)}
      />
    </Screen>
  );
}

function MenuRow({
  icon,
  title,
  subtitle,
  onPress,
  isLast = false,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  onPress: () => void;
  isLast?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.menuRow,
        !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
        pressed && { opacity: 0.7 },
      ]}
    >
      <View style={[styles.menuIcon, { backgroundColor: colors.primarySoft }]}>
        <Ionicons name={icon} size={20} color={colors.primary} />
      </View>
      <View style={styles.menuTextCol}>
        <Text style={[styles.menuTitle, { color: colors.text }]}>{title}</Text>
        <Text style={[styles.menuSub, { color: colors.textSecondary }]} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screenTitle: {
    ...TYPOGRAPHY.display,
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  profileCard: {
    marginBottom: SPACING.lg,
  },
  profileTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
  },
  userInfo: {
    flex: 1,
    gap: 4,
  },
  name: {
    ...TYPOGRAPHY.h2,
  },
  email: {
    ...TYPOGRAPHY.caption,
  },
  badgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: 4,
    flexWrap: 'wrap',
  },
  metricsRow: {
    flexDirection: 'row',
    marginTop: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  metricItem: {
    flex: 1,
    alignItems: 'center',
  },
  metricNum: {
    ...TYPOGRAPHY.h2,
  },
  metricLbl: {
    ...TYPOGRAPHY.small,
  },
  verifyBanner: {
    marginBottom: SPACING.lg,
    padding: SPACING.md,
  },
  verifyText: {
    ...TYPOGRAPHY.captionMedium,
  },
  menuCard: {
    marginBottom: SPACING.xl,
    overflow: 'hidden',
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  menuIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuTextCol: {
    flex: 1,
    gap: 2,
  },
  menuTitle: {
    ...TYPOGRAPHY.h3,
  },
  menuSub: {
    ...TYPOGRAPHY.caption,
  },
});
