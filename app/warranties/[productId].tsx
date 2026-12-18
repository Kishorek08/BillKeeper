import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { warrantyTone } from '@/components/BillCard';
import { WarrantyProgressBar } from '@/components/WarrantyProgressBar';
import { Badge, Button, Card, Screen } from '@/components/ui';
import {
  evaluateReturnWindow,
  evaluateWarranty,
  formatWarrantyDurationSummary,
} from '@/features/warranties/warrantyEngine';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN } from '@/utils/formatters';

export default function WarrantyDetailsScreen() {
  const { colors } = useTheme();
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const products = useVaultStore((s) => s.products);
  const bills = useVaultStore((s) => s.bills);

  const product = products.find((p) => p.id === productId);
  const bill = product ? bills.find((b) => b.id === product.billId) : undefined;

  if (!product) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text style={[styles.title, { color: colors.text }]}>Warranty record not found.</Text>
          <Button title="Go Back" onPress={() => router.back()} fullWidth={false} />
        </View>
      </Screen>
    );
  }

  const wEval = evaluateWarranty(product.purchaseDate, product.warranty, undefined, thresholdDays);
  const rEval = evaluateReturnWindow(product.purchaseDate, product.returnWindowDays);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Warranty Details</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.card}>
        <View style={styles.topRow}>
          <Text style={[styles.title, { color: colors.text, flex: 1 }]}>{product.name}</Text>
          <Badge label={wEval.statusLabel} tone={warrantyTone(wEval.status)} />
        </View>

        <View style={styles.rows}>
          <DetailRow label="Purchased" value={formatDateIN(product.purchaseDate)} />
          <DetailRow label="Warranty" value={formatWarrantyDurationSummary(product.warranty)} />
          <DetailRow
            label="Expires"
            value={wEval.expiryDate ? formatDateIN(wEval.expiryDate) : wEval.remainingLabel}
          />
          <DetailRow
            label="Remaining"
            value={
              wEval.remainingDays !== null && wEval.remainingDays >= 0
                ? `${wEval.remainingDays} ${wEval.remainingDays === 1 ? 'day' : 'days'}`
                : wEval.remainingLabel
            }
          />
          <DetailRow label="Status" value={wEval.statusLabel} />
          <DetailRow label="Warranty Type" value={product.warranty.type.toUpperCase()} />
          <DetailRow
            label="Provider"
            value={product.warranty.provider || bill?.merchantName || 'Manufacturer'}
          />
          {product.warranty.extendedProvider ? (
            <DetailRow label="Extended Provider" value={product.warranty.extendedProvider} />
          ) : null}
          <DetailRow
            label="Service Centre"
            value={product.warranty.serviceCentreContact || 'Not specified'}
          />
        </View>

        <View style={styles.progressSpacer}>
          <WarrantyProgressBar
            status={wEval.status}
            progressRatio={wEval.progressRatio}
            remainingLabel={wEval.remainingLabel}
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>Return Deadline</Text>
        <Text style={[styles.bodyText, { color: colors.textSecondary }]}>
          {rEval.hasReturnWindow
            ? `Return window closes on ${formatDateIN(rEval.deadlineDate)} (${rEval.label}).`
            : 'No return window recorded for this product.'}
        </Text>
      </Card>

      <View style={styles.actions}>
        <Button
          title="Start Warranty Claim"
          onPress={() =>
            router.push({
              pathname: '/claims/new',
              params: { billId: product.billId, productId: product.id },
            })
          }
        />
        <Button
          title="Open Product Details"
          variant="outline"
          onPress={() => router.push(`/bills/product/${product.id}`)}
        />
      </View>
    </Screen>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.detailRow, { borderBottomColor: colors.border }]}>
      <Text style={[styles.detailLabel, { color: colors.textSecondary }]}>{label}</Text>
      <Text style={[styles.detailValue, { color: colors.text }]}>{value}</Text>
    </View>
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
  headerTitle: {
    ...TYPOGRAPHY.h2,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  card: {
    marginBottom: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h1,
  },
  rows: {
    gap: SPACING.xs,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  detailLabel: {
    ...TYPOGRAPHY.body,
  },
  detailValue: {
    ...TYPOGRAPHY.bodyMedium,
    maxWidth: '60%',
    textAlign: 'right',
  },
  progressSpacer: {
    marginTop: SPACING.lg,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.xs,
  },
  bodyText: {
    ...TYPOGRAPHY.body,
  },
  actions: {
    gap: SPACING.md,
  },
});
