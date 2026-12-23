import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, EmptyState, Screen } from '@/components/ui';
import {
  getNotificationPermissionStatus,
  loadNotificationLog,
  markAllNotificationsRead,
  markNotificationRead,
  planRemindersForProducts,
  requestNotificationPermission,
} from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { NotificationLogItem } from '@/types/models';
import { formatDateIN, formatDateTimeIN } from '@/utils/formatters';

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const preferences = useSettingsStore((s) => s.preferences);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);

  const [permGranted, setPermGranted] = useState(true);
  const [history, setHistory] = useState<NotificationLogItem[]>([]);
  const uid = user?.uid;

  const loadData = useCallback(async () => {
    setPermGranted(await getNotificationPermissionStatus());
    if (uid) {
      setHistory(await loadNotificationLog(uid));
    }
  }, [uid]);

  useFocusEffect(
    useCallback(() => {
      void loadData();
    }, [loadData])
  );

  const upcoming = useMemo(
    () => planRemindersForProducts({ products, bills, preferences }).slice(0, 20),
    [products, bills, preferences]
  );

  const handleEnableNotifications = async () => {
    const granted = await requestNotificationPermission();
    setPermGranted(granted);
  };

  const handleMarkAllRead = async () => {
    if (!user?.uid) return;
    await markAllNotificationsRead(user.uid);
    setHistory((prev) => prev.map((x) => ({ ...x, read: true })));
  };

  const handleTapHistory = async (item: NotificationLogItem) => {
    if (user?.uid && !item.read) {
      await markNotificationRead(user.uid, item.id);
      setHistory((prev) => prev.map((x) => (x.id === item.id ? { ...x, read: true } : x)));
    }
    router.push(`/bills/product/${item.productId}`);
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Notification Centre</Text>
        <View style={{ width: 24 }} />
      </View>

      {!permGranted ? (
        <Card
          style={[
            styles.permCard,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <Text style={[styles.permTitle, { color: colors.text }]}>
            Notifications are currently disabled
          </Text>
          <Text style={[styles.permDesc, { color: colors.textSecondary }]}>
            Enable notifications to receive alerts 30, 7, and 1 day before warranties expire and 2 days before return deadlines.
          </Text>
          <Button
            title="Enable Notification Permission"
            onPress={() => void handleEnableNotifications()}
          />
        </Card>
      ) : null}

      <Text style={[styles.sectionTitle, { color: colors.text }]}>
        Scheduled Reminders ({upcoming.length})
      </Text>
      {upcoming.length === 0 ? (
        <Card style={styles.emptyCard}>
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            No upcoming reminders scheduled. Add warranty dates or return windows to your products.
          </Text>
        </Card>
      ) : (
        <View style={styles.list}>
          {upcoming.map((rem) => (
            <Card
              key={rem.dedupeKey}
              onPress={() => router.push(`/bills/product/${rem.productId}`)}
              style={styles.itemCard}
            >
              <View style={styles.row}>
                <View
                  style={[
                    styles.iconDot,
                    {
                      backgroundColor:
                        rem.kind === 'warranty' ? colors.warningSoft : colors.infoSoft,
                    },
                  ]}
                >
                  <Ionicons
                    name={rem.kind === 'warranty' ? 'shield-outline' : 'return-down-back-outline'}
                    size={15}
                    color={rem.kind === 'warranty' ? colors.warning : colors.info}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.histTop}>
                    <Text style={[styles.itemTitle, { color: colors.text }]} numberOfLines={1}>
                      {rem.title}
                    </Text>
                    <Text style={[styles.itemDateInline, { color: colors.textMuted }]}>
                      {formatDateIN(rem.triggerDate.toISOString())}
                    </Text>
                  </View>
                  <Text style={[styles.itemBody, { color: colors.textSecondary }]} numberOfLines={2}>
                    {rem.body}
                  </Text>
                </View>
              </View>
            </Card>
          ))}
        </View>
      )}

      <View style={styles.historyHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Alert History ({history.length})
        </Text>
        {history.some((h) => !h.read) ? (
          <Pressable onPress={() => void handleMarkAllRead()}>
            <Text style={[styles.markRead, { color: colors.primary }]}>Mark all read</Text>
          </Pressable>
        ) : null}
      </View>

      {history.length === 0 ? (
        <EmptyState
          icon="notifications-off-outline"
          title="No delivered reminders yet"
          description="Triggered warranty and return reminders will appear here for quick access."
        />
      ) : (
        <View style={styles.list}>
          {history.map((item) => (
            <Card
              key={item.id}
              onPress={() => void handleTapHistory(item)}
              style={[
                styles.itemCard,
                !item.read && {
                  backgroundColor: colors.primarySoft,
                  borderColor: `${colors.primary}35`,
                },
              ]}
            >
              <View style={styles.row}>
                <View
                  style={[
                    styles.readDot,
                    { backgroundColor: item.read ? colors.border : colors.primary },
                  ]}
                />
                <View style={{ flex: 1 }}>
                  <View style={styles.histTop}>
                    <Text
                      style={[
                        styles.itemTitle,
                        { color: colors.text, fontWeight: item.read ? '500' : '700' },
                      ]}
                      numberOfLines={1}
                    >
                      {item.title}
                    </Text>
                    <Text style={[styles.itemDateInline, { color: colors.textMuted }]}>
                      {formatDateTimeIN(item.triggerDate)}
                    </Text>
                  </View>
                  <Text style={[styles.itemBody, { color: colors.textSecondary }]} numberOfLines={2}>
                    {item.body}
                  </Text>
                </View>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
        Note: On Android, battery optimization and Doze mode can delay exact local notification delivery times.
      </Text>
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
  permCard: {
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  permTitle: {
    ...TYPOGRAPHY.h3,
  },
  permDesc: {
    ...TYPOGRAPHY.caption,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  historyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.lg,
  },
  markRead: {
    ...TYPOGRAPHY.captionMedium,
  },
  emptyCard: {
    marginBottom: SPACING.md,
  },
  emptyText: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  list: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  itemCard: {
    paddingVertical: SPACING.sm + 2,
    paddingHorizontal: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 2,
  },
  iconDot: {
    width: 30,
    height: 30,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  readDot: {
    width: 8,
    height: 8,
    borderRadius: RADII.full,
  },
  histTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemTitle: {
    ...TYPOGRAPHY.captionMedium,
    flex: 1,
  },
  itemBody: {
    ...TYPOGRAPHY.small,
    marginTop: 2,
  },
  itemDateInline: {
    ...TYPOGRAPHY.small,
    fontSize: 11,
  },
  itemDate: {
    ...TYPOGRAPHY.small,
    marginTop: 3,
  },
  disclaimer: {
    ...TYPOGRAPHY.small,
    textAlign: 'center',
    marginTop: SPACING.lg,
  },
});
