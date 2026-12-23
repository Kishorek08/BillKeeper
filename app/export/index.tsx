import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Screen, SegmentedControl } from '@/components/ui';
import { CLAIM_STATUS_LABELS } from '@/constants/config';
import {
  AnalyticsRangeKey,
  resolveRangeBounds,
} from '@/features/analytics/analyticsEngine';
import {
  exportClaimPdf,
  exportCompleteBillPdf,
  exportProductPdf,
  exportPurchaseHistoryPdf,
  exportPurchasesCsv,
  exportWarrantySummaryPdf,
  generateReportReferenceId,
} from '@/services/pdf/exportService';
import { resolveLocalAttachments } from '@/services/storage/attachmentService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN, formatINR } from '@/utils/formatters';

type ExportFormat = 'pdf' | 'csv';
type PdfReportType = 'history' | 'warranty' | 'bill' | 'product' | 'claim';

const PERIOD_OPTIONS: { key: AnalyticsRangeKey; label: string }[] = [
  { key: 'all_time', label: 'All Time' },
  { key: 'this_year', label: 'This Year' },
  { key: 'last_3_months', label: '3 Months' },
  { key: 'this_month', label: 'This Month' },
];

const REPORT_TYPES: {
  key: PdfReportType;
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    key: 'history',
    title: 'Purchase History',
    subtitle: 'Full ledger + category spend',
    icon: 'receipt-outline',
  },
  {
    key: 'warranty',
    title: 'Warranty Summary',
    subtitle: 'Coverage status & expiries',
    icon: 'shield-checkmark-outline',
  },
  {
    key: 'bill',
    title: 'Single Bill Dossier',
    subtitle: 'Invoice + original image',
    icon: 'document-attach-outline',
  },
  {
    key: 'product',
    title: 'Product Certificate',
    subtitle: 'Serial & warranty proof',
    icon: 'ribbon-outline',
  },
  {
    key: 'claim',
    title: 'Service Claim Log',
    subtitle: 'Issue summary & status',
    icon: 'construct-outline',
  },
];

