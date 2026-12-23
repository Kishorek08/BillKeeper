import React, { useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, BottomSheetModal, Button, Card, Input, Screen } from '@/components/ui';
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
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  formatDateIN,
  formatINR,
  getTodayCalendarDate,
  normalizeToCalendarDate,
} from '@/utils/formatters';

type ExportFormat = 'pdf' | 'csv';
type PdfReportType = 'history' | 'warranty' | 'bill' | 'product' | 'claim';

const PERIOD_OPTIONS: { key: AnalyticsRangeKey; label: string }[] = [
  { key: 'this_month', label: 'This Month' },
  { key: 'last_month', label: 'Last Month' },
  { key: 'last_3_months', label: '3 Months' },
  { key: 'this_year', label: 'This Year' },
  { key: 'all_time', label: 'All Time' },
  { key: 'custom', label: 'Custom' },
];

const REPORT_TYPES: {
  key: PdfReportType;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'history', label: 'Purchase History', icon: 'receipt-outline' },
  { key: 'warranty', label: 'Warranty Summary', icon: 'shield-checkmark-outline' },
  { key: 'bill', label: 'Single Bill', icon: 'document-attach-outline' },
  { key: 'product', label: 'Product Proof', icon: 'ribbon-outline' },
  { key: 'claim', label: 'Service Claim', icon: 'construct-outline' },
];

