import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Input, Screen } from '@/components/ui';
import { computeWarrantyExpiry, evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { saveBillWithProductsBatch } from '@/services/firebase/firestoreService';
import {
  createEmptyBillDraft,
  createEmptyProductDraft,
  saveBillDraft,
} from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import {
  AttachmentMetadata,
  OcrExtractionResult,
  OcrFieldSuggestion,
} from '@/types/models';
import {
  getTodayCalendarDate,
  normalizeToCalendarDate,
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
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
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

  const isWarrantyDoc = parsedOcr?.documentKind === 'warranty_card';
  const activeProducts = useMemo(() => products.filter((p) => !p.isDeleted), [products]);

  const [merchantName, setMerchantName] = useState(parsedOcr?.merchantName.value ?? '');
  const [merchantAddress, setMerchantAddress] = useState(
    parsedOcr?.merchantAddress?.value ?? ''
  );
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
  const [warrantyMonths, setWarrantyMonths] = useState(
    parsedOcr?.warrantyMonths?.value ? String(parsedOcr.warrantyMonths.value) : ''
  );
  const [warrantyExpiryDate, setWarrantyExpiryDate] = useState(
    parsedOcr?.warrantyExpiryDate?.value ?? ''
  );
  const [returnWindowDays, setReturnWindowDays] = useState(
    parsedOcr?.returnWindowDays?.value ? String(parsedOcr.returnWindowDays.value) : ''
  );
  const [serviceContact, setServiceContact] = useState(
    parsedOcr?.serviceContact?.value ?? ''
  );
  const [registrationRef, setRegistrationRef] = useState(
    parsedOcr?.registrationRef?.value ?? ''
  );
  const [attachTargetProductId, setAttachTargetProductId] = useState<string>('');
  const [savingWarrantyLink, setSavingWarrantyLink] = useState(false);
  const [showRawText, setShowRawText] = useState(false);

  const liveWarrantyEval = useMemo(() => {
    const startNorm = normalizeToCalendarDate(purchaseDate.trim()) ?? getTodayCalendarDate();
    const expNorm = warrantyExpiryDate.trim()
      ? normalizeToCalendarDate(warrantyExpiryDate.trim())
      : null;
    const monthsInt = Number.parseInt(warrantyMonths.trim(), 10) || (expNorm ? 0 : 12);
    const w = {
      type: expNorm ? ('custom' as const) : ('manufacturer' as const),
      durationValue: monthsInt,
      durationUnit: monthsInt > 0 ? ('months' as const) : ('none' as const),
      customExpiryDate: expNorm,
      computedExpiryDate: expNorm,
    };
    if (!expNorm && monthsInt > 0) {
      w.computedExpiryDate = computeWarrantyExpiry(startNorm, w);
    }
    return evaluateWarranty(startNorm, w);
  }, [purchaseDate, warrantyMonths, warrantyExpiryDate]);

  const handleLinkToExistingProduct = async () => {
    if (!user?.uid || !attachTargetProductId) return;
    const targetProd = activeProducts.find((p) => p.id === attachTargetProductId);
    const parentBill = targetProd ? bills.find((b) => b.id === targetProd.billId) : undefined;
    if (!targetProd || !parentBill) {
      Alert.alert('Product Not Found', 'The selected product could not be located.');
      return;
    }

    Alert.alert(
      'Update Product Warranty?',
      `Attach this warranty document to "${targetProd.name}" and update its extracted serial/warranty details?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm Update',
          onPress: async () => {
            setSavingWarrantyLink(true);
            try {
              const now = new Date().toISOString();
              const monthsInt = Number.parseInt(warrantyMonths.trim(), 10);
              const expiryNorm = warrantyExpiryDate.trim()
                ? normalizeToCalendarDate(warrantyExpiryDate.trim())
                : null;
              const updatedBill = {
                ...parentBill,
                attachments: parsedAttachment
                  ? [...parentBill.attachments, parsedAttachment]
                  : parentBill.attachments,
                updatedAt: now,
              };
              const updatedProduct = {
                ...targetProd,
                brand: brand.trim() || targetProd.brand,
                modelNumber: modelNumber.trim() || targetProd.modelNumber,
                serialNumber: serialNumber.trim() || targetProd.serialNumber,
                notes: [targetProd.notes, registrationRef ? `Reg Ref: ${registrationRef}` : '']
                  .filter(Boolean)
                  .join('\n'),
                warranty: {
                  ...targetProd.warranty,
                  ...(Number.isFinite(monthsInt) && monthsInt > 0
                    ? { durationValue: monthsInt, durationUnit: 'months' as const }
                    : {}),
                  ...(expiryNorm
                    ? { type: 'custom' as const, customExpiryDate: expiryNorm, computedExpiryDate: expiryNorm }
                    : {}),
                  provider: brand.trim() || merchantName.trim() || targetProd.warranty.provider,
                  serviceCentreContact:
                    serviceContact.trim() || targetProd.warranty.serviceCentreContact,
                },
                updatedAt: now,
              };
              await saveBillWithProductsBatch(user.uid, updatedBill, [updatedProduct]);
              router.replace(`/bills/product/${targetProd.id}`);
            } catch (err) {
              Alert.alert(
                'Update Failed',
                err instanceof Error ? err.message : 'Could not update warranty record.'
              );
            } finally {
              setSavingWarrantyLink(false);
            }
          },
        },
      ]
    );
  };

  const handleContinueToBillEditor = async () => {
    const base = createEmptyBillDraft();
    const wDurationVal = warrantyMonths.trim() || '12';
    const expNorm = warrantyExpiryDate.trim()
      ? normalizeToCalendarDate(warrantyExpiryDate.trim()) ?? ''
      : '';
    const retDays = returnWindowDays.trim() || '7';

    const productsList =
      parsedOcr && parsedOcr.lineItems.length > 1
        ? parsedOcr.lineItems.map((item, idx) => ({
            ...createEmptyProductDraft(),
            name: idx === 0 && productName.trim() ? productName.trim() : item.name,
            quantity: item.quantity,
            unitPriceRupees: paiseToRupeesString(item.pricePaise),
            brand: idx === 0 ? brand.trim() : '',
            modelNumber: idx === 0 ? modelNumber.trim() : '',
            serialNumber: idx === 0 ? serialNumber.trim() : '',
            warrantyType: idx === 0 && expNorm ? ('custom' as const) : ('manufacturer' as const),
            warrantyDurationValue: idx === 0 ? wDurationVal : '12',
            warrantyDurationUnit: 'months' as const,
            customExpiryDate: idx === 0 ? expNorm : '',
            returnWindowDays: retDays,
            serviceCentreContact: idx === 0 ? serviceContact.trim() : '',
          }))
        : [
            {
              ...createEmptyProductDraft(),
              name: productName.trim() || merchantName.trim() || '',
              brand: brand.trim(),
              modelNumber: modelNumber.trim(),
              serialNumber: serialNumber.trim(),
              unitPriceRupees: totalRupees.trim(),
              warrantyType: expNorm ? ('custom' as const) : ('manufacturer' as const),
              warrantyDurationValue: wDurationVal,
              warrantyDurationUnit: 'months' as const,
              customExpiryDate: expNorm,
              returnWindowDays: retDays,
              serviceCentreContact: serviceContact.trim(),
              warrantyProvider: brand.trim() || merchantName.trim(),
            },
          ];

    const draft = {
      ...base,
      merchantName: merchantName.trim(),
      merchantAddress: merchantAddress.trim(),
      merchantContact: serviceContact.trim(),
      invoiceNumber: invoiceNumber.trim(),
      gstin: gstin.trim().toUpperCase(),
      purchaseDate:
        normalizeToCalendarDate(purchaseDate.trim()) ??
        purchaseDate.trim() ??
        getTodayCalendarDate(),
      totalAmountRupees: totalRupees.trim(),
      taxAmountRupees: taxRupees.trim(),
      paymentMethod: parsedOcr?.paymentMethod?.value ?? base.paymentMethod,
      notes: registrationRef.trim() ? `Warranty Reg Ref: ${registrationRef.trim()}` : '',
      attachments: parsedAttachment ? [parsedAttachment] : [],
      products: productsList,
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
        <Text style={[styles.title, { color: colors.text }]}>
          {isWarrantyDoc ? 'Review Warranty Details' : 'Review Extracted Details'}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <Card
        style={[
          styles.infoBanner,
          { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}40` },
        ]}
      >
        <View style={styles.infoRow}>
          <Ionicons name="sparkles-outline" size={18} color={colors.primary} />
          <Text style={[styles.infoText, { color: colors.text }]}>
            Verify highlighted fields below. Nothing is saved until you confirm.
          </Text>
        </View>
      </Card>

      {parsedOcr?.warnings.length ? (
        <Card
          style={[
            styles.warnBanner,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          {parsedOcr.warnings.map((w, idx) => (
            <Text key={idx} style={[styles.warnText, { color: colors.text }]}>
              • {w}
            </Text>
          ))}
        </Card>
      ) : null}

      {isWarrantyDoc && activeProducts.length > 0 ? (
        <Card style={styles.linkCard}>
          <Text style={[styles.fieldLabel, { color: colors.text }]}>
            Optional: Attach Warranty to Existing Product
          </Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={{ flexGrow: 0, marginTop: SPACING.xs }}
            contentContainerStyle={{ gap: SPACING.xs }}
          >
            {activeProducts.map((p) => {
              const selected = attachTargetProductId === p.id;
              return (
                <Pressable
                  key={p.id}
                  onPress={() =>
                    setAttachTargetProductId(selected ? '' : p.id)
                  }
                  style={[
                    styles.linkChip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surfaceMuted,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      ...TYPOGRAPHY.small,
                      color: selected ? '#FFFFFF' : colors.textSecondary,
                      fontWeight: '600',
                    }}
                  >
                    {p.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          {attachTargetProductId ? (
            <Button
              title="Update Selected Product Warranty"
              variant="secondary"
              loading={savingWarrantyLink}
              onPress={() => void handleLinkToExistingProduct()}
              style={{ marginTop: SPACING.sm }}
            />
          ) : null}
        </Card>
      ) : null}

      <FieldStatusRow
        label="Merchant / Provider Name"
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

      {!isWarrantyDoc ? (
        <>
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
        </>
      ) : null}

      <FieldStatusRow
        label="Purchase / Start Date (YYYY-MM-DD)"
        confidence={parsedOcr?.purchaseDate.confidence ?? 'missing'}
      />
      <Input
        placeholder="YYYY-MM-DD"
        value={purchaseDate}
        onChangeText={setPurchaseDate}
        highlightWarning={parsedOcr?.purchaseDate.confidence === 'missing'}
        helperText={
          parsedOcr?.purchaseDate.confidence === 'missing'
            ? 'Date not found on bill — enter real purchase date so remaining warranty is accurate'
            : undefined
        }
      />

      <FieldStatusRow
        label="Invoice / Reference Number"
        confidence={parsedOcr?.invoiceNumber.confidence ?? 'missing'}
      />
      <Input
        placeholder="Invoice / Bill No."
        value={invoiceNumber}
        onChangeText={setInvoiceNumber}
        highlightWarning={!isWarrantyDoc && parsedOcr?.invoiceNumber.confidence === 'missing'}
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

      <Input
        label="Merchant Address (Optional)"
        placeholder="Store or dealer address"
        value={merchantAddress}
        onChangeText={setMerchantAddress}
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

      <View style={styles.row2}>
        <View style={styles.col}>
          <Input
            label="Warranty (Months)"
            placeholder="e.g., 12"
            keyboardType="number-pad"
            value={warrantyMonths}
            onChangeText={setWarrantyMonths}
          />
        </View>
        <View style={styles.col}>
          <Input
            label="Return Window (Days)"
            placeholder="e.g., 7"
            keyboardType="number-pad"
            value={returnWindowDays}
            onChangeText={setReturnWindowDays}
          />
        </View>
      </View>

      <Input
        label="Warranty Expiry Date (Optional)"
        placeholder="YYYY-MM-DD"
        value={warrantyExpiryDate}
        onChangeText={setWarrantyExpiryDate}
      />

      {liveWarrantyEval.status !== 'none' ? (
        <Card
          style={[
            styles.warrantyPreviewCard,
            {
              backgroundColor:
                liveWarrantyEval.status === 'expired'
                  ? colors.dangerSoft
                  : liveWarrantyEval.status === 'expiring_soon'
                    ? colors.warningSoft
                    : colors.secondarySoft,
              borderColor:
                liveWarrantyEval.status === 'expired'
                  ? `${colors.danger}40`
                  : liveWarrantyEval.status === 'expiring_soon'
                    ? `${colors.warning}40`
                    : `${colors.secondary}40`,
            },
          ]}
        >
          <Text style={[styles.warrantyPreviewTitle, { color: colors.text }]}>
            Remaining Validity (as of today): {liveWarrantyEval.remainingLabel}
          </Text>
          {liveWarrantyEval.expiryDateTimeLabel ? (
            <Text style={[styles.warrantyPreviewSub, { color: colors.textSecondary }]}>
              Expires: {liveWarrantyEval.expiryDateTimeLabel}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <View style={styles.row2}>
        <View style={styles.col}>
          <Input
            label="Service Contact"
            placeholder="Phone or support email"
            value={serviceContact}
            onChangeText={setServiceContact}
          />
        </View>
        <View style={styles.col}>
          <Input
            label="Registration Ref"
            placeholder="Certificate / Reg No."
            value={registrationRef}
            onChangeText={setRegistrationRef}
          />
        </View>
      </View>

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
  linkCard: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
  },
  linkChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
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
  warrantyPreviewCard: {
    marginBottom: SPACING.md,
    padding: SPACING.md,
    gap: 2,
  },
  warrantyPreviewTitle: {
    ...TYPOGRAPHY.captionMedium,
  },
  warrantyPreviewSub: {
    ...TYPOGRAPHY.small,
  },
  rawText: {
    ...TYPOGRAPHY.small,
    lineHeight: 18,
  },
});
