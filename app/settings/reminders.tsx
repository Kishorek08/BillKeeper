import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Input, Screen } from '@/components/ui';
import { requestNotificationPermission } from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

const PRESET_LEAD_DAYS = [60, 30, 14, 7, 3, 1];

export default function ReminderPreferencesScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const preferences = useSettingsStore((s) => s.preferences);
  const updatePreferences = useSettingsStore((s) => s.updatePreferences);

  const [customDaysInput, setCustomDaysInput] = useState('');
  const [returnLeadInput, setReturnLeadInput] = useState(
    String(preferences.defaultReturnLeadDays)
  );
  const [hourInput, setHourInput] = useState(String(preferences.reminderHourLocal));

  const toggleLeadDay = async (day: number) => {
    const exists = preferences.defaultWarrantyLeadDays.includes(day);
    const next = exists
      ? preferences.defaultWarrantyLeadDays.filter((d) => d !== day)
      : [...preferences.defaultWarrantyLeadDays, day].sort((a, b) => b - a);
    await updatePreferences({ defaultWarrantyLeadDays: next }, user?.uid);
  };

  const handleAddCustomDay = async () => {
    const num = Number.parseInt(customDaysInput.trim(), 10);
    if (!Number.isFinite(num) || num < 0 || num > 365) {
      Alert.alert('Invalid Interval', 'Enter a number of days between 0 and 365.');
      return;
    }
    if (!preferences.defaultWarrantyLeadDays.includes(num)) {
      const next = [...preferences.defaultWarrantyLeadDays, num].sort((a, b) => b - a);
      await updatePreferences({ defaultWarrantyLeadDays: next }, user?.uid);
    }
    setCustomDaysInput('');
  };

  const handleSaveTiming = async () => {
    const returnDays = Math.min(30, Math.max(0, Number.parseInt(returnLeadInput, 10) || 2));
    const hour = Math.min(23, Math.max(0, Number.parseInt(hourInput, 10) || 9));
    await updatePreferences(
      { defaultReturnLeadDays: returnDays, reminderHourLocal: hour },
      user?.uid
    );
    Alert.alert('Saved', 'Reminder timing preferences updated.');
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Reminder Preferences</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.card}>
        <View style={styles.switchRow}>
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <View style={styles.titleBadgeRow}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Enable Local Reminders
              </Text>
              <Badge
                label={preferences.remindersEnabled ? 'Active' : 'Paused'}
                tone={preferences.remindersEnabled ? 'success' : 'neutral'}
              />
            </View>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              Schedule offline alerts on this phone for upcoming warranty expirations and return deadlines
            </Text>
          </View>
          <Switch
            value={preferences.remindersEnabled}
            onValueChange={async (val) => {
              if (val) {
                await requestNotificationPermission();
              }
              await updatePreferences({ remindersEnabled: val }, user?.uid);
            }}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Warranty Reminder Lead Times
        </Text>
        <Text style={[styles.sub, { color: colors.textSecondary }]}>
          Default: 30, 7, and 1 day before expiration. Tap to toggle or add custom intervals:
        </Text>
        <View style={styles.chipsWrap}>
          {Array.from(
            new Set([...PRESET_LEAD_DAYS, ...preferences.defaultWarrantyLeadDays])
          )
            .sort((a, b) => b - a)
            .map((day) => {
              const active = preferences.defaultWarrantyLeadDays.includes(day);
              return (
                <Pressable
                  key={day}
                  onPress={() => void toggleLeadDay(day)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceMuted,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.text }]}>
                    {day} {day === 1 ? 'day' : 'days'} before
                  </Text>
                </Pressable>
              );
            })}
        </View>

        <View style={styles.customRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Custom Interval (Days)"
              placeholder="e.g., 15"
              keyboardType="number-pad"
              value={customDaysInput}
              onChangeText={setCustomDaysInput}
            />
          </View>
          <View style={styles.addBtnWrap}>
            <Button title="Add" onPress={() => void handleAddCustomDay()} fullWidth={false} />
          </View>
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Return Alert & Reminder Hour
        </Text>
        <Input
          label="Return Deadline Lead Days (Default: 2)"
          keyboardType="number-pad"
          value={returnLeadInput}
          onChangeText={setReturnLeadInput}
        />
        <Input
          label="Daily Reminder Hour (0–23, Default: 9 AM)"
          keyboardType="number-pad"
          value={hourInput}
          onChangeText={setHourInput}
        />
        <Button title="Save Timing" onPress={() => void handleSaveTiming()} />
      </Card>

      <Text style={[styles.note, { color: colors.textMuted }]}>
        Android power-saving modes (Doze / OEM battery savers) may defer exact delivery times. BillKeeper reconciles schedules automatically on app launch and sync.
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
  card: {
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  titleBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
  },
  sub: {
    ...TYPOGRAPHY.caption,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
  },
  customRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: SPACING.sm,
  },
  addBtnWrap: {
    marginBottom: SPACING.md,
  },
  note: {
    ...TYPOGRAPHY.small,
    textAlign: 'center',
  },
});
