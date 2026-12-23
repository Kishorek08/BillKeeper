import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { warrantyTone } from '@/components/BillCard';
import { WarrantyProgressBar } from '@/components/WarrantyProgressBar';
import { Badge, Button, Card, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import {
  evaluateReturnWindow,
  evaluateWarranty,
  formatWarrantyDurationSummary,
} from '@/features/warranties/warrantyEngine';
import { exportProductPdf } from '@/services/pdf/exportService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN, formatINR } from '@/utils/formatters';

export default function ProductDetailsScreen() {
  const { colors } = useTheme();
  const { productId } = useLocalSearchParams<{ productId: string }>();
  const user = useAuthStore((s) => s.user);
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);

  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();

  const [exporting, setExporting] = useState(false);

  const product = products.find((p) => p.id === productId);
  const bill = product ? bills.find((b) => b.id === product.billId) : undefined;

  if (!product) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text style={[styles.missing, { color: colors.text }]}>
            Product record not found or deleted.
          </Text>
          <Button title="Go Back" onPress={() => router.back()} fullWidth={false} />
        </View>
      </Screen>
    );
  }

  const category = getCategoryById(categories, product.categoryId);
  const wEval = evaluateWarranty(product.purchaseDate, product.warranty, undefined, thresholdDays);
  const rEval = evaluateReturnWindow(product.purchaseDate, product.returnWindowDays);
  const productClaims = claims.filter((c) => c.productId === product.id && !c.isDeleted);

  const handleExport = async () => {
    if (!user?.uid) return;
    setExporting(true);
    try {
      await exportProductPdf({ uid: user.uid, bill, product, categories });
    } catch (err) {
      Alert.alert('Export Error', err instanceof Error ? err.message : 'Unable to export PDF.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Product Details</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.heroCard}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.prodName, { color: colors.text }]}>{product.name}</Text>
            <Text style={[styles.subText, { color: colors.textSecondary }]}>
              {[product.brand, product.modelNumber, category.name].filter(Boolean).join(' • ')}
            </Text>
          </View>
          <Badge label={wEval.statusLabel} tone={warrantyTone(wEval.status)} />
        </View>

        <View style={styles.progressWrap}>
          <WarrantyProgressBar
            status={wEval.status}
            progressRatio={wEval.progressRatio}
            remainingLabel={wEval.remainingLabel}
          />
        </View>

        <View style={[styles.grid, { borderTopColor: colors.border }]}>
          <InfoCell label="Purchased" value={formatDateIN(product.purchaseDate)} />
          <InfoCell label="Original Term" value={formatWarrantyDurationSummary(product.warranty)} />
          <InfoCell
            label="Remaining (Today)"
            value={wEval.remainingLabel}
          />
          <InfoCell
            label="Expires"
            value={wEval.expiryDateTimeLabel ?? wEval.remainingLabel}
          />
          <InfoCell
            label="Unit Price"
            value={product.unitPricePaise > 0 ? formatINR(product.unitPricePaise) : '—'}
          />
          <InfoCell label="Quantity" value={String(product.quantity)} />
          <InfoCell label="Serial / IMEI" value={product.serialNumber || '—'} />
        </View>
      </Card>

      {rEval.hasReturnWindow ? (
        <Card style={styles.returnCard}>
          <View style={styles.returnRow}>
            <Ionicons
              name="return-down-back-outline"
              size={22}
              color={rEval.isExpired ? colors.textMuted : colors.info}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.cardTitle, { color: colors.text }]}>Return Window</Text>
              <Text style={[styles.subText, { color: colors.textSecondary }]}>
                Deadline: {formatDateIN(rEval.deadlineDate)} • {rEval.label}
              </Text>
            </View>
          </View>
        </Card>
      ) : null}

      <Card style={styles.serviceCard}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Support & Merchant</Text>
        <Text style={[styles.detailLine, { color: colors.textSecondary }]}>
          Merchant: {bill?.merchantName ?? '—'}
        </Text>
        <Text style={[styles.detailLine, { color: colors.textSecondary }]}>
          Warranty Provider: {product.warranty.provider || 'Manufacturer / Standard'}
        </Text>
        <Text style={[styles.detailLine, { color: colors.textSecondary }]}>
          Service Centre: {product.warranty.serviceCentreContact || 'Not recorded'}
        </Text>
        <Text style={[styles.detailLine, { color: colors.textSecondary }]}>
          Reminders: {product.remindersEnabled ? 'Enabled' : 'Paused'}
        </Text>
        {product.notes ? (
          <Text style={[styles.detailLine, { color: colors.text }]}>Notes: {product.notes}</Text>
        ) : null}
      </Card>

      <View style={styles.actions}>
        <Button
          title="View Full Warranty Breakdown"
          variant="outline"
          onPress={() => router.push(`/warranties/${product.id}`)}
          leftIcon={<Ionicons name="shield-checkmark-outline" size={18} color={colors.primary} />}
        />
        <Button
          title={`File Service Claim (${productClaims.length} existing)`}
          onPress={() =>
            router.push({
              pathname: '/claims/new',
              params: { billId: product.billId, productId: product.id },
            })
          }
          leftIcon={<Ionicons name="construct-outline" size={18} color={colors.onPrimary} />}
        />
        <Button
          title="Export Warranty Certificate (PDF)"
          variant="outline"
          onPress={() => void handleExport()}
          loading={exporting}
          leftIcon={<Ionicons name="document-outline" size={18} color={colors.text} />}
        />
        {bill ? (
          <Button
            title="View Parent Bill"
            variant="ghost"
            onPress={() => router.push(`/bills/${bill.id}`)}
          />
        ) : null}
      </View>
    </Screen>
  );
}

function InfoCell({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.cell}>
      <Text style={[styles.cellLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.cellValue, { color: colors.text }]}>{value}</Text>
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
  missing: {
    ...TYPOGRAPHY.h3,
  },
  heroCard: {
    marginBottom: SPACING.md,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  prodName: {
    ...TYPOGRAPHY.h1,
  },
  subText: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  progressWrap: {
    marginTop: SPACING.lg,
  },
  grid: {
    marginTop: SPACING.lg,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  cell: {
    width: '46%',
  },
  cellLabel: {
    ...TYPOGRAPHY.small,
  },
  cellValue: {
    ...TYPOGRAPHY.bodyMedium,
  },
  returnCard: {
    marginBottom: SPACING.md,
  },
  returnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  serviceCard: {
    marginBottom: SPACING.lg,
    gap: 6,
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: 4,
  },
  detailLine: {
    ...TYPOGRAPHY.body,
  },
  actions: {
    gap: SPACING.md,
  },
});
