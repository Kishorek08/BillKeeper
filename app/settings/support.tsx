import React, { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BrandLogo, Button, Card, Screen } from '@/components/ui';
import { APP_NAME, APP_TAGLINE, APP_VERSION } from '@/constants/config';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

const FAQS = [
  {
    q: 'Why do bill photos and PDFs stay on my phone instead of the cloud?',
    a: 'Keeping files on-device protects your privacy and avoids cloud storage fees. Structured details (merchant, totals, dates, warranties) still sync to Cloud Firestore so your ledger restores across devices. Use Profile → Backup & Restore (.zip) to move attachments to a new phone.',
  },
  {
    q: 'Does BillKeeper work offline?',
    a: 'Yes. You can browse saved bills, scan receipts with ML Kit OCR, add manual bills, manage service claims, and export A4 PDF/CSV reports without an internet connection. Pending Firestore updates sync automatically when connectivity returns.',
  },
  {
    q: 'Why do I sometimes get reminders slightly late on Android?',
    a: 'Some Android OEMs apply aggressive battery optimization (Doze) to background tasks. Allow unrestricted battery usage for BillKeeper in Android App Info for timelier local alerts.',
  },
  {
    q: 'How does the AI Complaint Generator keep my data safe?',
    a: 'AI drafting is strictly opt-in. Only product, merchant, invoice number, and issue description text are sent after you enable consent — never your receipt images or personal account credentials. If offline or unconfigured, BillKeeper seamlessly uses its built-in template engine.',
  },
];

export default function SupportScreen() {
  const { colors } = useTheme();
  const supportEmail = process.env.EXPO_PUBLIC_SUPPORT_EMAIL || 'support@billkeeper.app';
  const [openIndex, setOpenIndex] = useState<number | null>(0);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Help & Support</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.aboutCard}>
        <BrandLogo variant="mark" size={44} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.aboutTitle, { color: colors.text }]}>
            {APP_NAME} v{APP_VERSION}
          </Text>
          <Text style={[styles.aboutSub, { color: colors.textSecondary }]}>{APP_TAGLINE}</Text>
        </View>
      </Card>

      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
        FREQUENTLY ASKED QUESTIONS
      </Text>
      <View style={styles.faqList}>
        {FAQS.map((item, idx) => {
          const expanded = openIndex === idx;
          return (
            <Card
              key={item.q}
              onPress={() => setOpenIndex(expanded ? null : idx)}
              style={styles.faqCard}
            >
              <View style={styles.faqHeader}>
                <Text style={[styles.faqQ, { color: colors.text }]}>{item.q}</Text>
                <Ionicons
                  name={expanded ? 'chevron-up' : 'chevron-down'}
                  size={18}
                  color={colors.textMuted}
                />
              </View>
              {expanded ? (
                <Text style={[styles.faqA, { color: colors.textSecondary }]}>{item.a}</Text>
              ) : null}
            </Card>
          );
        })}
      </View>

      <Card style={styles.contactCard}>
        <Text style={[styles.contactTitle, { color: colors.text }]}>Need direct assistance?</Text>
        <Text style={[styles.contactSub, { color: colors.textSecondary }]}>
          Reach us at {supportEmail} for troubleshooting, bug reports, or feedback.
        </Text>
        <Button
          title="Contact Support via Email"
          variant="outline"
          onPress={() => void Linking.openURL(`mailto:${supportEmail}?subject=BillKeeper%20Support`)}
          leftIcon={<Ionicons name="mail-outline" size={18} color={colors.primary} />}
        />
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
  aboutCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    marginBottom: SPACING.lg,
  },
  aboutTitle: {
    ...TYPOGRAPHY.h3,
  },
  aboutSub: {
    ...TYPOGRAPHY.caption,
  },
  sectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
  },
  faqList: {
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  faqCard: {
    gap: SPACING.sm,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
  },
  faqQ: {
    ...TYPOGRAPHY.bodyMedium,
    flex: 1,
  },
  faqA: {
    ...TYPOGRAPHY.caption,
    lineHeight: 20,
  },
  contactCard: {
    gap: SPACING.sm,
    marginBottom: SPACING.xxl,
  },
  contactTitle: {
    ...TYPOGRAPHY.h3,
  },
  contactSub: {
    ...TYPOGRAPHY.caption,
  },
});
