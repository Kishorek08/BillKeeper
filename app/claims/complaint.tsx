import React, { useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, BottomSheetModal, Button, Card, Input, Screen, SegmentedControl } from '@/components/ui';
import {
  COMPLAINT_TEMPLATE_LABELS,
  buildComplaintInputFromRecords,
  copyToClipboard,
  generateComplaintText,
  shareViaEmail,
  shareViaNativeSheet,
  shareViaWhatsApp,
} from '@/features/claims/complaintGenerator';
import {
  AiComplaintProvider,
  generateSmartComplaintWithAi,
  getAiConsent,
  getSelectedAiProvider,
  getStoredAiApiKey,
  saveStoredAiApiKey,
  setAiConsent,
  setSelectedAiProvider,
} from '@/services/ai/complaintAiService';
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
  const [customIssue, setCustomIssue] = useState('');
  const [serviceHistory, setServiceHistory] = useState('');
  const [aiConsentGranted, setAiConsentGranted] = useState(false);
  const [aiProvider, setAiProvider] = useState<AiComplaintProvider>('gemini');
  const [hasKey, setHasKey] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiNotice, setAiNotice] = useState<string | null>(null);
  const [draftSource, setDraftSource] = useState<'template' | 'ai'>('template');
  const [keyModalOpen, setKeyModalOpen] = useState(false);
  const [keyInput, setKeyInput] = useState('');

  useEffect(() => {
    void Promise.all([
      getAiConsent(),
      getSelectedAiProvider(),
      getStoredAiApiKey('gemini'),
      getStoredAiApiKey('groq'),
    ]).then(([consent, provider, gemKey, groqKey]) => {
      setAiConsentGranted(consent);
      setAiProvider(provider);
      setHasKey(
        provider === 'proxy'
          ? Boolean(process.env.EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT)
          : provider === 'groq'
            ? Boolean(groqKey)
            : Boolean(gemKey)
      );
    });
  }, []);

  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);
  const linkedBill = selectedProduct
    ? bills.find((b) => b.id === selectedProduct.billId)
    : bills.find((b) => b.id === params.billId);
  const linkedClaim = claims.find((c) => c.id === params.claimId);

  const complaintInput = useMemo(() => {
    const base = buildComplaintInputFromRecords({
      templateType,
      customerName: user?.displayName ?? 'Customer',
      bill: linkedBill,
      product: selectedProduct,
      claim: linkedClaim,
    });
    return {
      ...base,
      issueDescription: customIssue.trim() || base.issueDescription,
      serviceHistory: serviceHistory.trim() || undefined,
    };
  }, [templateType, selectedProduct, linkedBill, linkedClaim, user?.displayName, customIssue, serviceHistory]);

  const generated = useMemo(() => generateComplaintText(complaintInput), [complaintInput]);

  const subject = editedSubject ?? generated.subject;
  const messageBody = editedBody ?? generated.body;
  const recipientEmail =
    editedEmail ??
    (linkedBill?.merchantContact?.includes('@') ? linkedBill.merchantContact : '');

  const handleToggleConsent = async (value: boolean) => {
    setAiConsentGranted(value);
    await setAiConsent(value);
  };

  const handleGenerateWithAi = async () => {
    if (!aiConsentGranted) {
      setAiNotice('Enable AI consent first, or configure a free Gemini/Groq API key.');
      return;
    }
    setAiGenerating(true);
    setAiNotice(null);
    try {
      const result = await generateSmartComplaintWithAi({
        input: complaintInput,
        consentGranted: aiConsentGranted,
        provider: aiProvider,
      });
      setEditedSubject(result.subject);
      setEditedBody(result.body);
      setDraftSource(result.source);
      if (result.fallbackReason) {
        setAiNotice(result.fallbackReason);
      } else {
        setAiNotice(`Drafted cleanly via ${result.providerUsed === 'groq' ? 'Groq Llama 3.3' : result.providerUsed === 'proxy' ? 'BillKeeper AI Proxy' : 'Google Gemini 2.5 Flash'} using your real bill records.`);
      }
    } finally {
      setAiGenerating(false);
    }
  };

  const handleSaveAiSettings = async () => {
    await setSelectedAiProvider(aiProvider);
    if (aiProvider === 'gemini' || aiProvider === 'groq') {
      await saveStoredAiApiKey(aiProvider, keyInput);
      setHasKey(Boolean(keyInput.trim()));
    } else {
      setHasKey(Boolean(process.env.EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT));
    }
    setKeyInput('');
    setKeyModalOpen(false);
    Alert.alert('AI Preferences Saved', 'API credentials are stored securely on this device only.');
  };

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

      <Input
        label="Issue Summary (Optional)"
        placeholder={linkedClaim?.issueDescription ?? 'Describe the defect, fault, or service delay'}
        value={customIssue}
        onChangeText={setCustomIssue}
      />

      <Input
        label="Service History (Optional)"
        placeholder="e.g., Dropped at authorized centre on 12/10/2026; awaiting parts"
        value={serviceHistory}
        onChangeText={setServiceHistory}
      />

      <Card style={[styles.aiCard, { backgroundColor: colors.primarySoft, borderColor: `${colors.primary}35` }]}>
        <View style={styles.aiHeaderRow}>
          <View style={styles.aiTitleRow}>
            <Ionicons name="sparkles" size={18} color={colors.primary} />
            <Text style={[styles.aiTitle, { color: colors.text }]}>AI Complaint Assistant</Text>
          </View>
          <Badge
            label={draftSource === 'ai' ? 'AI Draft' : 'Offline Template'}
            tone={draftSource === 'ai' ? 'success' : 'primary'}
          />
        </View>
        <Text style={[styles.aiDesc, { color: colors.textSecondary }]}>
          Drafts a tailored letter from your verified invoice and warranty dates using Google Gemini Flash (free tier) or offline templates. Missing details are never fabricated.
        </Text>

        <View style={styles.consentRow}>
          <View style={{ flex: 1, paddingRight: SPACING.sm }}>
            <Text style={[styles.consentTitle, { color: colors.text }]}>
              Share claim details with AI
            </Text>
            <Text style={[styles.consentSub, { color: colors.textSecondary }]}>
              Sends only product, merchant, invoice & issue text (never receipt images).
            </Text>
          </View>
          <Switch
            value={aiConsentGranted}
            onValueChange={(val) => void handleToggleConsent(val)}
            trackColor={{ false: colors.border, true: colors.primary }}
            thumbColor="#FFFFFF"
          />
        </View>

        {aiNotice ? (
          <Text style={[styles.aiNotice, { color: colors.textSecondary }]}>{aiNotice}</Text>
        ) : null}

        <View style={styles.aiBtnRow}>
          <View style={{ flex: 1 }}>
            <Button
              title={draftSource === 'ai' ? 'Regenerate AI Draft' : 'Generate with AI'}
              onPress={() => void handleGenerateWithAi()}
              loading={aiGenerating}
              leftIcon={<Ionicons name="sparkles-outline" size={17} color="#FFFFFF" />}
            />
          </View>
          <Pressable
            onPress={() => setKeyModalOpen(true)}
            style={[styles.aiSetupBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityLabel="Configure AI provider key"
          >
            <Ionicons
              name={hasKey ? 'key' : 'key-outline'}
              size={18}
              color={hasKey ? colors.secondary : colors.textSecondary}
            />
          </Pressable>
        </View>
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

      <BottomSheetModal
        visible={keyModalOpen}
        onClose={() => setKeyModalOpen(false)}
        title="Configure Free AI Provider"
        subtitle="Your API key stays encrypted in Android Keystore via SecureStore and is never uploaded."
        footer={
          <Button title="Save AI Configuration" onPress={() => void handleSaveAiSettings()} />
        }
      >
        <View style={{ gap: SPACING.md }}>
          <SegmentedControl
            value={aiProvider}
            onChange={setAiProvider}
            options={[
              { key: 'gemini', label: 'Gemini Flash' },
              { key: 'groq', label: 'Groq Free' },
              { key: 'proxy', label: 'Backend Proxy' },
            ]}
          />
          {aiProvider === 'proxy' ? (
            <Text style={[styles.aiDesc, { color: colors.textSecondary }]}>
              Proxy mode uses EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT from .env so keys live on your backend server.
            </Text>
          ) : (
            <Input
              label={
                aiProvider === 'gemini'
                  ? 'Google AI Studio API Key (Free Tier)'
                  : 'Groq Console API Key (Free Tier)'
              }
              placeholder={aiProvider === 'gemini' ? 'AIza...' : 'gsk_...'}
              secureTextEntry
              autoCapitalize="none"
              value={keyInput}
              onChangeText={setKeyInput}
              helperText="Leave blank and tap Save to clear a stored key and fall back to offline templates."
            />
          )}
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
  aiDesc: {
    ...TYPOGRAPHY.caption,
  },
  consentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xs,
  },
  consentTitle: {
    ...TYPOGRAPHY.captionMedium,
  },
  consentSub: {
    ...TYPOGRAPHY.small,
  },
  aiNotice: {
    ...TYPOGRAPHY.small,
    fontStyle: 'italic',
  },
  aiBtnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  aiSetupBtn: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
