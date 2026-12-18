import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Input, Screen } from '@/components/ui';
import {
  COMPLAINT_TEMPLATE_LABELS,
  buildComplaintInputFromRecords,
  copyToClipboard,
  generateComplaintText,
  shareViaEmail,
  shareViaNativeSheet,
  shareViaWhatsApp,
} from '@/features/claims/complaintGenerator';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ComplaintTemplateType } from '@/types/models';

const TEMPLATE_TYPES: ComplaintTemplateType[] = [
  'warranty_repair',
  'product_replacement',
  'refund_request',
  'defective_product',
  'delayed_service',
  'follow_up',
];

export default function ComplaintGeneratorScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    claimId?: string;
    productId?: string;
    billId?: string;
  }>();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);

  const activeProducts = useMemo(() => products.filter((p) => !p.isDeleted), [products]);

  const [selectedProductId, setSelectedProductId] = useState(
    params.productId ?? activeProducts[0]?.id ?? ''
  );
  const [templateType, setTemplateType] = useState<ComplaintTemplateType>('warranty_repair');
  const [editedSubject, setEditedSubject] = useState<string | null>(null);
  const [editedBody, setEditedBody] = useState<string | null>(null);
  const [editedEmail, setEditedEmail] = useState<string | null>(null);

  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);
  const linkedBill = selectedProduct
    ? bills.find((b) => b.id === selectedProduct.billId)
    : bills.find((b) => b.id === params.billId);
  const linkedClaim = claims.find((c) => c.id === params.claimId);

  const generated = useMemo(() => {
    const input = buildComplaintInputFromRecords({
      templateType,
      customerName: user?.displayName ?? 'Customer',
      bill: linkedBill,
      product: selectedProduct,
      claim: linkedClaim,
    });
    return generateComplaintText(input);
  }, [templateType, selectedProduct, linkedBill, linkedClaim, user?.displayName]);

  const subject = editedSubject ?? generated.subject;
  const messageBody = editedBody ?? generated.body;
  const recipientEmail =
    editedEmail ??
    (linkedBill?.merchantContact?.includes('@') ? linkedBill.merchantContact : '');

  const handleCopy = async () => {
    await copyToClipboard(`${subject}\n\n${messageBody}`);
    Alert.alert('Copied', 'Complaint message copied to clipboard.');
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Complaint Generator</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.label, { color: colors.text }]}>Product</Text>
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
              onPress={() => {
                setSelectedProductId(prod.id);
                setEditedSubject(null);
                setEditedBody(null);
                setEditedEmail(null);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}
              >
                {prod.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text style={[styles.label, { color: colors.text }]}>Complaint Template</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {TEMPLATE_TYPES.map((t) => {
          const selected = templateType === t;
          return (
            <Pressable
              key={t}
              onPress={() => {
                setTemplateType(t);
                setEditedSubject(null);
                setEditedBody(null);
              }}
              style={[
                styles.chip,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}
              >
                {COMPLAINT_TEMPLATE_LABELS[t]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Input label="Subject" value={subject} onChangeText={setEditedSubject} />
      <Input
        label="Recipient Email (Optional)"
        placeholder="support@merchant.in"
        keyboardType="email-address"
        autoCapitalize="none"
        value={recipientEmail}
        onChangeText={setEditedEmail}
      />
      <Input
        label="Editable Message"
        multiline
        value={messageBody}
        onChangeText={setEditedBody}
        style={{ minHeight: 210 }}
      />

      <View style={styles.shareGrid}>
        <Button
          title="Share on WhatsApp"
          variant="secondary"
          onPress={() => void shareViaWhatsApp(`*${subject}*\n\n${messageBody}`)}
          leftIcon={<Ionicons name="logo-whatsapp" size={18} color="#FFFFFF" />}
        />
        <View style={styles.row2}>
          <Button
            title="Send Email"
            variant="outline"
            onPress={() =>
              void shareViaEmail({ recipientEmail, subject, body: messageBody })
            }
            leftIcon={<Ionicons name="mail-outline" size={18} color={colors.text} />}
            style={{ flex: 1 }}
          />
          <Button
            title="Copy Text"
            variant="outline"
            onPress={() => void handleCopy()}
            leftIcon={<Ionicons name="copy-outline" size={18} color={colors.text} />}
            style={{ flex: 1 }}
          />
        </View>
        <Button
          title="Android Share Sheet"
          onPress={() => void shareViaNativeSheet(subject, messageBody)}
          leftIcon={<Ionicons name="share-social-outline" size={18} color="#FFFFFF" />}
        />
      </View>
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
  shareGrid: {
    gap: SPACING.md,
  },
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
