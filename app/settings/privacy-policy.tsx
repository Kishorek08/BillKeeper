import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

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

      <Card style={styles.card}>
        <Text style={[styles.heading, { color: colors.text }]}>1. On-Device Receipt Storage</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Original bill photos and imported PDF invoices remain strictly inside BillKeeper&apos;s private application directory on your Android device. BillKeeper never uploads your receipt images or PDFs to Firebase Storage or third-party AI servers.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>2. Cloud Synced Structured Data</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          When signed in, structured purchase metadata (merchant name, invoice number, dates, amounts, product warranty details, and claims) is synced to your user-scoped Cloud Firestore vault protected by Firebase Authentication and strict Firestore security rules.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>3. Offline On-Device OCR</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Text recognition runs completely offline on your device via Google ML Kit Text Recognition and local PDF stream parsing.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>4. Permissions</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          Camera, photo gallery, notifications, and biometric hardware access are requested only when you actively invoke those features.
        </Text>

        <Text style={[styles.heading, { color: colors.text }]}>5. Data Deletion</Text>
        <Text style={[styles.body, { color: colors.textSecondary }]}>
          You can delete individual bills permanently via Trash or wipe your entire account and cloud/local records from Settings → Delete Account & Data.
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
