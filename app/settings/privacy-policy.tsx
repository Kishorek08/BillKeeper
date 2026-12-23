import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

const SECTIONS = [
  {
    title: '1. Receipt Photos & PDFs Stay on Your Device',
    body: 'BillKeeper stores scanned receipt photos and imported PDF invoices strictly inside your device’s private app folder. Original files are never uploaded to Firebase Storage or third-party media servers.',
  },
  {
    title: '2. Structured Cloud Backup (Firestore)',
    body: 'When you sign in, BillKeeper syncs structured bill fields (merchant, dates, INR totals, warranty periods, and service claims) to your private user-scoped Cloud Firestore vault so you can restore records across devices.',
  },
  {
    title: '3. Offline OCR & Optional AI Drafting',
    body: 'Receipt scanning via Google ML Kit runs completely offline on your phone. Optional AI complaint drafting only sends non-image claim text (product, merchant, invoice number, and issue summary) to your chosen AI provider after you enable AI consent.',
  },
  {
    title: '4. Security & Account Control',
    body: 'Access is guarded by Firebase Authentication, strict Firestore owner rules, optional biometric app lock, and Android SecureStore. You can export all records (.zip, PDF, CSV) or permanently delete your account anytime in Settings.',
  },
];

export default function PrivacyPolicyScreen() {
  const { colors } = useTheme();
  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Privacy Policy</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.updated, { color: colors.textMuted }]}>
        Last updated: December 2026
      </Text>

      <View style={styles.list}>
        {SECTIONS.map((sec) => (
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
