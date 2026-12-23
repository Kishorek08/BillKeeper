import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BottomSheetModal, Button, Input, Screen, ToggleSwitch } from '@/components/ui';
import {
  buildComplaintInputFromRecords,
  copyToClipboard,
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
import { generateId } from '@/utils/formatters';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  promptText?: string;
  subject?: string;
  body: string;
  note?: string;
  source?: 'ai' | 'template';
  isDraft?: boolean;
}

const STARTER_PROMPTS: {
  action: AiAssistantAction;
  templateType: ComplaintTemplateType;
  title: string;
  prompt: string;
  icon: keyof typeof Ionicons.glyphMap;
}[] = [
  {
    action: 'warranty_complaint',
    templateType: 'warranty_repair',
    title: 'Warranty Repair',
    prompt: 'Draft a formal warranty repair request email for this product.',
    icon: 'shield-checkmark-outline',
  },
  {
    action: 'replacement_request',
    templateType: 'product_replacement',
    title: 'Replacement',
    prompt: 'Ask the seller for a free product replacement under warranty.',
    icon: 'swap-horizontal-outline',
  },
  {
    action: 'explain_and_next_steps',
    templateType: 'delayed_service',
    title: 'Next Steps & Rights',
    prompt: 'What are my warranty next steps and consumer escalation options?',
    icon: 'list-outline',
  },
  {
    action: 'translate_hindi',
    templateType: 'warranty_repair',
    title: 'Draft in Hindi',
    prompt: 'Write my warranty support complaint cleanly in Hindi.',
    icon: 'language-outline',
  },
];

const FOLLOWUP_CHIPS: { key: AiAssistantAction; label: string; templateType: ComplaintTemplateType }[] = [
  { key: 'make_professional', label: 'More Formal', templateType: 'warranty_repair' },
  { key: 'shorten', label: 'Shorten', templateType: 'warranty_repair' },
  { key: 'refund_request', label: 'Ask Refund', templateType: 'refund_request' },
  { key: 'service_followup', label: 'Follow-up', templateType: 'follow_up' },
  { key: 'translate_hindi', label: 'Hindi', templateType: 'warranty_repair' },
  { key: 'summarize_warranty', label: 'Warranty Summary', templateType: 'warranty_repair' },
];