export default function PdfExportScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();

  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [reportType, setReportType] = useState<PdfReportType>('history');
  const [period, setPeriod] = useState<AnalyticsRangeKey>('all_time');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [selectedBillId, setSelectedBillId] = useState<string | null>(null);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [selectedClaimId, setSelectedClaimId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    tone: 'success' | 'error';
    text: string;
  } | null>(null);

  const activeBills = useMemo(() => bills.filter((b) => !b.isDeleted), [bills]);
  const activeProducts = useMemo(() => products.filter((p) => !p.isDeleted), [products]);
  const activeClaims = useMemo(() => claims.filter((c) => !c.isDeleted), [claims]);

  const effectiveBill =
    activeBills.find((b) => b.id === selectedBillId) ?? activeBills[0] ?? null;
  const effectiveProduct =
    activeProducts.find((p) => p.id === selectedProductId) ?? activeProducts[0] ?? null;
  const effectiveClaim =
    activeClaims.find((c) => c.id === selectedClaimId) ?? activeClaims[0] ?? null;

  const filteredBills = useMemo(() => {
    const bounds = resolveRangeBounds(period);
    return activeBills.filter((b) => {
      if (bounds.startDate && b.purchaseDate < bounds.startDate) return false;
      if (bounds.endDate && b.purchaseDate > bounds.endDate) return false;
      if (
        selectedCategoryIds.length > 0 &&
        !selectedCategoryIds.includes(b.primaryCategoryId)
      ) {
        return false;
      }
      return true;
    });
  }, [activeBills, period, selectedCategoryIds]);

  const filteredBillIds = useMemo(
    () => new Set(filteredBills.map((b) => b.id)),
    [filteredBills]
  );

  const filteredProducts = useMemo(() => {
    if (period === 'all_time' && selectedCategoryIds.length === 0) return activeProducts;
    const bounds = resolveRangeBounds(period);
    return activeProducts.filter(
      (p) =>
        filteredBillIds.has(p.billId) ||
        (selectedCategoryIds.length === 0 &&
          (!bounds.startDate || p.purchaseDate >= bounds.startDate) &&
          (!bounds.endDate || p.purchaseDate <= bounds.endDate))
    );
  }, [activeProducts, filteredBillIds, period, selectedCategoryIds]);

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((x) => x !== catId) : [...prev, catId]
    );
  };

  const missingAttachmentsCount = useMemo(() => {
    if (!user?.uid) return 0;
    const targetBills =
      reportType === 'bill' && effectiveBill
        ? [effectiveBill]
        : reportType === 'product' && effectiveProduct
          ? activeBills.filter((b) => b.id === effectiveProduct.billId)
          : filteredBills;
    let missing = 0;
    for (const bill of targetBills) {
      if (bill.attachments.length === 0) continue;
      const resolved = resolveLocalAttachments(user.uid, bill.attachments);
      missing += resolved.filter((a) => !a.existsLocally).length;
    }
    return missing;
  }, [user, reportType, effectiveBill, effectiveProduct, activeBills, filteredBills]);

  const summary = useMemo(() => {
    const totalFilteredPaise = filteredBills.reduce((sum, b) => sum + b.totalAmountPaise, 0);
    if (format === 'csv') {
      return {
        records: `${filteredBills.length} bills`,
        value: formatINR(totalFilteredPaise),
        period: PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? 'All Time',
        canExport: filteredBills.length > 0,
      };
    }
    switch (reportType) {
      case 'history':
        return {
          records: `${filteredBills.length} ${filteredBills.length === 1 ? 'bill' : 'bills'}`,
          value: formatINR(totalFilteredPaise),
          period: PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? 'All Time',
          canExport: filteredBills.length > 0,
        };
      case 'warranty':
        return {
          records: `${filteredProducts.length} ${filteredProducts.length === 1 ? 'product' : 'products'}`,
          value: formatINR(
            filteredProducts.reduce((sum, p) => sum + p.unitPricePaise * p.quantity, 0)
          ),
          period: PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? 'All Time',
          canExport: filteredProducts.length > 0,
        };
      case 'bill':
        return {
          records: effectiveBill ? effectiveBill.merchantName : 'No bill selected',
          value: effectiveBill ? formatINR(effectiveBill.totalAmountPaise) : '₹0',
          period: effectiveBill ? formatDateIN(effectiveBill.purchaseDate) : '—',
          canExport: Boolean(effectiveBill && user?.uid),
        };
      case 'product':
        return {
          records: effectiveProduct ? effectiveProduct.name : 'No product selected',
          value: effectiveProduct
            ? formatINR(effectiveProduct.unitPricePaise * effectiveProduct.quantity)
            : '₹0',
          period: effectiveProduct ? formatDateIN(effectiveProduct.purchaseDate) : '—',
          canExport: Boolean(effectiveProduct && user?.uid),
        };
      case 'claim':
        return {
          records: effectiveClaim ? effectiveClaim.problemTitle : 'No claim selected',
          value: effectiveClaim ? CLAIM_STATUS_LABELS[effectiveClaim.status] : '—',
          period: effectiveClaim ? formatDateIN(effectiveClaim.claimDate) : '—',
          canExport: Boolean(effectiveClaim),
        };
    }
  }, [
    format,
    reportType,
    filteredBills,
    filteredProducts,
    effectiveBill,
    effectiveProduct,
    effectiveClaim,
    period,
    user?.uid,
  ]);

  const handleGenerate = async () => {
    setBusy(true);
    setStatusMessage(null);
    const meta = {
      userName: user?.displayName,
      userEmail: user?.email,
      periodLabel: PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? 'All Time',
      reportRef: generateReportReferenceId(),
    };

    try {
      if (format === 'csv') {
        await exportPurchasesCsv({
          bills: filteredBills,
          products: activeProducts,
          categories,
        });
        setStatusMessage({
          tone: 'success',
          text: `CSV exported cleanly (${filteredBills.length} bills, UTF-8 with ₹ support).`,
        });
        return;
      }

      if (reportType === 'history') {
        await exportPurchaseHistoryPdf({
          bills: filteredBills,
          products: activeProducts,
          categories,
          meta,
        });
      } else if (reportType === 'warranty') {
        await exportWarrantySummaryPdf({
          products: filteredProducts,
          bills: activeBills,
          categories,
          meta,
        });
      } else if (reportType === 'bill' && effectiveBill && user?.uid) {
        await exportCompleteBillPdf({
          uid: user.uid,
          bill: effectiveBill,
          products: activeProducts.filter((p) => p.billId === effectiveBill.id),
          claims: activeClaims,
          categories,
          meta: { ...meta, periodLabel: formatDateIN(effectiveBill.purchaseDate) },
        });
      } else if (reportType === 'product' && effectiveProduct && user?.uid) {
        await exportProductPdf({
          uid: user.uid,
          bill: activeBills.find((b) => b.id === effectiveProduct.billId),
          product: effectiveProduct,
          categories,
          meta: { ...meta, periodLabel: formatDateIN(effectiveProduct.purchaseDate) },
        });
      } else if (reportType === 'claim' && effectiveClaim) {
        await exportClaimPdf({
          claim: effectiveClaim,
          timeline: [],
          meta: { ...meta, periodLabel: formatDateIN(effectiveClaim.claimDate) },
        });
      }

      setStatusMessage({
        tone: 'success',
        text: `A4 PDF generated (Ref: ${meta.reportRef}) and ready to save or share.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate report.';
      setStatusMessage({ tone: 'error', text: msg });
      Alert.alert('Export Failed', msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Export Studio</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* Format Selection */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>EXPORT FORMAT</Text>
      <View style={styles.segmentWrap}>
        <SegmentedControl
          value={format}
          onChange={setFormat}
          options={[
            { key: 'pdf', label: 'A4 PDF Document' },
            { key: 'csv', label: 'CSV Spreadsheet' },
          ]}
        />
      </View>

      {/* PDF Report Type */}
      {format === 'pdf' ? (
        <>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>REPORT TYPE</Text>
          <View style={styles.typeGrid}>
            {REPORT_TYPES.map((item) => {
              const selected = reportType === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setReportType(item.key)}
                  style={[
                    styles.typeCard,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={styles.typeTop}>
                    <Ionicons
                      name={item.icon}
                      size={20}
                      color={selected ? colors.primary : colors.textSecondary}
                    />
                    {selected ? (
                      <Ionicons name="checkmark-circle" size={17} color={colors.primary} />
                    ) : null}
                  </View>
                  <Text style={[styles.typeTitle, { color: colors.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.typeSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {item.subtitle}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}

      {/* Filters for Aggregate Reports */}
      {format === 'csv' || reportType === 'history' || reportType === 'warranty' ? (
        <Card style={styles.configCard}>
          <Text style={[styles.configHeading, { color: colors.text }]}>Date Range & Categories</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {PERIOD_OPTIONS.map((opt) => {
              const selected = period === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setPeriod(opt.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={[styles.subLabel, { color: colors.textSecondary }]}>
            Filter Categories (optional — tap to include)
          </Text>
          <View style={styles.catWrap}>
            {categories.map((cat) => {
              const checked = selectedCategoryIds.includes(cat.id);
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => toggleCategory(cat.id)}
                  style={[
                    styles.checkPill,
                    {
                      backgroundColor: checked ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: checked ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={checked ? 'checkbox' : 'square-outline'}
                    size={15}
                    color={checked ? colors.primary : colors.textMuted}
                  />
                  <Text
                    style={[
                      styles.checkText,
                      { color: checked ? colors.primary : colors.textSecondary },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </Card>
      ) : null}

      {/* Individual Record Picker */}
      {format === 'pdf' && reportType === 'bill' ? (
        <Card style={styles.configCard}>
          <Text style={[styles.configHeading, { color: colors.text }]}>Select Bill Record</Text>
          <View style={styles.pickerList}>
            {activeBills.slice(0, 12).map((b) => {
              const selected = effectiveBill?.id === b.id;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setSelectedBillId(b.id)}
                  style={[
                    styles.pickerRow,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]} numberOfLines={1}>
                      {b.merchantName}
                    </Text>
                    <Text style={[styles.pickerSub, { color: colors.textSecondary }]}>
                      {formatDateIN(b.purchaseDate)}
                      {b.invoiceNumber ? ` • #${b.invoiceNumber}` : ''}
                    </Text>
                  </View>
                  <Text style={[styles.pickerAmt, { color: colors.text }]}>
                    {formatINR(b.totalAmountPaise)}
                  </Text>
                </Pressable>
              );
            })}
            {activeBills.length === 0 ? (
              <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
                No saved bills available yet.
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}

      {format === 'pdf' && reportType === 'product' ? (
        <Card style={styles.configCard}>
          <Text style={[styles.configHeading, { color: colors.text }]}>Select Product</Text>
          <View style={styles.pickerList}>
            {activeProducts.slice(0, 12).map((p) => {
              const selected = effectiveProduct?.id === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() => setSelectedProductId(p.id)}
                  style={[
                    styles.pickerRow,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]} numberOfLines={1}>
                      {p.name}
                    </Text>
                    <Text style={[styles.pickerSub, { color: colors.textSecondary }]}>
                      {formatDateIN(p.purchaseDate)}
                    </Text>
                  </View>
                  <Text style={[styles.pickerAmt, { color: colors.text }]}>
                    {formatINR(p.unitPricePaise * p.quantity)}
                  </Text>
                </Pressable>
              );
            })}
            {activeProducts.length === 0 ? (
              <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
                No products saved yet.
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}

      {format === 'pdf' && reportType === 'claim' ? (
        <Card style={styles.configCard}>
          <Text style={[styles.configHeading, { color: colors.text }]}>Select Service Claim</Text>
          <View style={styles.pickerList}>
            {activeClaims.slice(0, 12).map((c) => {
              const selected = effectiveClaim?.id === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setSelectedClaimId(c.id)}
                  style={[
                    styles.pickerRow,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surfaceMuted,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.pickerTitle, { color: colors.text }]} numberOfLines={1}>
                      {c.problemTitle}
                    </Text>
                    <Text style={[styles.pickerSub, { color: colors.textSecondary }]}>
                      {c.productNameSnapshot} • {CLAIM_STATUS_LABELS[c.status]}
                    </Text>
                  </View>
                  <Ionicons
                    name={selected ? 'checkmark-circle' : 'chevron-forward'}
                    size={18}
                    color={selected ? colors.primary : colors.textMuted}
                  />
                </Pressable>
              );
            })}
            {activeClaims.length === 0 ? (
              <Text style={[styles.emptyHint, { color: colors.textMuted }]}>
                No service claims recorded yet.
              </Text>
            ) : null}
          </View>
        </Card>
      ) : null}

      {/* Pre-Export Live Summary */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>REPORT PREVIEW SUMMARY</Text>
      <Card style={[styles.summaryCard, { backgroundColor: colors.heroCard, borderColor: colors.border }]}>
        <View style={styles.summaryTopRow}>
          <Badge
            label={format === 'pdf' ? 'A4 Branded PDF' : 'UTF-8 CSV'}
            tone="primary"
          />
          <Text style={styles.summaryPeriod}>{summary.period}</Text>
        </View>
        <Text style={styles.summaryRecords} numberOfLines={1}>
          {summary.records}
        </Text>
        <Text style={styles.summaryValue}>{summary.value}</Text>
        <Text style={styles.summaryHint}>
          Includes official BillKeeper header, INR (₹) formatting, and offline verification.
        </Text>
      </Card>

      {missingAttachmentsCount > 0 ? (
        <Card
          style={[
            styles.noticeBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <View style={styles.noticeRow}>
            <Ionicons name="alert-circle-outline" size={18} color={colors.warning} />
            <Text style={[styles.noticeText, { color: colors.text }]}>
              {missingAttachmentsCount} original attachment(s) are not present on this device and will be noted inside the PDF report.
            </Text>
          </View>
        </Card>
      ) : null}

      {statusMessage ? (
        <Card
          style={[
            styles.noticeBanner,
            {
              backgroundColor:
                statusMessage.tone === 'success' ? colors.secondarySoft : colors.dangerSoft,
              borderColor:
                statusMessage.tone === 'success' ? colors.secondary : colors.danger,
            },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.text }]}>{statusMessage.text}</Text>
        </Card>
      ) : null}

      <Button
        title={format === 'pdf' ? 'Generate & Share PDF Report' : 'Export & Share CSV'}
        onPress={() => void handleGenerate()}
        loading={busy}
        disabled={!summary.canExport || busy}
        leftIcon={
          <Ionicons
            name={format === 'pdf' ? 'document-text-outline' : 'grid-outline'}
            size={18}
            color="#FFFFFF"
          />
        }
        style={{ marginBottom: SPACING.xxl }}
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
  sectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
  },
  segmentWrap: {
    marginBottom: SPACING.lg,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  typeCard: {
    width: '48.6%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  typeTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  typeTitle: {
    ...TYPOGRAPHY.captionMedium,
    fontWeight: '700',
  },
  typeSub: {
    ...TYPOGRAPHY.small,
  },
  configCard: {
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  configHeading: {
    ...TYPOGRAPHY.h3,
  },
  chipRow: {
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
    fontWeight: '600',
  },
  subLabel: {
    ...TYPOGRAPHY.small,
    marginTop: SPACING.xs,
  },
  catWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs,
  },
  checkPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  checkText: {
    ...TYPOGRAPHY.small,
  },
  pickerList: {
    gap: SPACING.xs,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    padding: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  pickerTitle: {
    ...TYPOGRAPHY.bodyMedium,
  },
  pickerSub: {
    ...TYPOGRAPHY.small,
  },
  pickerAmt: {
    ...TYPOGRAPHY.captionMedium,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  emptyHint: {
    ...TYPOGRAPHY.caption,
  },
  summaryCard: {
    marginBottom: SPACING.md,
    gap: 4,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  summaryPeriod: {
    ...TYPOGRAPHY.small,
    color: '#CBD5E1',
  },
  summaryRecords: {
    ...TYPOGRAPHY.h3,
    color: '#FFFFFF',
  },
  summaryValue: {
    ...TYPOGRAPHY.display,
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  summaryHint: {
    ...TYPOGRAPHY.small,
    color: '#94A3B8',
    marginTop: 2,
  },
  noticeBanner: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
  },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  noticeText: {
    flex: 1,
    ...TYPOGRAPHY.caption,
  },
});
