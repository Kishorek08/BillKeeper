import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Ionicons } from '@expo/vector-icons';
import { z } from 'zod';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { getTodayCalendarDate } from '@/utils/formatters';
import { claimFormSchema } from '@/validation/schemas';

type ClaimFormValues = z.infer<typeof claimFormSchema>;

export default function CreateClaimScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ billId?: string; productId?: string }>();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const createClaim = useVaultStore((s) => s.createClaim);

  const activeProducts = useMemo(
    () => products.filter((p) => !p.isDeleted),
    [products]
  );

  const [selectedProductId, setSelectedProductId] = useState<string>(
    params.productId ?? activeProducts[0]?.id ?? ''
  );
  const [saving, setSaving] = useState(false);

  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);
  const linkedBill = selectedProduct
    ? bills.find((b) => b.id === selectedProduct.billId)
    : undefined;

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<ClaimFormValues>({
    resolver: zodResolver(claimFormSchema),
    defaultValues: {
      problemTitle: '',
      issueDescription: '',
      claimDate: getTodayCalendarDate(),
      contactDetails: linkedBill?.merchantContact ?? '',
      serviceCentreDetails: selectedProduct?.warranty.serviceCentreContact ?? '',
      complaintReferenceNumber: '',
      expectedResolutionDate: '',
      serviceCostRupees: '',
      notes: '',
    },
  });

  const onSubmit = async (values: ClaimFormValues) => {
    if (!user?.uid || !selectedProduct) {
      Alert.alert('Select a Product', 'Please select a saved product for this claim.');
      return;
    }
    setSaving(true);
    try {
      const claim = await createClaim(user.uid, {
        billId: selectedProduct.billId,
        productId: selectedProduct.id,
        problemTitle: values.problemTitle,
        issueDescription: values.issueDescription,
        claimDate: values.claimDate,
        contactDetails: values.contactDetails,
        serviceCentreDetails: values.serviceCentreDetails,
        complaintReferenceNumber: values.complaintReferenceNumber,
        expectedResolutionDate: values.expectedResolutionDate || null,
        serviceCostRupees: values.serviceCostRupees,
        notes: values.notes,
        initialStatus: 'drafted',
      });
      router.replace(`/claims/${claim.id}`);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to create claim.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>New Service Claim</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Select Product *</Text>
      {activeProducts.length === 0 ? (
        <Card style={styles.warnCard}>
          <Text style={[styles.warnText, { color: colors.textSecondary }]}>
            Save a bill and product first before creating a service claim.
          </Text>
        </Card>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {activeProducts.map((prod) => {
            const selected = prod.id === selectedProductId;
            return (
              <Pressable
                key={prod.id}
                onPress={() => setSelectedProductId(prod.id)}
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
                  {prod.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}

      <Controller
        control={control}
        name="problemTitle"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Problem Title *"
            placeholder="e.g., Display flickering / Charging port dead"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.problemTitle?.message}
          />
        )}
      />

      <Controller
        control={control}
        name="issueDescription"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Detailed Issue Description *"
            placeholder="Describe symptoms, when it started, and troubleshooting done"
            multiline
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
            error={errors.issueDescription?.message}
          />
        )}
      />

      <View style={styles.row2}>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="claimDate"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Claim Date *"
                placeholder="YYYY-MM-DD"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                error={errors.claimDate?.message}
              />
            )}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Controller
            control={control}
            name="expectedResolutionDate"
            render={({ field: { onChange, onBlur, value } }) => (
              <Input
                label="Expected Resolution"
                placeholder="YYYY-MM-DD (opt)"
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
        name="complaintReferenceNumber"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Complaint / Ticket Reference #"
            placeholder="Optional service ticket number"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="contactDetails"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Merchant / Brand Support Contact"
            placeholder="Email or support helpline"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="serviceCentreDetails"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Authorized Service Centre Details"
            placeholder="Centre name, city, or address"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="serviceCostRupees"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Estimated / Paid Service Cost (₹)"
            placeholder="0 if free under warranty"
            keyboardType="decimal-pad"
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Controller
        control={control}
        name="notes"
        render={({ field: { onChange, onBlur, value } }) => (
          <Input
            label="Notes"
            placeholder="Job sheet remarks or accessories submitted"
            multiline
            value={value}
            onChangeText={onChange}
            onBlur={onBlur}
          />
        )}
      />

      <Button
        title="Save Service Claim"
        onPress={handleSubmit(onSubmit)}
        loading={saving}
        disabled={activeProducts.length === 0}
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
  label: {
    ...TYPOGRAPHY.captionMedium,
    marginBottom: 6,
  },
  warnCard: {
    marginBottom: SPACING.lg,
  },
  warnText: {
    ...TYPOGRAPHY.caption,
  },
  chipsRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
  },
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
