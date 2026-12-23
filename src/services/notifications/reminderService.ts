import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Notifications from 'expo-notifications';
import { AndroidImportance } from 'expo-notifications';
import { Platform } from 'react-native';
import { NOTIFICATION_CHANNELS } from '@/constants/config';
import {
  addCalendarDays,
  computeReturnDeadline,
  computeWarrantyExpiry,
  parseCalendarDate,
} from '@/features/warranties/warrantyEngine';
import {
  Bill,
  NotificationLogItem,
  Product,
  Reminder,
  UserPreferences,
} from '@/types/models';
import { logSafeError } from '@/utils/errors';
import { formatDateIN, generateId } from '@/utils/formatters';

function getScheduledKey(uid: string): string {
  return `billkeeper:scheduled_reminders:v1:${uid}`;
}

function getNotificationLogKey(uid: string): string {
  return `billkeeper:notification_log:v1:${uid}`;
}

export interface PlannedReminder {
  dedupeKey: string;
  productId: string;
  billId: string;
  productName: string;
  merchantName: string;
  kind: 'warranty' | 'return';
  leadDays: number;
  targetDate: string; // YYYY-MM-DD
  triggerDate: Date;
  title: string;
  body: string;
}

export function buildTriggerDateLocal(
  calendarDateStr: string,
  hourLocal = 9
): Date | null {
  const parts = parseCalendarDate(calendarDateStr);
  if (!parts) return null;
  const clampedHour = Math.min(23, Math.max(0, Math.trunc(hourLocal)));
  return new Date(parts.year, parts.month - 1, parts.day, clampedHour, 0, 0, 0);
}

/**
 * Pure planner that computes reminder dates and filters out past dates and duplicates.
 */
export function planRemindersForProducts(params: {
  products: Product[];
  bills: Bill[];
  preferences: UserPreferences;
  now?: Date;
}): PlannedReminder[] {
  const { products, bills, preferences, now = new Date() } = params;
  if (!preferences.remindersEnabled) return [];

  const billMap = new Map<string, Bill>();
  for (const b of bills) {
    billMap.set(b.id, b);
  }

  const seenKeys = new Set<string>();
  const planned: PlannedReminder[] = [];

  for (const product of products) {
    if (product.isDeleted || product.isArchived || !product.remindersEnabled) continue;
    const bill = billMap.get(product.billId);
    if (!bill || bill.isDeleted || bill.isArchived) continue;

    const warrantyExpiry =
      product.warranty.computedExpiryDate ??
      computeWarrantyExpiry(product.purchaseDate, product.warranty);

    if (warrantyExpiry) {
      const leadDaysList =
        product.customReminderLeadDays && product.customReminderLeadDays.length > 0
          ? product.customReminderLeadDays
          : preferences.defaultWarrantyLeadDays;

      for (const leadDays of leadDaysList) {
        if (leadDays < 0) continue;
        const remindCalDate = addCalendarDays(warrantyExpiry, -leadDays);
        if (!remindCalDate) continue;
        const triggerDate = buildTriggerDateLocal(remindCalDate, preferences.reminderHourLocal);
        if (!triggerDate || triggerDate.getTime() <= now.getTime()) {
          continue; // Skip past reminder dates
        }
        const dedupeKey = `warranty:${product.id}:${leadDays}:${remindCalDate}`;
        if (seenKeys.has(dedupeKey)) continue;
        seenKeys.add(dedupeKey);

        planned.push({
          dedupeKey,
          productId: product.id,
          billId: bill.id,
          productName: product.name,
          merchantName: bill.merchantName,
          kind: 'warranty',
          leadDays,
          targetDate: warrantyExpiry,
          triggerDate,
          title:
            leadDays === 0
              ? `Warranty expires today: ${product.name}`
              : `Warranty expiring in ${leadDays} ${leadDays === 1 ? 'day' : 'days'}`,
          body: `${product.name} (${bill.merchantName}) warranty expires on ${formatDateIN(warrantyExpiry)}.`,
        });
      }
    }

    const returnDeadline =
      product.returnDeadlineDate ??
      computeReturnDeadline(product.purchaseDate, product.returnWindowDays);

    if (returnDeadline && preferences.defaultReturnLeadDays >= 0) {
      const returnRemindCalDate = addCalendarDays(
        returnDeadline,
        -preferences.defaultReturnLeadDays
      );
      if (returnRemindCalDate) {
        const triggerDate = buildTriggerDateLocal(
          returnRemindCalDate,
          preferences.reminderHourLocal
        );
        if (triggerDate && triggerDate.getTime() > now.getTime()) {
          const dedupeKey = `return:${product.id}:${preferences.defaultReturnLeadDays}:${returnRemindCalDate}`;
          if (!seenKeys.has(dedupeKey)) {
            seenKeys.add(dedupeKey);
            planned.push({
              dedupeKey,
              productId: product.id,
              billId: bill.id,
              productName: product.name,
              merchantName: bill.merchantName,
              kind: 'return',
              leadDays: preferences.defaultReturnLeadDays,
              targetDate: returnDeadline,
              triggerDate,
              title: `Return window closing soon: ${product.name}`,
              body: `Last date to return ${product.name} to ${bill.merchantName} is ${formatDateIN(returnDeadline)}.`,
            });
          }
        }
      }
    }
  }

  planned.sort((a, b) => a.triggerDate.getTime() - b.triggerDate.getTime());
  return planned;
}

export async function configureNotificationChannels(): Promise<void> {
  if (Platform.OS !== 'android') return;
  try {
    await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.WARRANTY, {
      name: 'Warranty Reminders',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#0052CC',
    });
    await Notifications.setNotificationChannelAsync(NOTIFICATION_CHANNELS.RETURNS, {
      name: 'Return Deadlines',
      importance: AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#F59E0B',
    });
  } catch (err) {
    logSafeError('configureNotificationChannels', err);
  }
}

