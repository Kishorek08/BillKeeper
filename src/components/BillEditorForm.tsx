import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useNavigation } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, ConfirmDialog, Input, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import { PAYMENT_METHOD_LABELS } from '@/constants/config';
import { findDuplicateBillCandidate } from '@/features/bills/billFilters';
import { savePdfAttachment } from '@/services/storage/attachmentService';
import { computeWarrantyExpiry, evaluateWarranty } from '@/features/warranties/warrantyEngine';
import {
  clearBillDraft,
  createEmptyBillDraft,
  hasMeaningfulDraftContent,
  saveBillDraft,
} from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { BillDraft, PaymentMethod } from '@/types/models';
import {
  formatBytes,
  getTodayCalendarDate,
  normalizeToCalendarDate,
  rupeesToPaise,
} from '@/utils/formatters';
import { billFormSchema } from '@/validation/schemas';

type BillFormValues = z.infer<typeof billFormSchema>;

const PAYMENT_OPTIONS: PaymentMethod[] = [
  'upi',
  'credit_card',
  'debit_card',
  'net_banking',
  'cash',
  'emi',
  'wallet',
  'other',
];

interface BillEditorFormProps {
  title: string;
  isEdit?: boolean;
}

export function BillEditorForm({ title, isEdit = false }: BillEditorFormProps) {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );
  const bills = useVaultStore((s) => s.bills);
  const activeDraft = useVaultStore((s) => s.activeDraft);
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);
  const saveBillFromDraft = useVaultStore((s) => s.saveBillFromDraft);
  const customCategories = useVaultStore((s) => s.customCategories);
  const categories = useVaultStore.getState().getAllCategories();

  const initialDraft = activeDraft ?? createEmptyBillDraft();
  const [saving, setSaving] = useState(false);
  const [duplicatePromptValues, setDuplicatePromptValues] = useState<BillFormValues | null>(null);
  const committedRef = useRef(false);
  const navigation = useNavigation();

  const {
    control,
    handleSubmit,
    watch,
    getValues,
    formState: { errors },
  } = useForm<BillFormValues>({
    resolver: zodResolver(billFormSchema),
    defaultValues: {
      merchantName: initialDraft.merchantName,
      merchantAddress: initialDraft.merchantAddress,
      merchantContact: initialDraft.merchantContact,
      invoiceNumber: initialDraft.invoiceNumber,
      gstin: initialDraft.gstin,
      purchaseDate: initialDraft.purchaseDate,
      totalAmountRupees: initialDraft.totalAmountRupees,
      taxAmountRupees: initialDraft.taxAmountRupees,
      paymentMethod: initialDraft.paymentMethod,
      notes: initialDraft.notes,
    },
  });

  const watched = watch();

  // Persist only genuine non-empty drafts silently; clear stale empty drafts
  useEffect(() => {
    if (!user?.uid || isEdit || committedRef.current) return;
    const t = setTimeout(() => {
      if (committedRef.current) return;
      const current = useVaultStore.getState().activeDraft ?? initialDraft;
      const updated: BillDraft = {
        ...current,
        ...watched,
        merchantAddress: watched.merchantAddress ?? '',
        merchantContact: watched.merchantContact ?? '',
        invoiceNumber: watched.invoiceNumber ?? '',
        notes: watched.notes ?? '',
        savedAt: new Date().toISOString(),
      };
      if (hasMeaningfulDraftContent(updated)) {
        void saveBillDraft(user.uid, updated);
      } else {
        void clearBillDraft(user.uid);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [watched, user?.uid, isEdit, initialDraft]);

  // Warn only when leaving with real unsaved input; empty forms close silently
  useEffect(() => {
    if (isEdit) return;
    const sub = navigation.addListener(
      'beforeRemove' as never,
      ((e: { preventDefault: () => void; data?: { action: never } }) => {
        if (committedRef.current) return;
        const values = getValues();
        const current = {
          ...(useVaultStore.getState().activeDraft ?? initialDraft),
          ...values,
          merchantAddress: values.merchantAddress ?? '',
          merchantContact: values.merchantContact ?? '',
          invoiceNumber: values.invoiceNumber ?? '',
          gstin: (values.gstin ?? '').toUpperCase(),
          notes: values.notes ?? '',
        };
        if (!hasMeaningfulDraftContent(current)) {
          if (user?.uid) void clearBillDraft(user.uid);
          return;
        }
        e.preventDefault();
        Alert.alert(
          'Discard unsaved bill?',
          'You have entered purchase details that have not been saved yet.',
          [
            { text: 'Keep Editing', style: 'cancel' },
            {
              text: 'Discard',
              style: 'destructive',
              onPress: () => {
                committedRef.current = true;
                if (user?.uid) void clearBillDraft(user.uid);
                setActiveDraft(null);
                if (e.data?.action) {
                  navigation.dispatch(e.data.action);
                }
              },
            },
          ]
        );
      }) as never
    );
    return sub;
  }, [navigation, isEdit, user?.uid, getValues, initialDraft, setActiveDraft]);

  const syncFormToDraft = (values: BillFormValues): BillDraft => {
    const current = useVaultStore.getState().activeDraft ?? initialDraft;
    const next: BillDraft = {
      ...current,
      merchantName: values.merchantName,
      merchantAddress: values.merchantAddress ?? '',
      merchantContact: values.merchantContact ?? '',
      invoiceNumber: values.invoiceNumber ?? '',
      gstin: values.gstin.toUpperCase(),
      purchaseDate: normalizeToCalendarDate(values.purchaseDate) ?? values.purchaseDate,
      totalAmountRupees: values.totalAmountRupees,
      taxAmountRupees: values.taxAmountRupees ?? '',
      paymentMethod: values.paymentMethod,
      notes: values.notes ?? '',
      savedAt: new Date().toISOString(),
    };
    setActiveDraft(next);
    return next;
  };

  const commitSave = async (values: BillFormValues) => {
    if (!user?.uid) return;
    const draft = syncFormToDraft(values);
    if (draft.products.length === 0 || !draft.products.some((p) => p.name.trim().length > 0)) {
      Alert.alert(
        'Add at least one product',
        'Please add a product to track warranty or purchase details.'
      );
      return;
    }

    setSaving(true);
    try {
      const { bill } = await saveBillFromDraft(user.uid, draft);
      committedRef.current = true;
      if (!isEdit) {
        await clearBillDraft(user.uid);
      }
      setActiveDraft(null);
      router.replace(`/bills/${bill.id}`);
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save bill.');
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = async (values: BillFormValues) => {
    const normalizedDate = normalizeToCalendarDate(values.purchaseDate) ?? values.purchaseDate;
    const dup = findDuplicateBillCandidate(
      bills,
      values.merchantName,
      values.invoiceNumber,
      normalizedDate,
      rupeesToPaise(values.totalAmountRupees),
      initialDraft.id
    );
    if (dup && !isEdit) {
      setDuplicatePromptValues(values);
      return;
    }
    await commitSave(values);
  };

  const handleOpenProductForm = (tempId?: string) => {
    const current = syncFormToDraft(watch());
    setActiveDraft(current);
    router.push({
      pathname: '/bills/product-form',
      params: tempId ? { tempId } : {},
    });
  };

  const handleRemoveProduct = (tempId: string) => {
    const current = useVaultStore.getState().activeDraft ?? initialDraft;
    if (current.products.length <= 1) {
      Alert.alert('Cannot Remove', 'A bill must contain at least one product.');
      return;
    }
    setActiveDraft({
      ...current,
      products: current.products.filter((p) => p.tempId !== tempId),
    });
  };

  const handleUpdateProductName = (tempId: string, name: string) => {
    const current = useVaultStore.getState().activeDraft ?? initialDraft;
    setActiveDraft({
      ...current,
      products: current.products.map((p) => (p.tempId === tempId ? { ...p, name } : p)),
    });
  };

  const handleAttachPhotoFromCamera = () => {
    syncFormToDraft(watch());
    router.push({
      pathname: '/scanner/camera',
      params: { appendToBillDraft: 'true' },
    });
  };

  const handleAttachFromGallery = async () => {
    syncFormToDraft(watch());
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert('Permission Needed', 'Grant gallery permission to attach a receipt photo.');
      return;
    }
    suppressAutoLockForExternalFlow();
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (!res.canceled && res.assets[0]?.uri) {
      router.push({
        pathname: '/scanner/preview',
        params: { imageUri: res.assets[0].uri, appendToBillDraft: 'true' },
      });
    }
  };

  const handleAttachPdf = async () => {
    if (!user?.uid) return;
    const current = syncFormToDraft(watch());
    suppressAutoLockForExternalFlow();
    const picked = await DocumentPicker.getDocumentAsync({
      type: 'application/pdf',
      copyToCacheDirectory: true,
    });
    if (picked.canceled || !picked.assets[0]?.uri) return;
    try {
      const saved = await savePdfAttachment({
        uid: user.uid,
        sourceUri: picked.assets[0].uri,
        originalName: picked.assets[0].name,
      });
      setActiveDraft({
        ...current,
        attachments: [
          ...current.attachments,
          {
            attachmentId: saved.attachmentId,
            fileName: saved.fileName,
            mimeType: saved.mimeType,
            sizeBytes: saved.sizeBytes,
            kind: saved.kind,
            createdAt: saved.createdAt,
          },
        ],
      });
    } catch (err) {
      Alert.alert('PDF Error', err instanceof Error ? err.message : 'Failed to attach PDF.');
    }
  };

  const handleRemoveAttachment = (attachmentId: string) => {
    const current = useVaultStore.getState().activeDraft ?? initialDraft;
    setActiveDraft({
      ...current,
      attachments: current.attachments.filter((a) => a.attachmentId !== attachmentId),
    });
  };

  const draftProducts = (activeDraft ?? initialDraft).products;
  const draftAttachments = (activeDraft ?? initialDraft).attachments;
  void customCategories;

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>BILL & MERCHANT</Text>
      <Controller
        control={control}
        name="merchantName"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Merchant / Store Name *"
            placeholder="e.g., Croma, Reliance Digital, Amazon"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.merchantName?.message}
          />
        )}
      />

      <View style={styles.row2}>
        <View style={styles.col}>
          <Controller
            control={control}
            name="purchaseDate"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Purchase Date *"
                placeholder="YYYY-MM-DD or DD/MM/YYYY"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.purchaseDate?.message}
              />
            )}
          />
        </View>
        <View style={styles.col}>
          <Controller
            control={control}
            name="totalAmountRupees"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Total Amount (₹) *"
                placeholder="e.g., 24999"
                keyboardType="decimal-pad"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.totalAmountRupees?.message}
              />
            )}
          />
        </View>
      </View>

      <View style={styles.row2}>
        <View style={styles.col}>
          <Controller
            control={control}
            name="invoiceNumber"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Invoice Number"
                placeholder="Optional"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
              />
            )}
          />
        </View>
        <View style={styles.col}>
          <Controller
            control={control}
            name="taxAmountRupees"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Tax / GST (₹)"
                placeholder="Optional"
                keyboardType="decimal-pad"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.taxAmountRupees?.message}
              />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="gstin"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Merchant GSTIN"
            placeholder="15-character GSTIN (optional)"
            autoCapitalize="characters"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.gstin?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="merchantContact"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Merchant Contact / Support"
            placeholder="Phone or email (optional)"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="merchantAddress"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Merchant Address"
            placeholder="Store location or address (optional)"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Text style={[styles.fieldLabel, { color: colors.text }]}>Payment Method</Text>
      <Controller
        control={control}
        name="paymentMethod"
        render={({ field: { value, onChange } }) => (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {PAYMENT_OPTIONS.map((pm) => {
              const selected = value === pm;
              return (
                <Pressable
                  key={pm}
                  onPress={() => onChange(pm)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: selected ? colors.primary : colors.surface,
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
                    {PAYMENT_METHOD_LABELS[pm]}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      />

      {/* Products Section */}
      <View style={styles.sectionHeader}>
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          PRODUCTS & WARRANTY ({draftProducts.length})
        </Text>
        <Pressable onPress={() => handleOpenProductForm()}>
          <Text style={[styles.addLink, { color: colors.primary }]}>+ Add Product</Text>
        </Pressable>
      </View>

      <View style={styles.productList}>
        {draftProducts.map((prod, idx) => {
          const cat = getCategoryById(categories, prod.categoryId);
          const watchedDate = normalizeToCalendarDate(watch('purchaseDate')) ?? getTodayCalendarDate();
          const draftWarranty = {
            type: prod.warrantyType,
            durationValue: Number.parseInt(prod.warrantyDurationValue, 10) || 0,
            durationUnit: prod.warrantyDurationUnit,
            customExpiryDate: prod.customExpiryDate || null,
            extendedDurationValue: Number.parseInt(prod.extendedDurationValue, 10) || undefined,
            extendedDurationUnit: prod.extendedDurationUnit,
            computedExpiryDate: null as string | null,
          };
          draftWarranty.computedExpiryDate = computeWarrantyExpiry(watchedDate, draftWarranty);
          const wEval = evaluateWarranty(watchedDate, draftWarranty);

          return (
            <Card key={prod.tempId} style={styles.productCard}>
              <View style={styles.prodCardHeader}>
                <Text style={[styles.prodBadgeLabel, { color: colors.textSecondary }]}>
                  {draftProducts.length > 1
                    ? `Item #${idx + 1} • ${cat.name}`
                    : `Primary Item • ${cat.name}`}
                </Text>
                <View style={styles.prodActions}>
                  <Pressable
                    onPress={() => handleOpenProductForm(prod.tempId)}
                    hitSlop={8}
                    style={[styles.editSpecsPill, { backgroundColor: colors.primarySoft }]}
                  >
                    <Ionicons name="options-outline" size={14} color={colors.primary} />
                    <Text style={[styles.editSpecsText, { color: colors.primary }]}>
                      Specs & Warranty
                    </Text>
                  </Pressable>
                  {draftProducts.length > 1 ? (
                    <Pressable onPress={() => handleRemoveProduct(prod.tempId)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={19} color={colors.danger} />
                    </Pressable>
                  ) : null}
                </View>
              </View>

              <Input
                label="Product / Item Name *"
                placeholder="e.g., Samsung Galaxy S26, Sony Headphones"
                value={prod.name}
                onChangeText={(text) => handleUpdateProductName(prod.tempId, text)}
                containerStyle={{ marginBottom: SPACING.xs }}
              />

              <Text style={[styles.prodMeta, { color: colors.textSecondary }]}>
                Qty {prod.quantity} • Coverage:{' '}
                {wEval.status === 'none'
                  ? 'No warranty'
                  : wEval.status === 'lifetime'
                    ? 'Lifetime'
                    : `${wEval.remainingLabel}${
                        wEval.expiryDateTimeLabel ? ` (until ${wEval.expiryDateTimeLabel})` : ''
                      }`}
              </Text>
            </Card>
          );
        })}
      </View>

      {/* Local Attachments Section */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
        LOCAL ATTACHMENTS ({draftAttachments.length})
      </Text>
      <View style={styles.attachBtnRow}>
        <Pressable
          onPress={handleAttachPhotoFromCamera}
          style={[styles.attachBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="camera-outline" size={18} color={colors.primary} />
          <Text style={[styles.attachBtnText, { color: colors.text }]}>Camera</Text>
        </Pressable>
        <Pressable
          onPress={() => void handleAttachFromGallery()}
          style={[styles.attachBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="images-outline" size={18} color={colors.secondary} />
          <Text style={[styles.attachBtnText, { color: colors.text }]}>Gallery</Text>
        </Pressable>
        <Pressable
          onPress={() => void handleAttachPdf()}
          style={[styles.attachBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="document-outline" size={18} color={colors.warning} />
          <Text style={[styles.attachBtnText, { color: colors.text }]}>PDF</Text>
        </Pressable>
      </View>

      {draftAttachments.map((att) => (
        <Card key={att.attachmentId} style={styles.attRowCard}>
          <View style={styles.attRow}>
            <Ionicons
              name={att.kind === 'pdf' ? 'document-text-outline' : 'image-outline'}
              size={20}
              color={colors.primary}
            />
            <View style={{ flex: 1 }}>
              <Text style={[styles.attName, { color: colors.text }]} numberOfLines={1}>
                {att.fileName}
              </Text>
              <Text style={[styles.attSize, { color: colors.textMuted }]}>
                {att.kind.toUpperCase()} • {formatBytes(att.sizeBytes)} • Saved on device
              </Text>
            </View>
            <Pressable onPress={() => handleRemoveAttachment(att.attachmentId)} hitSlop={8}>
              <Ionicons name="close-circle-outline" size={20} color={colors.danger} />
            </Pressable>
          </View>
        </Card>
      ))}

      <Controller
        control={control}
        name="notes"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Notes"
            placeholder="Delivery details, EMI info, or extra remarks"
            multiline
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Button
        title={isEdit ? 'Save Bill Changes' : 'Save Bill to Vault'}
        onPress={handleSubmit(onSubmit)}
        loading={saving}
      />

      <ConfirmDialog
        visible={duplicatePromptValues !== null}
        title="Possible Duplicate Bill"
        message="A bill with the same merchant and invoice number (or same date & amount) already exists. Save anyway?"
        confirmLabel="Save Anyway"
        onConfirm={() => {
          const vals = duplicatePromptValues;
          setDuplicatePromptValues(null);
          if (vals) void commitSave(vals);
        }}
        onCancel={() => setDuplicatePromptValues(null)}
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
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  addLink: {
    ...TYPOGRAPHY.captionMedium,
  },
  fieldLabel: {
    ...TYPOGRAPHY.captionMedium,
    marginBottom: 6,
  },
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  col: {
    flex: 1,
  },
  chipsRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
  },
  productList: {
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  productCard: {
    padding: SPACING.md,
  },
  prodCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  prodBadgeLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    flex: 1,
  },
  editSpecsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  editSpecsText: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
  },
  prodMeta: {
    ...TYPOGRAPHY.small,
    marginTop: 2,
  },
  prodActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  attachBtnRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  attachBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  attachBtnText: {
    ...TYPOGRAPHY.small,
  },
  attRowCard: {
    marginBottom: SPACING.sm,
    padding: SPACING.md,
  },
  attRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  attName: {
    ...TYPOGRAPHY.captionMedium,
  },
  attSize: {
    ...TYPOGRAPHY.small,
  },
});
