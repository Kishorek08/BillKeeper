import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Input, Screen } from '@/components/ui';
import {
  buildComplaintInputFromRecords,
  copyToClipboard,
  generateComplaintText,
  shareViaEmail,
  shareViaNativeSheet,
  shareViaWhatsApp,
} from '@/features/claims/complaintGenerator';
import {
  AiAssistantAction,
  generateSmartComplaintWithAi,
  getAiConsent,
  setAiConsent,
} from '@/services/ai/complaintAiService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ComplaintTemplateType } from '@/types/models';

const QUICK_ACTIONS: {
  key: AiAssistantAction;
  label: string;
  templateType: ComplaintTemplateType;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  { key: 'warranty_complaint', label: 'Warranty Repair', templateType: 'warranty_repair', icon: 'shield-checkmark-outline' },
  { key: 'replacement_request', label: 'Replacement', templateType: 'product_replacement', icon: 'swap-horizontal-outline' },
  { key: 'refund_request', label: 'Refund', templateType: 'refund_request', icon: 'cash-outline' },
  { key: 'service_followup', label: 'Follow-up', templateType: 'follow_up', icon: 'time-outline' },
  { key: 'make_professional', label: 'Make Formal', templateType: 'warranty_repair', icon: 'sparkles-outline' },
  { key: 'shorten', label: 'Shorten', templateType: 'warranty_repair', icon: 'contract-outline' },
  { key: 'translate_hindi', label: 'Hindi', templateType: 'warranty_repair', icon: 'language-outline' },
  { key: 'explain_and_next_steps', label: 'Next Steps', templateType: 'delayed_service', icon: 'list-outline' },
  { key: 'summarize_warranty', label: 'Warranty Summary', templateType: 'warranty_repair', icon: 'document-text-outline' },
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
  const [action, setAction] = useState<AiAssistantAction>('warranty_complaint');
  const [editedSubject, setEditedSubject] = useState<string | null>(null);
  const [editedBody, setEditedBody] = useState<string | null>(null);
  const [editedEmail, setEditedEmail] = useState<string | null>(null);
  const [userInstruction, setUserInstruction] = useState('');
  const [serviceHistory, setServiceHistory] = useState('');
  const [aiConsentGranted, setAiConsentGranted] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [draftSource, setDraftSource] = useState<'template' | 'ai'>('template');

  useEffect(() => {
    void getAiConsent().then((val) => {
      setAiConsentGranted(val);
    });
  }, []);

  const selectedActionMeta =
    QUICK_ACTIONS.find((a) => a.key === action) ?? QUICK_ACTIONS[0]!;

  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);
  const linkedBill = selectedProduct
    ? bills.find((b) => b.id === selectedProduct.billId)
    : bills.find((b) => b.id === params.billId);
  const linkedClaim = claims.find((c) => c.id === params.claimId);

  const complaintInput = useMemo(() => {
    const base = buildComplaintInputFromRecords({
      templateType: selectedActionMeta.templateType,
      customerName: user?.displayName ?? 'Customer',
      bill: linkedBill,
      product: selectedProduct,
      claim: linkedClaim,
    });
    return {
      ...base,
      action,
      issueDescription: userInstruction.trim() || base.issueDescription,
      userInstruction: userInstruction.trim() || undefined,
      serviceHistory: serviceHistory.trim() || undefined,
      currentDraftBody: editedBody ?? undefined,
    };
  }, [
    selectedActionMeta.templateType,
    action,
    selectedProduct,
    linkedBill,
    linkedClaim,
    user?.displayName,
    userInstruction,
    serviceHistory,
    editedBody,
  ]);

  const fallbackDraft = useMemo(() => generateComplaintText(complaintInput), [complaintInput]);

  const subject = editedSubject ?? fallbackDraft.subject;
  const messageBody = editedBody ?? fallbackDraft.body;
  const recipientEmail =
    editedEmail ??
    (linkedBill?.merchantContact?.includes('@') ? linkedBill.merchantContact : '');

  const handleToggleConsent = async (value: boolean) => {
    setAiConsentGranted(value);
    await setAiConsent(value);
  };

  const handleGenerate = async (overrideAction?: AiAssistantAction) => {
    const targetAction = overrideAction ?? action;
    if (overrideAction) setAction(overrideAction);
    setGenerating(true);
    setStatusNote(null);
    try {
      const result = await generateSmartComplaintWithAi({
        input: { ...complaintInput, action: targetAction },
        consentGranted: aiConsentGranted,
      });
      setEditedSubject(result.subject);
      setEditedBody(result.body);
      setDraftSource(result.source);
      setStatusNote(result.statusNote ?? null);
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    await copyToClipboard(`${subject}\n\n${messageBody}`);
    Alert.alert('Copied', 'Message copied to clipboard.');
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Complaint Assistant</Text>
        <View style={{ width: 24 }} />
      </View>

      {activeProducts.length > 0 ? (
        <>
          <Text style={[styles.label, { color: colors.text }]}>Product</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.chipsScroll}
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
        </>
      ) : null}

      <Text style={[styles.label, { color: colors.text }]}>Assistant Action</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipsScroll}
        contentContainerStyle={styles.chipsRow}
      >
        {QUICK_ACTIONS.map((item) => {
          const selected = action === item.key;
          return (
            <Pressable
              key={item.key}
              onPress={() => {
                setAction(item.key);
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
              <Ionicons
                name={item.icon}
                size={14}
                color={selected ? '#FFFFFF' : colors.primary}
              />
              <Text
                style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}
              >
                {item.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Input
        label="What happened or what do you need?"
        placeholder="e.g., My laptop display flickers after 6 months. Write a formal warranty repair request."
        multiline
        value={userInstruction}
        onChangeText={setUserInstruction}
        style={{ minHeight: 74 }}
      />

      <Input
        label="Service History (Optional)"
        placeholder="e.g., Visited authorized centre on 12/10/2026; awaiting spare part"
        value={serviceHistory}
        onChangeText={setServiceHistory}
      />

      <Card
        style={[
          styles.aiCard,
          { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}30` },
        ]}
      >
        <View style={styles.aiHeaderRow}>
          <View style={styles.aiTitleRow}>
            <Ionicons name="sparkles" size={17} color={colors.primary} />
            <Text style={[styles.aiTitle, { color: colors.text }]}>
              BillKeeper Smart Assistant
            </Text>
          </View>
          <Badge
            label={draftSource === 'ai' ? 'AI Generated' : 'Ready'}
            tone={draftSource === 'ai' ? 'success' : 'primary'}
          />
        </View>

        <View style={styles.consentRow}>
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text style={[styles.consentTitle, { color: colors.text }]}>
              Use saved product & invoice context
            </Text>
            <Text style={[styles.consentSub, { color: colors.textSecondary }]}>
              Drafts accurately from verified bill dates without sending receipt images.
            </Text>
          </View>
          <Switch
            value={aiConsentGranted}
            onValueChange={(val) => void handleToggleConsent(val)}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {statusNote ? (
          <Text style={[styles.statusNote, { color: colors.textSecondary }]}>{statusNote}</Text>
        ) : null}

        <Button
          title={editedBody ? 'Regenerate Draft' : 'Generate Complaint Draft'}
          onPress={() => void handleGenerate()}
          loading={generating}
          leftIcon={<Ionicons name="sparkles-outline" size={17} color="#FFFFFF" />}
        />
      </Card>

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
        label="Editable Draft"
        multiline
        value={messageBody}
        onChangeText={setEditedBody}
        style={{ minHeight: 200 }}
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
          title="Share via Device Sheet"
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
    marginBottom: SPACING.xs,
  },
  chipsScroll: {
    flexGrow: 0,
    marginBottom: SPACING.md,
  },
  chipsRow: {
    gap: SPACING.xs + 2,
    paddingVertical: 2,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 36,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  aiCard: {
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  aiHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  aiTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.xs,
  },
  aiTitle: {
    ...TYPOGRAPHY.h3,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  consentTitle: {
    ...TYPOGRAPHY.captionMedium,
  },
  consentSub: {
    ...TYPOGRAPHY.small,
  },
  statusNote: {
    ...TYPOGRAPHY.small,
    fontStyle: 'italic',
  },
  shareGrid: {
    gap: SPACING.md,
    marginBottom: SPACING.xxl,
  },
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