export default function PdfExportScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();

  const [format, setFormat] = useState<ExportFormat>('pdf');
  const [reportType, setReportType] = useState<PdfReportType>('history');
  const [period, setPeriod] = useState<AnalyticsRangeKey>('all_time');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState(getTodayCalendarDate());
  const [customSheetOpen, setCustomSheetOpen] = useState(false);
  const [draftStart, setDraftStart] = useState('');
  const [draftEnd, setDraftEnd] = useState(getTodayCalendarDate());
  const [customError, setCustomError] = useState<string | null>(null);

  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [catSheetOpen, setCatSheetOpen] = useState(false);
  const [catSearch, setCatSearch] = useState('');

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

  const isAggregateReport = format === 'csv' || reportType === 'history' || reportType === 'warranty';

  const rangeBounds = useMemo(() => {
    const startNorm = customStart.trim() ? normalizeToCalendarDate(customStart) : null;
    const endNorm = customEnd.trim() ? normalizeToCalendarDate(customEnd) : null;
    return resolveRangeBounds(period, undefined, startNorm, endNorm);
  }, [period, customStart, customEnd]);

  const filteredBills = useMemo(() => {
    return activeBills.filter((b) => {
      if (rangeBounds.startDate && b.purchaseDate < rangeBounds.startDate) return false;
      if (rangeBounds.endDate && b.purchaseDate > rangeBounds.endDate) return false;
      if (
        selectedCategoryIds.length > 0 &&
        !selectedCategoryIds.includes(b.primaryCategoryId)
      ) {
        return false;
      }
      return true;
    });
  }, [activeBills, rangeBounds, selectedCategoryIds]);

  const filteredBillIds = useMemo(
    () => new Set(filteredBills.map((b) => b.id)),
    [filteredBills]
  );

  const filteredProducts = useMemo(() => {
    if (period === 'all_time' && selectedCategoryIds.length === 0) return activeProducts;
    return activeProducts.filter(
      (p) =>
        filteredBillIds.has(p.billId) ||
        (selectedCategoryIds.length === 0 &&
          (!rangeBounds.startDate || p.purchaseDate >= rangeBounds.startDate) &&
          (!rangeBounds.endDate || p.purchaseDate <= rangeBounds.endDate))
    );
  }, [activeProducts, filteredBillIds, period, rangeBounds, selectedCategoryIds]);

  const toggleCategory = (catId: string) => {
    setSelectedCategoryIds((prev) =>
      prev.includes(catId) ? prev.filter((x) => x !== catId) : [...prev, catId]
    );
  };

  const handleSelectPeriod = (key: AnalyticsRangeKey) => {
    if (key === 'custom') {
      setDraftStart(customStart || '2026-01-01');
      setDraftEnd(customEnd || getTodayCalendarDate());
      setCustomError(null);
      setCustomSheetOpen(true);
      return;
    }
    setPeriod(key);
  };

  const handleApplyCustomRange = () => {
    const normStart = normalizeToCalendarDate(draftStart.trim());
    const normEnd = normalizeToCalendarDate(draftEnd.trim());
    if (!normStart || !normEnd) {
      setCustomError('Enter valid dates as YYYY-MM-DD or DD/MM/YYYY.');
      return;
    }
    if (normStart > normEnd) {
      setCustomError('Start date cannot be after end date.');
      return;
    }
    setCustomStart(normStart);
    setCustomEnd(normEnd);
    setPeriod('custom');
    setCustomError(null);
    setCustomSheetOpen(false);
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

  const periodDisplayLabel = useMemo(() => {
    if (period === 'custom' && rangeBounds.startDate && rangeBounds.endDate) {
      return `${formatDateIN(rangeBounds.startDate)} – ${formatDateIN(rangeBounds.endDate)}`;
    }
    return PERIOD_OPTIONS.find((o) => o.key === period)?.label ?? 'All Time';
  }, [period, rangeBounds]);

  const summary = useMemo(() => {
    const totalFilteredPaise = filteredBills.reduce((sum, b) => sum + b.totalAmountPaise, 0);
    if (format === 'csv') {
      return {
        records: `${filteredBills.length} ${filteredBills.length === 1 ? 'bill' : 'bills'}`,
        value: formatINR(totalFilteredPaise),
        canExport: filteredBills.length > 0,
        emptyReason:
          filteredBills.length === 0
            ? 'No bills match the selected date range or categories.'
            : null,
      };
    }
    switch (reportType) {
      case 'history':
        return {
          records: `${filteredBills.length} ${filteredBills.length === 1 ? 'bill' : 'bills'}`,
          value: formatINR(totalFilteredPaise),
          canExport: filteredBills.length > 0,
          emptyReason:
            filteredBills.length === 0
              ? 'No bills match the selected date range or categories.'
              : null,
        };
      case 'warranty':
        return {
          records: `${filteredProducts.length} ${filteredProducts.length === 1 ? 'product' : 'products'}`,
          value: formatINR(
            filteredProducts.reduce((sum, p) => sum + p.unitPricePaise * p.quantity, 0)
          ),
          canExport: filteredProducts.length > 0,
          emptyReason:
            filteredProducts.length === 0
              ? 'No products match the selected filters.'
              : null,
        };
      case 'bill':
        return {
          records: effectiveBill ? effectiveBill.merchantName : 'No bill selected',
          value: effectiveBill ? formatINR(effectiveBill.totalAmountPaise) : '₹0',
          canExport: Boolean(effectiveBill && user?.uid),
          emptyReason: !effectiveBill ? 'Save at least one bill before exporting.' : null,
        };
      case 'product':
        return {
          records: effectiveProduct ? effectiveProduct.name : 'No product selected',
          value: effectiveProduct
            ? formatINR(effectiveProduct.unitPricePaise * effectiveProduct.quantity)
            : '₹0',
          canExport: Boolean(effectiveProduct && user?.uid),
          emptyReason: !effectiveProduct ? 'No saved products available to export.' : null,
        };
      case 'claim':
        return {
          records: effectiveClaim ? effectiveClaim.problemTitle : 'No claim selected',
          value: effectiveClaim ? CLAIM_STATUS_LABELS[effectiveClaim.status] : '—',
          canExport: Boolean(effectiveClaim),
          emptyReason: !effectiveClaim ? 'No service claims recorded yet.' : null,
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
    user?.uid,
  ]);

  const handleGenerate = async () => {
    setBusy(true);
    setStatusMessage(null);
    const meta = {
      userName: user?.displayName,
      userEmail: user?.email,
      periodLabel: periodDisplayLabel,
      reportRef: generateReportReferenceId(),
    };

    try {
      suppressAutoLockForExternalFlow();
      if (format === 'csv') {
        await exportPurchasesCsv({
          bills: filteredBills,
          products: activeProducts,
          categories,
        });
        setStatusMessage({
          tone: 'success',
          text: `CSV exported (${filteredBills.length} bills, UTF-8 with ₹ formatting).`,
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
        text: `PDF generated (Ref: ${meta.reportRef}) and ready to save or share.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to generate report.';
      setStatusMessage({ tone: 'error', text: msg });
      Alert.alert('Export Failed', msg);
    } finally {
      setBusy(false);
    }
  };

  const searchedCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter((c) => c.name.toLowerCase().includes(q));
  }, [categories, catSearch]);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Export Studio</Text>
        <View style={{ width: 24 }} />
      </View>

      {/* 1. Format */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>1. REPORT FORMAT</Text>
      <View style={styles.formatList}>
        {[
          {
            key: 'pdf' as const,
            title: 'PDF Report (A4)',
            sub: 'Branded statement with tables, warranties & receipt images',
            icon: 'document-text-outline' as const,
          },
          {
            key: 'csv' as const,
            title: 'CSV Spreadsheet',
            sub: 'Excel-ready purchase data with INR totals & GSTIN',
            icon: 'grid-outline' as const,
          },
        ].map((item) => {
          const selected = format === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => setFormat(item.key)}
              style={[
                styles.formatRow,
                {
                  backgroundColor: selected ? colors.primarySoft : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <View style={[styles.formatIcon, { backgroundColor: colors.surfaceMuted }]}>
                <Ionicons
                  name={item.icon}
                  size={20}
                  color={selected ? colors.primary : colors.textSecondary}
                />
              </View>
              <View style={styles.formatTextCol}>
                <Text style={[styles.formatTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={[styles.formatSub, { color: colors.textSecondary }]} numberOfLines={2}>
                  {item.sub}
                </Text>
              </View>
              <Ionicons
                name={selected ? 'radio-button-on' : 'radio-button-off'}
                size={20}
                color={selected ? colors.primary : colors.textMuted}
              />
            </Pressable>
          );
        })}
      </View>

      {/* PDF Report Type Chips */}
      {format === 'pdf' ? (
        <>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>2. DOCUMENT TYPE</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.hScroll}
            contentContainerStyle={styles.chipRow}
          >
            {REPORT_TYPES.map((item) => {
              const selected = reportType === item.key;
              return (
                <Pressable
                  key={item.key}
                  onPress={() => setReportType(item.key)}
                  style={[
                    styles.pillChip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={item.icon}
                    size={15}
                    color={selected ? '#FFFFFF' : colors.primary}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {/* 3 & 4: Date Range & Categories for Aggregate Exports */}
      {isAggregateReport ? (
        <>
          <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
            {format === 'pdf' ? '3. DATE RANGE' : '2. DATE RANGE'}
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.hScroll}
            contentContainerStyle={styles.chipRow}
          >
            {PERIOD_OPTIONS.map((opt) => {
              const selected = period === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => handleSelectPeriod(opt.key)}
                  style={[
                    styles.pillChip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {opt.key === 'custom' ? (
                    <Ionicons
                      name="calendar-outline"
                      size={14}
                      color={selected ? '#FFFFFF' : colors.primary}
                    />
                  ) : null}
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
          {period === 'custom' ? (
            <Pressable
              onPress={() => handleSelectPeriod('custom')}
              style={[
                styles.selectedRangePill,
                { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}40` },
              ]}
            >
              <Ionicons name="calendar-outline" size={15} color={colors.primary} />
              <Text style={[styles.selectedRangeText, { color: colors.primary }]}>
                {periodDisplayLabel} (Tap to edit)
              </Text>
            </Pressable>
          ) : null}

          <View style={styles.catSectionHeader}>
            <Text style={[styles.sectionLabelNoMargin, { color: colors.textSecondary }]}>
              {format === 'pdf' ? '4. CATEGORIES' : '3. CATEGORIES'}
              {selectedCategoryIds.length > 0 ? ` (${selectedCategoryIds.length} selected)` : ' (All)'}
            </Text>
            <Pressable onPress={() => setCatSheetOpen(true)} hitSlop={8}>
              <Text style={[styles.manageLink, { color: colors.primary }]}>Select Multi</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.hScroll}
            contentContainerStyle={styles.chipRow}
          >
            <Pressable
              onPress={() => setSelectedCategoryIds([])}
              style={[
                styles.pillChip,
                {
                  backgroundColor: selectedCategoryIds.length === 0 ? colors.primary : colors.surface,
                  borderColor: selectedCategoryIds.length === 0 ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: selectedCategoryIds.length === 0 ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                All Categories
              </Text>
            </Pressable>
            {categories.map((cat) => {
              const selected = selectedCategoryIds.includes(cat.id);
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => toggleCategory(cat.id)}
                  style={[
                    styles.pillChip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name={(cat.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
                    size={14}
                    color={selected ? '#FFFFFF' : cat.color}
                  />
                  <Text
                    style={[
                      styles.chipText,
                      { color: selected ? '#FFFFFF' : colors.textSecondary },
                    ]}
                  >
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </>
      ) : null}

      {/* Single Record Pickers */}
      {format === 'pdf' && reportType === 'bill' ? (
        <Card style={styles.pickerCard}>
          <Text style={[styles.pickerHeading, { color: colors.text }]}>Select Bill</Text>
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
        </Card>
      ) : null}

      {format === 'pdf' && reportType === 'product' ? (
        <Card style={styles.pickerCard}>
          <Text style={[styles.pickerHeading, { color: colors.text }]}>Select Product</Text>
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
        </Card>
      ) : null}

      {format === 'pdf' && reportType === 'claim' ? (
        <Card style={styles.pickerCard}>
          <Text style={[styles.pickerHeading, { color: colors.text }]}>Select Service Claim</Text>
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
        </Card>
      ) : null}

      {/* 5. Preview Summary */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>REPORT SUMMARY</Text>
      <Card
        style={[
          styles.summaryCard,
          { backgroundColor: colors.heroCard, borderColor: colors.heroCardBorder },
        ]}
      >
        <View style={styles.summaryTop}>
          <Badge label={format === 'pdf' ? 'A4 Branded PDF' : 'UTF-8 CSV'} tone="primary" />
          <Text style={[styles.summaryPeriod, { color: colors.heroSubtext }]} numberOfLines={1}>
            {periodDisplayLabel}
          </Text>
        </View>
        <Text style={[styles.summaryRecords, { color: colors.heroText }]} numberOfLines={1}>
          {summary.records}
        </Text>
        <Text style={[styles.summaryValue, { color: colors.heroText }]}>{summary.value}</Text>
      </Card>

      {summary.emptyReason ? (
        <Text style={[styles.emptyReason, { color: colors.warning }]}>{summary.emptyReason}</Text>
      ) : null}

      {missingAttachmentsCount > 0 ? (
        <Card
          style={[
            styles.noticeBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <Text style={[styles.noticeText, { color: colors.text }]}>
            {missingAttachmentsCount} original attachment(s) are not present on this device and will be indicated inside the PDF.
          </Text>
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
        title={format === 'pdf' ? 'Generate & Share Report' : 'Export CSV Spreadsheet'}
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

      {/* Custom Date Range Sheet */}
      <BottomSheetModal
        visible={customSheetOpen}
        onClose={() => setCustomSheetOpen(false)}
        title="Custom Date Range"
        subtitle="Enter start and end dates (YYYY-MM-DD or DD/MM/YYYY)"
        footer={<Button title="Apply Date Range" onPress={handleApplyCustomRange} />}
      >
        <View style={{ gap: SPACING.sm }}>
          <Input
            label="Start Date"
            placeholder="2026-01-01"
            value={draftStart}
            onChangeText={setDraftStart}
          />
          <Input
            label="End Date"
            placeholder="2026-12-31"
            value={draftEnd}
            onChangeText={setDraftEnd}
          />
          {customError ? (
            <Text style={[styles.errorText, { color: colors.danger }]}>{customError}</Text>
          ) : null}
        </View>
      </BottomSheetModal>

      {/* Searchable Multi-Select Categories Sheet */}
      <BottomSheetModal
        visible={catSheetOpen}
        onClose={() => setCatSheetOpen(false)}
        title="Select Categories"
        subtitle="Filter report by one or more product categories"
        footer={
          <View style={{ flexDirection: 'row', gap: SPACING.md }}>
            <View style={{ flex: 1 }}>
              <Button
                title="Clear"
                variant="outline"
                onPress={() => setSelectedCategoryIds([])}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button
                title="Select All"
                variant="outline"
                onPress={() => setSelectedCategoryIds(categories.map((c) => c.id))}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Button title="Done" onPress={() => setCatSheetOpen(false)} />
            </View>
          </View>
        }
      >
        <View style={{ gap: SPACING.sm }}>
          <View
            style={[
              styles.sheetSearch,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}
          >
            <Ionicons name="search-outline" size={16} color={colors.textMuted} />
            <TextInput
              placeholder="Search categories..."
              placeholderTextColor={colors.textMuted}
              value={catSearch}
              onChangeText={setCatSearch}
              style={{ flex: 1, color: colors.text, ...TYPOGRAPHY.body }}
            />
          </View>
          {searchedCategories.map((cat) => {
            const selected = selectedCategoryIds.includes(cat.id);
            return (
              <Pressable
                key={cat.id}
                onPress={() => toggleCategory(cat.id)}
                style={[
                  styles.sheetCatRow,
                  {
                    backgroundColor: selected ? colors.primarySoft : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={(cat.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
                  size={17}
                  color={cat.color}
                />
                <Text style={[styles.sheetCatName, { color: colors.text }]}>{cat.name}</Text>
                <Ionicons
                  name={selected ? 'checkbox' : 'square-outline'}
                  size={19}
                  color={selected ? colors.primary : colors.textMuted}
                />
              </Pressable>
            );
          })}
        </View>
      </BottomSheetModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.xs,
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
    marginTop: SPACING.sm,
  },
  sectionLabelNoMargin: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  formatList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  formatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.lg,
    borderWidth: 1,
    overflow: 'hidden',
  },
  formatTextCol: {
    flex: 1,
    minWidth: 0,
  },
  formatIcon: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  formatTitle: {
    ...TYPOGRAPHY.bodyMedium,
    fontWeight: '600',
  },
  formatSub: {
    ...TYPOGRAPHY.small,
    fontWeight: '400',
    marginTop: 1,
  },
  hScroll: {
    flexGrow: 0,
    maxHeight: 44,
    marginBottom: SPACING.md,
  },
  chipRow: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: 2,
    paddingRight: SPACING.md,
  },
  pillChip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 36,
    gap: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  selectedRangePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
    marginBottom: SPACING.md,
  },
  selectedRangeText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  catSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  manageLink: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
  },
  pickerCard: {
    gap: SPACING.xs,
    marginBottom: SPACING.md,
  },
  pickerHeading: {
    ...TYPOGRAPHY.h3,
    marginBottom: 4,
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
  summaryCard: {
    marginBottom: SPACING.md,
    gap: 4,
    overflow: 'hidden',
  },
  summaryTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: 4,
  },
  summaryPeriod: {
    ...TYPOGRAPHY.small,
    flexShrink: 1,
    textAlign: 'right',
  },
  summaryRecords: {
    ...TYPOGRAPHY.h3,
  },
  summaryValue: {
    ...TYPOGRAPHY.display,
    fontVariant: ['tabular-nums'],
  },
  emptyReason: {
    ...TYPOGRAPHY.captionMedium,
    marginBottom: SPACING.md,
  },
  noticeBanner: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
  },
  noticeText: {
    ...TYPOGRAPHY.caption,
  },
  errorText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  sheetSearch: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 42,
  },
  sheetCatRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  sheetCatName: {
    flex: 1,
    ...TYPOGRAPHY.bodyMedium,
  },
});