export async function getNotificationPermissionStatus(): Promise<boolean> {
  try {
    const perms = await Notifications.getPermissionsAsync();
    return perms.granted;
  } catch {
    return false;
  }
}

export async function requestNotificationPermission(): Promise<boolean> {
  try {
    await configureNotificationChannels();
    const current = await Notifications.getPermissionsAsync();
    if (current.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch (err) {
    logSafeError('requestNotificationPermission', err);
    return false;
  }
}

export async function loadPersistedReminders(uid: string): Promise<Reminder[]> {
  try {
    const raw = await AsyncStorage.getItem(getScheduledKey(uid));
    return raw ? (JSON.parse(raw) as Reminder[]) : [];
  } catch {
    return [];
  }
}

export async function loadNotificationLog(uid: string): Promise<NotificationLogItem[]> {
  try {
    const raw = await AsyncStorage.getItem(getNotificationLogKey(uid));
    return raw ? (JSON.parse(raw) as NotificationLogItem[]) : [];
  } catch {
    return [];
  }
}

export async function appendNotificationLog(
  uid: string,
  item: Omit<NotificationLogItem, 'id' | 'ownerUid' | 'createdAt'>
): Promise<NotificationLogItem[]> {
  const current = await loadNotificationLog(uid);
  const exists = current.some(
    (c) =>
      c.productId === item.productId &&
      c.kind === item.kind &&
      c.triggerDate === item.triggerDate
  );
  if (exists) return current;
  const created: NotificationLogItem = {
    ...item,
    id: generateId(),
    ownerUid: uid,
    createdAt: new Date().toISOString(),
  };
  const next = [created, ...current].slice(0, 200);
  await AsyncStorage.setItem(getNotificationLogKey(uid), JSON.stringify(next));
  return next;
}

export async function markNotificationRead(uid: string, notificationLogId: string): Promise<void> {
  const current = await loadNotificationLog(uid);
  const next = current.map((item) =>
    item.id === notificationLogId ? { ...item, read: true } : item
  );
  await AsyncStorage.setItem(getNotificationLogKey(uid), JSON.stringify(next));
}

export async function markAllNotificationsRead(uid: string): Promise<void> {
  const current = await loadNotificationLog(uid);
  const next = current.map((item) => ({ ...item, read: true }));
  await AsyncStorage.setItem(getNotificationLogKey(uid), JSON.stringify(next));
}

export async function cancelAllTrackedReminders(uid: string): Promise<void> {
  try {
    const existing = await loadPersistedReminders(uid);
    for (const rem of existing) {
      if (rem.notificationId) {
        await Notifications.cancelScheduledNotificationAsync(rem.notificationId).catch(
          () => undefined
        );
      }
    }
    await AsyncStorage.removeItem(getScheduledKey(uid));
  } catch (err) {
    logSafeError('cancelAllTrackedReminders', err);
  }
}

/**
 * Reconciles desired reminders with OS scheduled notifications:
 * - Cancels obsolete/stale/edited reminders
 * - Schedules only missing future reminders (preventing duplicates)
 * - Caps scheduled queue safely for Android AlarmManager limits (top 48 nearest reminders)
 */
export async function reconcileUserReminders(params: {
  uid: string;
  products: Product[];
  bills: Bill[];
  preferences: UserPreferences;
}): Promise<Reminder[]> {
  const { uid, products, bills, preferences } = params;

  try {
    await configureNotificationChannels();
    const granted = await getNotificationPermissionStatus();

    const planned = planRemindersForProducts({ products, bills, preferences }).slice(0, 48);
    const existing = await loadPersistedReminders(uid);
    const existingByKey = new Map<string, Reminder>();
    for (const item of existing) {
      existingByKey.set(item.id, item);
    }

    const plannedKeys = new Set(planned.map((p) => p.dedupeKey));
    // Cancel reminders that are no longer valid
    for (const prev of existing) {
      if (!plannedKeys.has(prev.id) && prev.notificationId) {
        await Notifications.cancelScheduledNotificationAsync(prev.notificationId).catch(
          () => undefined
        );
      }
    }

    const nextReminders: Reminder[] = [];
    for (const item of planned) {
      const prev = existingByKey.get(item.dedupeKey);
      if (prev && prev.notificationId) {
        nextReminders.push(prev);
        continue;
      }

      let notificationId: string | undefined;
      if (granted) {
        try {
          notificationId = await Notifications.scheduleNotificationAsync({
            content: {
              title: item.title,
              body: item.body,
              data: {
                billId: item.billId,
                productId: item.productId,
                kind: item.kind,
                url: `/bills/product/${item.productId}`,
              },
            },
            trigger: {
              type: Notifications.SchedulableTriggerInputTypes.DATE,
              date: item.triggerDate,
              channelId:
                item.kind === 'warranty'
                  ? NOTIFICATION_CHANNELS.WARRANTY
                  : NOTIFICATION_CHANNELS.RETURNS,
            },
          });
        } catch (err) {
          logSafeError('scheduleNotificationAsync', err);
        }
      }

      nextReminders.push({
        id: item.dedupeKey,
        ownerUid: uid,
        productId: item.productId,
        billId: item.billId,
        productName: item.productName,
        merchantName: item.merchantName,
        kind: item.kind,
        leadDays: item.leadDays,
        targetDate: item.targetDate,
        triggerAtIso: item.triggerDate.toISOString(),
        notificationId,
        status: 'scheduled',
      });
    }

    await AsyncStorage.setItem(getScheduledKey(uid), JSON.stringify(nextReminders));
    return nextReminders;
  } catch (err) {
    logSafeError('reconcileUserReminders', err);
    return [];
  }
}
