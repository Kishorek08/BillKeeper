import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Input, Screen } from '@/components/ui';
import {
  createEmptyBillDraft,
  createEmptyProductDraft,
  saveBillDraft,
} from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  AttachmentMetadata,
  OcrExtractionResult,
  OcrFieldSuggestion,
} from '@/types/models';
import {
  getTodayCalendarDate,
  paiseToRupeesString,
} from '@/utils/formatters';

function confidenceTone(c: OcrFieldSuggestion<unknown>['confidence']) {
  if (c === 'high') return 'success' as const;
  if (c === 'medium') return 'primary' as const;
  if (c === 'low') return 'warning' as const;
  return 'danger' as const;
}

export default function OcrConfirmationScreen() {
  const { colors } = useTheme();
  const { ocrJson, attachmentJson } = useLocalSearchParams<{
    ocrJson?: string;
    attachmentJson?: string;
  }>();
  const user = useAuthStore((s) => s.user);
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);

  const parsedOcr = useMemo<OcrExtractionResult | null>(() => {
    try {
      return ocrJson ? (JSON.parse(ocrJson) as OcrExtractionResult) : null;
    } catch {
      return null;
    }
  }, [ocrJson]);

  const parsedAttachment = useMemo<AttachmentMetadata | null>(() => {
    try {
      return attachmentJson ? (JSON.parse(attachmentJson) as AttachmentMetadata) : null;
    } catch {
      return null;
    }
  }, [attachmentJson]);

  const [merchantName, setMerchantName] = useState(parsedOcr?.merchantName.value ?? '');
  const [purchaseDate, setPurchaseDate] = useState(
    parsedOcr?.purchaseDate.value ?? getTodayCalendarDate()
  );
  const [invoiceNumber, setInvoiceNumber] = useState(parsedOcr?.invoiceNumber.value ?? '');
  const [gstin, setGstin] = useState(parsedOcr?.gstin.value ?? '');
  const [totalRupees, setTotalRupees] = useState(
    paiseToRupeesString(parsedOcr?.totalAmountPaise.value)
  );
  const [taxRupees, setTaxRupees] = useState(
    paiseToRupeesString(parsedOcr?.taxAmountPaise.value)
  );
  const [productName, setProductName] = useState(parsedOcr?.productName.value ?? '');
  const [brand, setBrand] = useState(parsedOcr?.brand.value ?? '');
  const [modelNumber, setModelNumber] = useState(parsedOcr?.modelNumber.value ?? '');
  const [serialNumber, setSerialNumber] = useState(parsedOcr?.serialNumber.value ?? '');
  const [showRawText, setShowRawText] = useState(false);

  const handleContinueToBillEditor = async () => {
    const base = createEmptyBillDraft();
    const products =
      parsedOcr && parsedOcr.lineItems.length > 1
        ? parsedOcr.lineItems.map((item, idx) => ({
            ...createEmptyProductDraft(),
            name: idx === 0 && productName.trim() ? productName.trim() : item.name,
            quantity: item.quantity,
            unitPriceRupees: paiseToRupeesString(item.pricePaise),
            brand: idx === 0 ? brand.trim() : '',
            modelNumber: idx === 0 ? modelNumber.trim() : '',
            serialNumber: idx === 0 ? serialNumber.trim() : '',
          }))
        : [
            {
              ...createEmptyProductDraft(),
              name: productName.trim() || merchantName.trim() || 'Purchased Item',
              brand: brand.trim(),
              modelNumber: modelNumber.trim(),
              serialNumber: serialNumber.trim(),
              unitPriceRupees: totalRupees.trim(),
            },
          ];

    const draft = {
      ...base,
      merchantName: merchantName.trim(),
      invoiceNumber: invoiceNumber.trim(),
      gstin: gstin.trim().toUpperCase(),
      purchaseDate: purchaseDate.trim() || getTodayCalendarDate(),
      totalAmountRupees: totalRupees.trim(),
      taxAmountRupees: taxRupees.trim(),
      attachments: parsedAttachment ? [parsedAttachment] : [],
      products,
    };

    setActiveDraft(draft);
    if (user?.uid) {
      await saveBillDraft(user.uid, draft);
    }
    router.replace('/bills/new');
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Review Extracted Details</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={[styles.infoBanner, { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}40` }]}>
        <View style={styles.infoRow}>
          <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
          <Text style={[styles.infoText, { color: colors.text }]}>
            On-device OCR complete. Verify any highlighted field before saving — nothing is saved automatically.
          </Text>
        </View>
      </Card>

      {parsedOcr?.warnings.length ? (
        <Card style={[styles.warnBanner, { backgroundColor: colors.warningSoft, borderColor: colors.warning }]}>
          {parsedOcr.warnings.map((w, idx) => (
            <Text key={idx} style={[styles.warnText, { color: colors.text }]}>
              • {w}
            </Text>
          ))}
        </Card>
      ) : null}

      <FieldStatusRow
        label="Merchant / Shop Name"
        confidence={parsedOcr?.merchantName.confidence ?? 'missing'}
      />
      <Input
        placeholder="e.g., Croma Retail, Amazon Seller"
        value={merchantName}
        onChangeText={setMerchantName}
        highlightWarning={
          !merchantName.trim() || parsedOcr?.merchantName.confidence === 'low'
        }
      />

      <FieldStatusRow
        label="Total Amount (₹)"
        confidence={parsedOcr?.totalAmountPaise.confidence ?? 'missing'}
      />
      <Input
        placeholder="e.g., 24999"
        keyboardType="decimal-pad"
        value={totalRupees}
        onChangeText={setTotalRupees}
        highlightWarning={
          !totalRupees.trim() || parsedOcr?.totalAmountPaise.confidence === 'low'
        }
      />

      <FieldStatusRow
        label="Purchase Date (YYYY-MM-DD)"
        confidence={parsedOcr?.purchaseDate.confidence ?? 'missing'}
      />
      <Input
        placeholder="YYYY-MM-DD"
        value={purchaseDate}
        onChangeText={setPurchaseDate}
        highlightWarning={parsedOcr?.purchaseDate.confidence === 'missing'}
      />

      <FieldStatusRow
        label="Invoice Number"
        confidence={parsedOcr?.invoiceNumber.confidence ?? 'missing'}
      />
      <Input
        placeholder="Invoice / Bill No."
        value={invoiceNumber}
        onChangeText={setInvoiceNumber}
        highlightWarning={parsedOcr?.invoiceNumber.confidence === 'missing'}
      />

      <FieldStatusRow label="GSTIN" confidence={parsedOcr?.gstin.confidence ?? 'missing'} />
      <Input
        placeholder="15-digit GSTIN (optional)"
        autoCapitalize="characters"
        value={gstin}
        onChangeText={setGstin}
      />

      <FieldStatusRow
        label="Tax / GST Amount (₹)"
        confidence={parsedOcr?.taxAmountPaise.confidence ?? 'missing'}
      />
      <Input
        placeholder="Optional tax amount"
        keyboardType="decimal-pad"
        value={taxRupees}
        onChangeText={setTaxRupees}
      />

      <FieldStatusRow
        label="Primary Product Name"
        confidence={parsedOcr?.productName.confidence ?? 'missing'}
      />
      <Input
        placeholder="e.g., Samsung Galaxy Smartphone"
        value={productName}
        onChangeText={setProductName}
        highlightWarning={!productName.trim()}
      />

      <View style={styles.row2}>
        <View style={styles.col}>
          <Input label="Brand" placeholder="e.g., Samsung" value={brand} onChangeText={setBrand} />
        </View>
        <View style={styles.col}>
          <Input
            label="Model No."
            placeholder="Model"
            value={modelNumber}
            onChangeText={setModelNumber}
          />
        </View>
      </View>

      <Input
        label="Serial / IMEI Number"
        placeholder="Optional serial number"
        value={serialNumber}
        onChangeText={setSerialNumber}
      />

      {parsedOcr?.rawText ? (
        <View style={styles.rawSection}>
          <Button
            title={showRawText ? 'Hide Raw OCR Text' : 'View Raw OCR Text'}
            variant="ghost"
            onPress={() => setShowRawText((p) => !p)}
          />
          {showRawText ? (
            <Card>
              <Text style={[styles.rawText, { color: colors.textSecondary }]}>
                {parsedOcr.rawText}
              </Text>
            </Card>
          ) : null}
        </View>
      ) : null}

      <Button
        title="Continue to Warranty & Save"
        onPress={() => void handleContinueToBillEditor()}
        rightIcon={<Ionicons name="arrow-forward" size={18} color={colors.onPrimary} />}
      />
    </Screen>
  );
}

function FieldStatusRow({
  label,
  confidence,
}: {
  label: string;
  confidence: OcrFieldSuggestion<unknown>['confidence'];
}) {
  const { colors } = useTheme();
  const labelMap: Record<OcrFieldSuggestion<unknown>['confidence'], string> = {
    high: 'High match',
    medium: 'Detected',
    low: 'Verify',
    missing: 'Needs input',
  };
  return (
    <View style={styles.fieldHeader}>
      <Text style={[styles.fieldLabel, { color: colors.text }]}>{label}</Text>
      <Badge label={labelMap[confidence]} tone={confidenceTone(confidence)} />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  infoBanner: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  infoText: {
    flex: 1,
    ...TYPOGRAPHY.captionMedium,
  },
  warnBanner: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
    gap: 4,
  },
  warnText: {
    ...TYPOGRAPHY.caption,
  },
  fieldHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  fieldLabel: {
    ...TYPOGRAPHY.captionMedium,
  },
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  col: {
    flex: 1,
  },
  rawSection: {
    marginBottom: SPACING.lg,
  },
  rawText: {
    ...TYPOGRAPHY.small,
    lineHeight: 18,
  },
});
