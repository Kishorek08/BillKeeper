import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function TermsAndConditionsScreen() {
  const { colors } = useTheme();
  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Terms & Conditions</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.card}>
        <Text style={[styles.heading, { color: colors.text }]}>1. Personal Record Keeping</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          BillKeeper is a personal purchase record, warranty tracking, and service claim management tool. Extracted OCR fields are suggestions and must be verified by you against the original tax invoice before saving.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>2. Warranty & Claim Decisions</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Warranty eligibility and return approvals are governed solely by the respective merchant or manufacturer terms. Always retain original physical or digital GST tax invoices when required by authorized service centres.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>3. Backups & Local Files</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Because original bill photos and PDFs stay locally on your device, you are responsible for creating periodic local .zip backups before uninstalling the app or switching devices.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>4. Reminder Delivery</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Local notifications depend on Android OS background scheduling policies and battery optimization settings and cannot be guaranteed to the exact minute.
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
    gap: SPACING.sm,
  },
  heading: {
    ...TYPOGRAPHY.h3,
    marginTop: SPACING.sm,
  },
  body: {
    ...TYPOGRAPHY.body,
    lineHeight: 22,
  },
});