export default function ComplaintGeneratorScreen() {
  const { colors, isDark } = useTheme();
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
  const [composerText, setComposerText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [generating, setGenerating] = useState(false);
  const [aiConsentGranted, setAiConsentGranted] = useState(true);

  const [contextSheetOpen, setContextSheetOpen] = useState(false);
  const [editModalMsgId, setEditModalMsgId] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [recipientEmail, setRecipientEmail] = useState<string | null>(null);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    void getAiConsent().then(setAiConsentGranted);
  }, []);

  const selectedProduct = activeProducts.find((p) => p.id === selectedProductId);
  const linkedBill = selectedProduct
    ? bills.find((b) => b.id === selectedProduct.billId)
    : bills.find((b) => b.id === params.billId);
  const linkedClaim = claims.find((c) => c.id === params.claimId);

  const effectiveEmail =
    recipientEmail ??
    (linkedBill?.merchantContact?.includes('@') ? linkedBill.merchantContact : '');

  const latestAssistant = useMemo(
    () => [...messages].reverse().find((m) => m.role === 'assistant') ?? null,
    [messages]
  );

  const handleToggleConsent = async (value: boolean) => {
    setAiConsentGranted(value);
    await setAiConsent(value);
  };

  const sendPrompt = async (opts: {
    promptText: string;
    action: AiAssistantAction;
    templateType?: ComplaintTemplateType;
  }) => {
    const cleanPrompt = opts.promptText.trim();
    if (!cleanPrompt || generating) return;

    const userMsg: ChatMessage = {
      id: `u_${generateId()}`,
      role: 'user',
      body: cleanPrompt,
    };

    setMessages((prev) => [...prev, userMsg]);
    setComposerText('');
    setGenerating(true);

    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);

    try {
      const base = buildComplaintInputFromRecords({
        templateType: opts.templateType ?? 'warranty_repair',
        customerName: user?.displayName ?? 'Customer',
        bill: linkedBill,
        product: selectedProduct,
        claim: linkedClaim,
      });

      const result = await generateSmartComplaintWithAi({
        input: {
          ...base,
          action: opts.action,
          issueDescription: cleanPrompt,
          userInstruction: cleanPrompt,
          currentDraftBody: latestAssistant?.body,
        },
        consentGranted: aiConsentGranted,
      });

      const assistantMsg: ChatMessage = {
        id: `a_${generateId()}`,
        role: 'assistant',
        subject: result.subject,
        body: result.body,
        note: result.statusNote,
        source: result.source,
        isDraft: result.isDraft ?? false,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } finally {
      setGenerating(false);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 120);
    }
  };

  const handleOpenEdit = (msg: ChatMessage) => {
    setEditModalMsgId(msg.id);
    setEditSubject(msg.subject ?? '');
    setEditBody(msg.body);
  };

  const handleSaveEdit = () => {
    if (!editModalMsgId) return;
    setMessages((prev) =>
      prev.map((m) =>
        m.id === editModalMsgId
          ? { ...m, subject: editSubject.trim() || m.subject, body: editBody }
          : m
      )
    );
    setEditModalMsgId(null);
  };

  const handleCopyMsg = async (msg: ChatMessage) => {
    const full = msg.subject ? `${msg.subject}\n\n${msg.body}` : msg.body;
    await copyToClipboard(full);
    Alert.alert('Copied', 'Draft copied to clipboard.');
  };

  return (
    <Screen contentContainerStyle={styles.root}>
      {/* ChatGPT-style Clean Top Bar */}
      <View style={[styles.topBar, { borderBottomColor: colors.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={23} color={colors.text} />
        </Pressable>

        <Pressable
          onPress={() => setContextSheetOpen(true)}
          style={[
            styles.contextPill,
            { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
          ]}
        >
          <Ionicons name="sparkles" size={14} color={colors.secondary} />
          <Text style={[styles.contextPillText, { color: colors.text }]} numberOfLines={1}>
            {selectedProduct ? selectedProduct.name : 'BillKeeper AI'}
          </Text>
          <Ionicons name="chevron-down" size={14} color={colors.textMuted} />
        </Pressable>

        <Pressable
          onPress={() => setContextSheetOpen(true)}
          hitSlop={10}
          accessibilityLabel="Assistant context & settings"
        >
          <Ionicons name="options-outline" size={21} color={colors.textSecondary} />
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
      >
        <ScrollView
          ref={scrollRef}
          style={styles.flex}
          contentContainerStyle={[
            styles.threadContent,
            messages.length === 0 && styles.emptyThreadContent,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {messages.length === 0 ? (
            <View style={styles.welcomeWrap}>
              <View
                style={[
                  styles.logoCircle,
                  { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                ]}
              >
                <Ionicons name="sparkles" size={26} color={colors.text} />
              </View>
              <Text style={[styles.welcomeTitle, { color: colors.text }]}>
                How can I help with your claim?
              </Text>
              <Text style={[styles.welcomeSub, { color: colors.textSecondary }]}>
                {selectedProduct
                  ? `Using verified records for ${selectedProduct.name}${linkedBill?.invoiceNumber ? ` (Inv #${linkedBill.invoiceNumber})` : ''}.`
                  : 'Describe your product issue or pick a quick prompt below.'}
              </Text>

              <View style={styles.starterGrid}>
                {STARTER_PROMPTS.map((item) => (
                  <Pressable
                    key={item.title}
                    onPress={() =>
                      void sendPrompt({
                        promptText: item.prompt,
                        action: item.action,
                        templateType: item.templateType,
                      })
                    }
                    style={({ pressed }) => [
                      styles.starterCard,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}
                  >
                    <Ionicons name={item.icon} size={18} color={colors.text} />
                    <Text style={[styles.starterTitle, { color: colors.text }]}>
                      {item.title}
                    </Text>
                    <Text style={[styles.starterPrompt, { color: colors.textMuted }]} numberOfLines={2}>
                      {item.prompt}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            <View style={styles.messagesList}>
              {messages.map((msg) =>
                msg.role === 'user' ? (
                  <View
                    key={msg.id}
                    style={[
                      styles.userBubble,
                      {
                        backgroundColor: isDark ? '#2B2B2B' : '#E8F1FF',
                      },
                    ]}
                  >
                    <Text style={[styles.userText, { color: colors.text }]}>{msg.body}</Text>
                  </View>
                ) : (
                  <View key={msg.id} style={styles.assistantTurn}>
                    <View style={styles.assistantBadgeRow}>
                      <View
                        style={[
                          styles.assistantAvatar,
                          { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
                        ]}
                      >
                        <Ionicons name="sparkles" size={14} color={colors.secondary} />
                      </View>
                      <Text style={[styles.assistantName, { color: colors.text }]}>
                        BillKeeper Assistant
                      </Text>
                    </View>

                    {msg.subject ? (
                      <Text style={[styles.msgSubject, { color: colors.text }]}>
                        Subject: {msg.subject}
                      </Text>
                    ) : null}

                    <Text style={[styles.assistantBody, { color: colors.text }]} selectable>
                      {msg.body}
                    </Text>

                    {msg.note && msg.isDraft ? (
                      <Text style={[styles.msgNote, { color: colors.textMuted }]}>{msg.note}</Text>
                    ) : null}

                    {/* ChatGPT-style clean action toolbar shown when a letter/draft is generated */}
                    {msg.isDraft ? (
                      <View style={styles.msgActionBar}>
                        <Pressable
                          onPress={() => void handleCopyMsg(msg)}
                          style={[styles.iconActionBtn, { borderColor: colors.border }]}
                        >
                          <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
                          <Text style={[styles.iconActionText, { color: colors.textSecondary }]}>
                            Copy
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() => handleOpenEdit(msg)}
                          style={[styles.iconActionBtn, { borderColor: colors.border }]}
                        >
                          <Ionicons name="create-outline" size={14} color={colors.textSecondary} />
                          <Text style={[styles.iconActionText, { color: colors.textSecondary }]}>
                            Edit
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() =>
                            void shareViaWhatsApp(
                              msg.subject ? `*${msg.subject}*\n\n${msg.body}` : msg.body
                            )
                          }
                          style={[styles.iconActionBtn, { borderColor: colors.border }]}
                        >
                          <Ionicons name="logo-whatsapp" size={14} color={colors.secondary} />
                          <Text style={[styles.iconActionText, { color: colors.textSecondary }]}>
                            WhatsApp
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() =>
                            void shareViaEmail({
                              recipientEmail: effectiveEmail,
                              subject: msg.subject ?? 'Product Service Request',
                              body: msg.body,
                            })
                          }
                          style={[styles.iconActionBtn, { borderColor: colors.border }]}
                        >
                          <Ionicons name="mail-outline" size={14} color={colors.textSecondary} />
                          <Text style={[styles.iconActionText, { color: colors.textSecondary }]}>
                            Email
                          </Text>
                        </Pressable>

                        <Pressable
                          onPress={() =>
                            void shareViaNativeSheet(msg.subject ?? 'Complaint Draft', msg.body)
                          }
                          style={[styles.iconActionBtn, { borderColor: colors.border }]}
                        >
                          <Ionicons
                            name="share-social-outline"
                            size={14}
                            color={colors.textSecondary}
                          />
                        </Pressable>
                      </View>
                    ) : null}
                  </View>
                )
              )}

              {generating ? (
                <View style={styles.thinkingRow}>
                  <ActivityIndicator size="small" color={colors.secondary} />
                  <Text style={[styles.thinkingText, { color: colors.textMuted }]}>
                    Drafting response...
                  </Text>
                </View>
              ) : null}
            </View>
          )}
        </ScrollView>

        {/* Quick refinement pills after first message */}
        {messages.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.followupsScroll}
            contentContainerStyle={styles.followupsRow}
          >
            {FOLLOWUP_CHIPS.map((item) => (
              <Pressable
                key={item.key}
                disabled={generating}
                onPress={() =>
                  void sendPrompt({
                    promptText: `${item.label} for ${selectedProduct?.name ?? 'this product'}`,
                    action: item.key,
                    templateType: item.templateType,
                  })
                }
                style={[
                  styles.followupChip,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.followupText, { color: colors.textSecondary }]}>
                  {item.label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

        {/* Docked ChatGPT-Style Rounded Pill Composer */}
        <View style={[styles.composerDock, { borderTopColor: colors.border }]}>
          <View
            style={[
              styles.composerPill,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.borderStrong },
            ]}
          >
            <TextInput
              value={composerText}
              onChangeText={setComposerText}
              placeholder="Message BillKeeper AI..."
              placeholderTextColor={colors.textMuted}
              multiline
              maxLength={500}
              style={[styles.composerInput, { color: colors.text }]}
            />
            <Pressable
              onPress={() =>
                void sendPrompt({
                  promptText: composerText,
                  action: 'chat',
                })
              }
              disabled={!composerText.trim() || generating}
              style={[
                styles.sendCircle,
                {
                  backgroundColor: composerText.trim() ? colors.text : colors.borderStrong,
                },
              ]}
              accessibilityRole="button"
              accessibilityLabel="Send message"
            >
              <Ionicons name="arrow-up" size={18} color={colors.background} />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>

      {/* Product Context & Preferences Sheet */}
      <BottomSheetModal
        visible={contextSheetOpen}
        onClose={() => setContextSheetOpen(false)}
        title="Product & Assistant Context"
        subtitle="Select which saved purchase the assistant should reference"
      >
        <View style={{ gap: SPACING.md }}>
          <View
            style={[
              styles.consentBox,
              { backgroundColor: colors.surfaceElevated, borderColor: colors.border },
            ]}
          >
            <View style={{ flex: 1, paddingRight: SPACING.sm }}>
              <Text style={[styles.consentTitle, { color: colors.text }]}>
                Cloud AI Enhancement
              </Text>
              <Text style={[styles.consentSub, { color: colors.textSecondary }]}>
                Allow sending text-only product details (never receipt images) when online.
              </Text>
            </View>
            <ToggleSwitch
              value={aiConsentGranted}
              activeColor={colors.secondary}
              accessibilityLabel="Cloud AI Enhancement"
              onValueChange={(val) => void handleToggleConsent(val)}
            />
          </View>

          <Input
            label="Default Merchant Support Email"
            placeholder="support@brand.in"
            keyboardType="email-address"
            autoCapitalize="none"
            value={effectiveEmail}
            onChangeText={setRecipientEmail}
          />

          <Text style={[styles.sheetHeading, { color: colors.textSecondary }]}>
            SELECT PRODUCT ({activeProducts.length})
          </Text>
          {activeProducts.length === 0 ? (
            <Text style={{ color: colors.textMuted }}>
              No saved products yet — describe any product directly in the chat.
            </Text>
          ) : (
            activeProducts.map((prod) => {
              const selected = prod.id === selectedProductId;
              return (
                <Pressable
                  key={prod.id}
                  onPress={() => {
                    setSelectedProductId(prod.id);
                    setContextSheetOpen(false);
                  }}
                  style={[
                    styles.prodRow,
                    {
                      backgroundColor: selected ? colors.primarySoft : colors.surface,
                      borderColor: selected ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[styles.prodTitle, { color: colors.text }]} numberOfLines={1}>
                      {prod.name}
                    </Text>
                    <Text style={[styles.prodSub, { color: colors.textMuted }]} numberOfLines={1}>
                      {[prod.brand, prod.modelNumber].filter(Boolean).join(' • ') ||
                        'Saved purchase'}
                    </Text>
                  </View>
                  {selected ? (
                    <Ionicons name="checkmark-circle" size={20} color={colors.primary} />
                  ) : null}
                </Pressable>
              );
            })
          )}
        </View>
      </BottomSheetModal>

      {/* Inline Draft Edit Sheet */}
      <BottomSheetModal
        visible={Boolean(editModalMsgId)}
        onClose={() => setEditModalMsgId(null)}
        title="Edit Draft Message"
        footer={<Button title="Save Changes" onPress={handleSaveEdit} />}
      >
        <View style={{ gap: SPACING.md }}>
          <Input label="Subject" value={editSubject} onChangeText={setEditSubject} />
          <Input
            label="Message Body"
            multiline
            value={editBody}
            onChangeText={setEditBody}
            style={{ minHeight: 190 }}
          />
        </View>
      </BottomSheetModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 0,
  },
  flex: {
    flex: 1,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  contextPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '68%',
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  contextPillText: {
    ...TYPOGRAPHY.captionMedium,
  },
  threadContent: {
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.lg,
  },
  emptyThreadContent: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  welcomeWrap: {
    alignItems: 'center',
  },
  logoCircle: {
    width: 56,
    height: 56,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.md,
  },
  welcomeTitle: {
    ...TYPOGRAPHY.h1,
    textAlign: 'center',
    marginBottom: 6,
  },
  welcomeSub: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    maxWidth: 300,
    marginBottom: SPACING.xl,
  },
  starterGrid: {
    width: '100%',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  starterCard: {
    width: '48.5%',
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
  starterTitle: {
    ...TYPOGRAPHY.captionMedium,
    marginTop: 4,
  },
  starterPrompt: {
    ...TYPOGRAPHY.small,
    fontWeight: '400',
  },
  messagesList: {
    gap: SPACING.xl,
  },
  userBubble: {
    alignSelf: 'flex-end',
    maxWidth: '84%',
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: SPACING.sm + 3,
    borderRadius: RADII.lg,
  },
  userText: {
    ...TYPOGRAPHY.body,
  },
  assistantTurn: {
    gap: SPACING.sm,
  },
  assistantBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  assistantAvatar: {
    width: 26,
    height: 26,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantName: {
    ...TYPOGRAPHY.captionMedium,
  },
  msgSubject: {
    ...TYPOGRAPHY.h3,
  },
  assistantBody: {
    ...TYPOGRAPHY.body,
    lineHeight: 23,
  },
  msgNote: {
    ...TYPOGRAPHY.small,
    fontWeight: '400',
  },
  msgActionBar: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.xs + 2,
    marginTop: SPACING.xs,
  },
  iconActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  iconActionText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  thinkingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  thinkingText: {
    ...TYPOGRAPHY.caption,
  },
  followupsScroll: {
    flexGrow: 0,
    maxHeight: 44,
    marginBottom: SPACING.xs,
  },
  followupsRow: {
    paddingHorizontal: SPACING.lg,
    alignItems: 'center',
    gap: SPACING.xs + 2,
  },
  followupChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  followupText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  composerDock: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composerPill: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderWidth: 1,
    borderRadius: 26,
    paddingLeft: SPACING.lg,
    paddingRight: 7,
    paddingVertical: 7,
    gap: SPACING.sm,
  },
  composerInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
    maxHeight: 110,
    paddingTop: Platform.OS === 'ios' ? 6 : 4,
    paddingBottom: Platform.OS === 'ios' ? 6 : 4,
  },
  sendCircle: {
    width: 34,
    height: 34,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  consentBox: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  consentTitle: {
    ...TYPOGRAPHY.captionMedium,
  },
  consentSub: {
    ...TYPOGRAPHY.small,
    fontWeight: '400',
    marginTop: 2,
  },
  sheetHeading: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  prodRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  prodTitle: {
    ...TYPOGRAPHY.bodyMedium,
  },
  prodSub: {
    ...TYPOGRAPHY.small,
    fontWeight: '400',
  },
});
