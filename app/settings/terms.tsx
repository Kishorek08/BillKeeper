import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

const TERMS_SECTIONS = [
  {
    title: '1. Personal Vault & OCR Accuracy',
    body: 'BillKeeper helps you organize purchase bills, warranties, and service claims. On-device OCR fields are suggestions only — please verify merchant names, dates, invoice numbers, and INR totals against your original invoice before saving.',
  },
  {
    title: '2. Local Attachment Responsibility',
    body: 'Original bill photos and PDFs live solely in your device storage. Uninstalling BillKeeper or clearing app storage permanently removes local files unless you create a .zip backup via Profile → Backup & Restore.',
  },
  {
    title: '3. Warranty Dates & Reminder Timing',
    body: 'Warranty expirations and return deadlines are calculated from dates you save. Android battery optimization and Doze modes can defer exact local notification delivery times; review upcoming expirations inside the app.',
  },
  {
    title: '4. Service Claims & AI Drafts',
    body: 'Complaint drafts (whether template-based or AI-assisted) are never sent automatically. Always review generated text before sharing with merchants, brands, or service centres.',
  },
];

export default function TermsScreen() {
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

      <Text style={[styles.updated, { color: colors.textMuted }]}>
        Effective: December 2026
      </Text>

      <View style={styles.list}>
        {TERMS_SECTIONS.map((sec) => (
          <Card key={sec.title} style={styles.card}>
            <Text style={[styles.heading, { color: colors.text }]}>{sec.title}</Text>
            <Text style={[styles.body, { color: colors.textSecondary }]}>{sec.body}</Text>
          </Card>
        ))}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  updated: {
    ...TYPOGRAPHY.small,
    marginBottom: SPACING.md,
  },
  list: {
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  card: {
    gap: SPACING.xs,
  },
  heading: {
    ...TYPOGRAPHY.h3,
  },
  body: {
    ...TYPOGRAPHY.body,
    lineHeight: 21,
  },
});
