import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, Input, Screen } from '@/components/ui';
import { computeWarrantyExpiry, evaluateWarranty } from '@/features/warranties/warrantyEngine';
import {
  createEmptyBillDraft,
  createEmptyProductDraft,
} from '@/services/storage/draftService';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { WarrantyDurationUnit, WarrantyType } from '@/types/models';
import { getTodayCalendarDate, normalizeToCalendarDate } from '@/utils/formatters';
import { productFormSchema } from '@/validation/schemas';

type ProductFormValues = z.infer<typeof productFormSchema>;

const WARRANTY_TYPES: Array<{ key: WarrantyType; label: string }> = [
  { key: 'manufacturer', label: 'Manufacturer' },
  { key: 'seller', label: 'Seller' },
  { key: 'extended', label: 'Extended' },
  { key: 'replacement', label: 'Replacement' },
  { key: 'custom', label: 'Custom Date' },
];

const DURATION_UNITS: Array<{ key: WarrantyDurationUnit; label: string }> = [
  { key: 'months', label: 'Months' },
  { key: 'years', label: 'Years' },
  { key: 'days', label: 'Days' },
  { key: 'lifetime', label: 'Lifetime' },
  { key: 'none', label: 'None' },
];

export default function ProductFormScreen() {
  const { colors } = useTheme();
  const { tempId } = useLocalSearchParams<{ tempId?: string }>();
  const activeDraft = useVaultStore((s) => s.activeDraft) ?? createEmptyBillDraft();
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);
  const categories = useVaultStore.getState().getAllCategories();

  const existingItem = tempId
    ? activeDraft.products.find((p) => p.tempId === tempId)
    : undefined;
  const defaults = existingItem ?? createEmptyProductDraft();

  const [extValue, setExtValue] = useState(defaults.extendedDurationValue);
  const [extUnit, setExtUnit] = useState<WarrantyDurationUnit>(defaults.extendedDurationUnit);
  const [extProvider, setExtProvider] = useState(defaults.extendedProvider);

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      name: defaults.name,
      brand: defaults.brand,
      modelNumber: defaults.modelNumber,
      serialNumber: defaults.serialNumber,
      categoryId: defaults.categoryId,
      quantity: defaults.quantity,
      unitPriceRupees: defaults.unitPriceRupees,
      warrantyType: defaults.warrantyType,
      warrantyDurationUnit: defaults.warrantyDurationUnit,
      warrantyDurationValue: defaults.warrantyDurationValue,
      warrantyProvider: defaults.warrantyProvider,
      customExpiryDate: defaults.customExpiryDate,
      returnWindowDays: defaults.returnWindowDays,
      serviceCentreContact: defaults.serviceCentreContact,
      remindersEnabled: defaults.remindersEnabled,
      notes: defaults.notes,
    },
  });

  const warrantyType = watch('warrantyType');
  const warrantyUnit = watch('warrantyDurationUnit');
  const warrantyValStr = watch('warrantyDurationValue');
  const customExpiryStr = watch('customExpiryDate');

  const liveWarrantyEval = (() => {
    const startNorm =
      normalizeToCalendarDate(activeDraft.purchaseDate) ?? getTodayCalendarDate();
    const expNorm = customExpiryStr?.trim()
      ? normalizeToCalendarDate(customExpiryStr.trim())
      : null;
    const durVal = Number.parseInt(warrantyValStr ?? '0', 10) || 0;
    const extVal = Number.parseInt(extValue.trim(), 10) || 0;
    const w = {
      type: warrantyType,
      durationValue: durVal,
      durationUnit: warrantyUnit,
      customExpiryDate: expNorm,
      extendedDurationValue: extVal > 0 ? extVal : undefined,
      extendedDurationUnit: extVal > 0 ? extUnit : ('none' as const),
      computedExpiryDate: null as string | null,
    };
    w.computedExpiryDate = computeWarrantyExpiry(startNorm, w);
    return evaluateWarranty(startNorm, w);
  })();

  const onSaveProduct = (values: ProductFormValues) => {
    const updatedDraftItem = {
      ...defaults,
      name: values.name,
      brand: values.brand ?? '',
      modelNumber: values.modelNumber ?? '',
      serialNumber: values.serialNumber ?? '',
      categoryId: values.categoryId,
      quantity: values.quantity,
      unitPriceRupees: values.unitPriceRupees ?? '',
      warrantyType: values.warrantyType,
      warrantyDurationValue: values.warrantyDurationValue,
      warrantyDurationUnit: values.warrantyDurationUnit,
      warrantyProvider: values.warrantyProvider ?? '',
      customExpiryDate: values.customExpiryDate ?? '',
      extendedDurationValue: extValue.trim(),
      extendedDurationUnit: extValue.trim() ? extUnit : 'none',
      extendedProvider: extProvider.trim(),
      returnWindowDays: values.returnWindowDays,
      serviceCentreContact: values.serviceCentreContact ?? '',
      remindersEnabled: values.remindersEnabled,
      notes: values.notes ?? '',
    };

    const exists = activeDraft.products.some((p) => p.tempId === updatedDraftItem.tempId);
    const nextProducts = exists
      ? activeDraft.products.map((p) =>
          p.tempId === updatedDraftItem.tempId ? updatedDraftItem : p
        )
      : [...activeDraft.products, updatedDraftItem];

    setActiveDraft({
      ...activeDraft,
      products: nextProducts,
    });
    router.back();
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>
          {existingItem ? 'Edit Product' : 'Add Product'}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <Controller
        control={control}
        name="name"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Product Name *"
            placeholder="e.g., Samsung Galaxy S26 256GB"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.name?.message}
          />
        )}
      />

      <View style={styles.row2}>
        <View style={styles.col}>
          <Controller
            control={control}
            name="brand"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Brand"
                placeholder="e.g., Samsung"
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
            name="modelNumber"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Model No."
                placeholder="Optional"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
              />
            )}
          />
        </View>
      </View>

      <Controller
        control={control}
        name="serialNumber"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Serial / IMEI Number"
            placeholder="Required by many service centres"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Text style={[styles.label, { color: colors.text }]}>Category</Text>
      <Controller
        control={control}
        name="categoryId"
        render={({ field: { value, onChange } }) => (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {categories.map((cat) => {
              const selected = value === cat.id;
              return (
                <Pressable
                  key={cat.id}
                  onPress={() => onChange(cat.id)}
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
                    {cat.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      />

      <View style={styles.row2}>
        <View style={styles.col}>
          <Controller
            control={control}
            name="quantity"
            render={({ field: { onChange, value } }) => (
              <Input
                label="Quantity *"
                keyboardType="number-pad"
                value={String(value)}
                onChangeText={(txt) => onChange(Number(txt.replace(/\D/g, '')) || 1)}
                error={errors.quantity?.message}
              />
            )}
          />
        </View>
        <View style={styles.col}>
          <Controller
            control={control}
            name="unitPriceRupees"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Unit Price (₹)"
                placeholder="Optional"
                keyboardType="decimal-pad"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
              />
            )}
          />
        </View>
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Warranty Type</Text>
      <Controller
        control={control}
        name="warrantyType"
        render={({ field: { value, onChange } }) => (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipsRow}
          >
            {WARRANTY_TYPES.map((wt) => {
              const selected = value === wt.key;
              return (
                <Pressable
                  key={wt.key}
                  onPress={() => onChange(wt.key)}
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
                    {wt.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}
      />

      {warrantyType === 'custom' ? (
        <Controller
          control={control}
          name="customExpiryDate"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Custom Warranty Expiry Date"
              placeholder="YYYY-MM-DD or DD/MM/YYYY"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
            />
          )}
        />
      ) : (
        <View>
          <Text style={[styles.label, { color: colors.text }]}>Warranty Duration</Text>
          <Controller
            control={control}
            name="warrantyDurationUnit"
            render={({ field: { value, onChange } }) => (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsRow}
              >
                {DURATION_UNITS.map((unit) => {
                  const selected = value === unit.key;
                  return (
                    <Pressable
                      key={unit.key}
                      onPress={() => onChange(unit.key)}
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
                        {unit.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          />

          {warrantyUnit !== 'none' && warrantyUnit !== 'lifetime' ? (
            <Controller
              control={control}
              name="warrantyDurationValue"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  label={`Duration (${warrantyUnit})`}
                  keyboardType="number-pad"
                  value={value}
                  onChangeText={onChange}
                  onBlur={onBlur}
                />
              )}
            />
          ) : null}
        </View>
      )}

      {liveWarrantyEval.status !== 'none' ? (
        <Card style={{ marginBottom: SPACING.md, backgroundColor: colors.secondarySoft, borderColor: `${colors.secondary}40` }}>
          <Text style={{ ...TYPOGRAPHY.captionMedium, color: colors.text }}>
            Remaining from today: {liveWarrantyEval.remainingLabel}
          </Text>
          {liveWarrantyEval.expiryDateTimeLabel ? (
            <Text style={{ ...TYPOGRAPHY.small, color: colors.textSecondary, marginTop: 2 }}>
              Expires: {liveWarrantyEval.expiryDateTimeLabel}
            </Text>
          ) : null}
        </Card>
      ) : null}

      <Controller
        control={control}
        name="warrantyProvider"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Warranty Provider"
            placeholder="e.g., Samsung India, AppleCare"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <View style={styles.row2}>
        <View style={styles.col}>
          <Input
            label="Extended Warranty (Optional)"
            placeholder="e.g., 12"
            keyboardType="number-pad"
            value={extValue}
            onChangeText={setExtValue}
          />
        </View>
        <View style={styles.col}>
          <Text style={[styles.label, { color: colors.text }]}>Ext. Unit</Text>
          <View style={styles.extUnitRow}>
            {(['months', 'years'] as const).map((u) => (
              <Pressable
                key={u}
                onPress={() => setExtUnit(u)}
                style={[
                  styles.extUnitBtn,
                  {
                    backgroundColor: extUnit === u ? colors.primarySoft : colors.surface,
                    borderColor: extUnit === u ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.chipText, { color: colors.text }]}>{u}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      </View>

      {extValue.trim().length > 0 ? (
        <Input
          label="Extended Warranty Provider"
          placeholder="e.g., OnsiteGo, Acko"
          value={extProvider}
          onChangeText={setExtProvider}
        />
      ) : null}

      <Controller
        control={control}
        name="returnWindowDays"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Return / Replacement Window (Days)"
            placeholder="e.g., 7 or 10 (leave empty if none)"
            keyboardType="number-pad"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.returnWindowDays?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="serviceCentreContact"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Service Centre Contact"
            placeholder="Toll-free number, email, or city centre"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="remindersEnabled"
        render={({ field: { value, onChange } }) => (
          <View style={[styles.switchRow, { borderColor: colors.border }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.switchTitle, { color: colors.text }]}>
                Enable Warranty & Return Reminders
              </Text>
              <Text style={[styles.switchSub, { color: colors.textSecondary }]}>
                Notifies you before warranty or return deadline expires
              </Text>
            </View>
            <Switch value={value} onValueChange={onChange} trackColor={{ true: colors.primary }} />
          </View>
        )}
      />

      <Controller
        control={control}
        name="notes"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Product Notes"
            placeholder="Optional box contents, accessories, or terms"
            multiline
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Button title="Save Product to Bill" onPress={handleSubmit(onSaveProduct)} />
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
  label: {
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
  extUnitRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    height: 48,
    alignItems: 'center',
  },
  extUnitBtn: {
    flex: 1,
    height: 44,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    marginBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  switchTitle: {
    ...TYPOGRAPHY.bodyMedium,
  },
  switchSub: {
    ...TYPOGRAPHY.small,
  },
});
