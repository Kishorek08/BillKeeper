import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Badge,
  BottomSheetModal,
  Button,
  Card,
  ConfirmDialog,
  Input,
  Screen,
} from '@/components/ui';
import { cancelAllTrackedReminders } from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function ProfileTabScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const updateDisplayName = useAuthStore((s) => s.updateDisplayName);
  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [draftName, setDraftName] = useState(user?.displayName ?? '');
  const [savingName, setSavingName] = useState(false);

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

  const handleSaveProfile = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) {
      Alert.alert('Invalid Name', 'Please enter a display name.');
      return;
    }
    setSavingName(true);
    try {
      await updateDisplayName(trimmed);
      setEditOpen(false);
    } catch (err) {
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Could not update profile.');
    } finally {
      setSavingName(false);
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
            <Text style={[styles.name, { color: colors.text }]} numberOfLines={1}>
              {user?.displayName ?? 'BillKeeper User'}
            </Text>
            <Text style={[styles.email, { color: colors.textSecondary }]} numberOfLines={1}>
              {user?.email ?? ''}
            </Text>
            <View style={styles.badgesRow}>
              <Badge
                label={user?.emailVerified ? 'Verified Account' : 'Unverified Email'}
                tone={user?.emailVerified ? 'success' : 'warning'}
              />
            </View>
          </View>
          <Pressable
            onPress={() => {
              setDraftName(user?.displayName ?? '');
              setEditOpen(true);
            }}
            style={[styles.editBtn, { backgroundColor: colors.surfaceMuted, borderColor: colors.border }]}
            accessibilityRole="button"
            accessibilityLabel="Edit profile name"
          >
            <Ionicons name="pencil-outline" size={17} color={colors.primary} />
          </Pressable>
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

      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>VAULT & REPORTS</Text>
      <Card padded={false} style={styles.menuCard}>
        <MenuRow
          icon="bar-chart-outline"
          title="Purchase Analytics"
          subtitle="Spending trends, categories & warranty coverage"
          onPress={() => router.push('/analytics')}
        />
        <MenuRow
          icon="document-text-outline"
          title="PDF & CSV Export"
          subtitle="Generate A4 warranty certificates & purchase reports"
          onPress={() => router.push('/export')}
        />
        <MenuRow
          icon="notifications-outline"
          title="Notification Centre"
          subtitle="Scheduled reminders & alert history"
          onPress={() => router.push('/notifications')}
          isLast
        />
      </Card>

      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>DATA & SETTINGS</Text>
      <Card padded={false} style={styles.menuCard}>
        <MenuRow
          icon="archive-outline"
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

      <Pressable
        onPress={() => setConfirmLogout(true)}
        style={({ pressed }) => [
          styles.logoutBtn,
          {
            backgroundColor: colors.dangerSoft,
            borderColor: `${colors.danger}40`,
            opacity: pressed ? 0.8 : 1,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Sign Out"
      >
        <Ionicons name="log-out-outline" size={19} color={colors.danger} />
        <Text style={[styles.logoutText, { color: colors.danger }]}>Sign Out</Text>
      </Pressable>

      <BottomSheetModal
        visible={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Profile"
        subtitle="Update how your name appears on the dashboard, reports, and complaint letters."
        footer={
          <Button
            title="Save Changes"
            onPress={() => void handleSaveProfile()}
            loading={savingName}
          />
        }
      >
        <Input
          label="Full Name"
          placeholder="Your name"
          value={draftName}
          onChangeText={setDraftName}
        />
      </BottomSheetModal>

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
  editBtn: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
    marginLeft: 2,
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    paddingVertical: 14,
    borderRadius: RADII.lg,
    borderWidth: 1,
    marginBottom: SPACING.xxl,
  },
  logoutText: {
    ...TYPOGRAPHY.bodyMedium,
    fontWeight: '700',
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
