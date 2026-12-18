import React, { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, EmptyState, Screen } from '@/components/ui';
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
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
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
        <Pressable onPress={() => router.push('/settings/reminders')} hitSlop={10}>
          <Ionicons name="options-outline" size={22} color={colors.primary} />
        </Pressable>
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
                <Ionicons
                  name={rem.kind === 'warranty' ? 'shield-outline' : 'return-down-back-outline'}
                  size={20}
                  color={rem.kind === 'warranty' ? colors.warning : colors.info}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: colors.text }]}>{rem.title}</Text>
                  <Text style={[styles.itemBody, { color: colors.textSecondary }]}>{rem.body}</Text>
                  <Text style={[styles.itemDate, { color: colors.textMuted }]}>
                    Scheduled for {formatDateIN(rem.triggerDate.toISOString())}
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
              style={styles.itemCard}
            >
              <View style={styles.row}>
                <View style={{ flex: 1 }}>
                  <View style={styles.histTop}>
                    <Text style={[styles.itemTitle, { color: colors.text }]}>{item.title}</Text>
                    {!item.read ? <Badge label="Unread" tone="primary" /> : null}
                  </View>
                  <Text style={[styles.itemBody, { color: colors.textSecondary }]}>
                    {item.body}
                  </Text>
                  <Text style={[styles.itemDate, { color: colors.textMuted }]}>
                    {formatDateTimeIN(item.triggerDate)}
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
    padding: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.md,
  },
  histTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  itemTitle: {
    ...TYPOGRAPHY.bodyMedium,
    flex: 1,
  },
  itemBody: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  itemDate: {
    ...TYPOGRAPHY.small,
    marginTop: 4,
  },
  disclaimer: {
    ...TYPOGRAPHY.small,
    textAlign: 'center',
    marginTop: SPACING.lg,
  },
});
