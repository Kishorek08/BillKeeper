import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import { getRuntimeConfig } from '@/constants/config';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function HelpAndSupportScreen() {
  const { colors } = useTheme();
  const { supportEmail } = getRuntimeConfig();

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Help & Support</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.card}>
        <Text style={[styles.q, { color: colors.text }]}>
          Why are my bill images not visible on a new phone?
        </Text>
        <Text style={[styles.a, { color: colors.textSecondary }]}>
          BillKeeper keeps your receipt photos and PDFs strictly on-device for privacy and zero cloud storage fees. To move images to another device, create a Backup (.zip) in Settings → Backup & Restore and import it on your new phone.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.q, { color: colors.text }]}>
          Does BillKeeper work offline?
        </Text>
        <Text style={[styles.a, { color: colors.textSecondary }]}>
          Yes. Viewing cached bills, searching, adding/editing bills, scanning with on-device OCR, managing claims, and exporting PDFs all work offline. Changes sync automatically to Firestore when internet returns.
        </Text>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.q, { color: colors.text }]}>
          Why did PDF auto-extraction ask for manual entry?
        </Text>
        <Text style={[styles.a, { color: colors.textSecondary }]}>
          Digital e-commerce PDFs with selectable text can be parsed locally, whereas scanned image-only or encrypted PDFs cannot be parsed by ML Kit image OCR directly. Your PDF is still safely attached so you can enter details manually.
        </Text>
      </Card>

      <Button
        title={`Email Support (${supportEmail})`}
        onPress={() => void Linking.openURL(`mailto:${supportEmail}?subject=BillKeeper%20Support`)}
        leftIcon={<Ionicons name="mail-outline" size={18} color="#FFFFFF" />}
      />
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
    marginBottom: SPACING.md,
    gap: 6,
  },
  q: {
    ...TYPOGRAPHY.h3,
  },
  a: {
    ...TYPOGRAPHY.body,
    lineHeight: 21,
  },
});
