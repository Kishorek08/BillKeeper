import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  ComplaintTemplateInput,
  generateComplaintText,
} from '@/features/claims/complaintGenerator';
import { diffCalendarMonthsAndDays } from '@/features/warranties/warrantyEngine';
import { getFirebaseAuth, isFirebaseNativeAvailable } from '@/services/firebase/config';
import { logSafeError } from '@/utils/errors';
import { formatDateIN, getTodayCalendarDate } from '@/utils/formatters';

export type AiAssistantAction =
  | 'chat'
  | 'warranty_complaint'
  | 'replacement_request'
  | 'refund_request'
  | 'service_followup'
  | 'make_professional'
  | 'shorten'
  | 'translate_hindi'
  | 'explain_and_next_steps'
  | 'summarize_warranty';

export interface SmartComplaintRequest extends ComplaintTemplateInput {
  serviceHistory?: string;
  userInstruction?: string;
  currentDraftBody?: string;
  action?: AiAssistantAction;
}

export interface SmartComplaintResult {
  subject: string;
  body: string;
  source: 'ai' | 'template';
  isDraft?: boolean;
  statusNote?: string;
}

const AI_CONSENT_STORAGE = 'billkeeper:ai_consent:v1';
const DEFAULT_CLOUD_FUNCTION_URL =
  'https://us-central1-billkeeper-59e2b.cloudfunctions.net/aiComplaintAssistant';

const MIN_REQUEST_INTERVAL_MS = 4000;
const MAX_REQUESTS_PER_HOUR = 20;
const REQUEST_TIMEOUT_MS = 18000;

let requestTimestamps: number[] = [];

export function resetAiRateLimiterForTests(): void {
  requestTimestamps = [];
}

export function checkAndRecordAiRateLimit(nowMs = Date.now()): {
  allowed: boolean;
  retryAfterSeconds?: number;
} {
  const oneHourAgo = nowMs - 3600 * 1000;
  requestTimestamps = requestTimestamps.filter((ts) => ts > oneHourAgo);

  const last = requestTimestamps[requestTimestamps.length - 1];
  if (last !== undefined && nowMs - last < MIN_REQUEST_INTERVAL_MS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.ceil((MIN_REQUEST_INTERVAL_MS - (nowMs - last)) / 1000),
    };
  }

  if (requestTimestamps.length >= MAX_REQUESTS_PER_HOUR) {
    const oldest = requestTimestamps[0]!;
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((oldest + 3600 * 1000 - nowMs) / 1000)),
    };
  }

  requestTimestamps.push(nowMs);
  return { allowed: true };
}

export function sanitizeInputForAi(raw: string | undefined, maxLen = 600): string {
  if (!raw) return '';
  return raw
    .replace(/ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/gi, '')
    .replace(/(?:system\s*:|assistant\s*:|<\|im_start\|>)/gi, '')
    .trim()
    .slice(0, maxLen);
}

export async function getAiConsent(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(AI_CONSENT_STORAGE);
    // Default true unless user explicitly turned off cloud AI consent
    return v === 'false' ? false : true;
  } catch {
    return true;
  }
}

export async function setAiConsent(granted: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_CONSENT_STORAGE, granted ? 'true' : 'false');
  } catch (err) {
    logSafeError('setAiConsent', err);
  }
}

export function buildComplaintAiPrompt(input: SmartComplaintRequest): string {
  const facts = [
    `Action: ${input.action ?? input.templateType}`,
    input.userInstruction ? `Instruction: ${sanitizeInputForAi(input.userInstruction, 400)}` : '',
    `Customer Name: ${sanitizeInputForAi(input.customerName, 80) || 'Customer'}`,
    `Product Name: ${sanitizeInputForAi(input.productName, 140)}`,
    `Brand: ${sanitizeInputForAi(input.brand, 80) || '[Not provided]'}`,
    `Model Number: ${sanitizeInputForAi(input.modelNumber, 80) || '[Not provided]'}`,
    `Serial Number: ${sanitizeInputForAi(input.serialNumber, 80) || '[Not provided]'}`,
    `Merchant / Seller: ${sanitizeInputForAi(input.merchantName, 140)}`,
    `Invoice Number: ${sanitizeInputForAi(input.invoiceNumber, 80) || '[Not provided]'}`,
    `Purchase Date: ${sanitizeInputForAi(input.purchaseDate, 30) || '[Not provided]'}`,
    `Warranty Expiry Date: ${sanitizeInputForAi(input.warrantyExpiryDate ?? undefined, 30) || '[Not provided]'}`,
    `Complaint Reference: ${sanitizeInputForAi(input.complaintReferenceNumber, 80) || '[Not provided]'}`,
    `Issue Description: ${sanitizeInputForAi(input.issueDescription, 600)}`,
    `Service History: ${sanitizeInputForAi(input.serviceHistory, 400) || '[None recorded]'}`,
    `Requested Resolution: ${sanitizeInputForAi(input.requestedResolution, 200)}`,
  ]
    .filter(Boolean)
    .join('\n');

  return [
    'Draft a formal Indian consumer complaint / warranty assistance response.',
    'NEVER invent, guess, or fabricate invoice numbers, serial numbers, model numbers, purchase dates, prices, warranty terms, or ticket IDs.',
    'Return JSON: {"subject": string, "body": string}.',
    facts,
  ].join('\n');
}

export function parseAiComplaintResponse(
  rawText: string
): { subject: string; body: string } | null {
  const trimmed = rawText.trim();
  if (!trimmed) return null;

  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);
  if (!jsonMatch) return null;

  try {
    const parsed = JSON.parse(jsonMatch[0]) as { subject?: unknown; body?: unknown };
    const subject = typeof parsed.subject === 'string' ? parsed.subject.trim() : '';
    const body = typeof parsed.body === 'string' ? parsed.body.trim() : '';
    if (!subject || !body) return null;
    return { subject, body };
  } catch {
    return null;
  }
}

export function generateOfflineAssistantFallback(
  input: SmartComplaintRequest
): { subject: string; body: string; isDraft: boolean } {
  const rawInstr = (input.userInstruction ?? '').trim();
  const lower = rawInstr.toLowerCase();
  let action: AiAssistantAction = input.action ?? 'warranty_complaint';

  // Detect pure greetings / small talk / general Q&A in conversational chat mode
  const isGreeting =
    /^(hi+|hello+|hey+|hlo+|yo|namaste|good\s+(morning|afternoon|evening)|how\s+are\s+you|thanks?|thank\s+you|ok+|okay|cool|great|bye)[\s!?.]*$/i.test(
      rawInstr
    );
  const isCapabilityQuestion =
    /\b(what can you do|who are you|help me|how do you work|features)\b/i.test(lower);
  const isDraftVerb =
    /\b(draft|write|generate|compose|create|complaint|letter|email|mail|message|appeal|notice)\b/i.test(
      lower
    );

  const today = getTodayCalendarDate();
  const remainingWarrantyText = (() => {
    if (!input.warrantyExpiryDate) return 'No warranty expiry recorded';
    if (input.warrantyExpiryDate < today) {
      return `Expired on ${formatDateIN(input.warrantyExpiryDate)}`;
    }
    const { months, days } = diffCalendarMonthsAndDays(today, input.warrantyExpiryDate);
    const parts: string[] = [];
    if (months > 0) parts.push(`${months} ${months === 1 ? 'month' : 'months'}`);
    if (days > 0 || months === 0) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
    return `${parts.join(', ')} remaining (expires ${formatDateIN(input.warrantyExpiryDate)}, 11:59 PM)`;
  })();

  if (action === 'chat' || action === 'warranty_complaint') {
    if (isGreeting) {
      const hasProduct =
        input.productName && input.productName.trim() !== 'Product';
      const contextLine = hasProduct
        ? `I currently have your **${input.productName}** (${input.merchantName}, bought ${formatDateIN(input.purchaseDate)}) loaded — ${remainingWarrantyText}.`
        : 'You can pick any saved product at the top, or tell me about any purchase.';
      return {
        subject: '',
        isDraft: false,
        body: [
          `Hi ${input.customerName || 'there'}! How can I help you today?`,
          contextLine,
          'Ask me things like:\n• "When does my warranty expire?"\n• "Draft a repair or replacement complaint — screen is flickering"\n• "Translate my complaint to Hindi"\n• "What are my consumer escalation options?"',
        ].join('\n\n'),
      };
    }

    if (isCapabilityQuestion && !isDraftVerb) {
      return {
        subject: '',
        isDraft: false,
        body: [
          "I'm your BillKeeper Assistant. Using your saved invoice and warranty dates, I can:",
          '1. Answer questions about your remaining warranty validity, purchase date, invoice number, and seller details.\n2. Draft ready-to-send Warranty Repair, Replacement, Refund, and Delay Follow-up letters.\n3. Shorten messages for WhatsApp or translate complaints into Hindi.\n4. Give India consumer escalation steps (brand grievance desk / National Consumer Helpline 1915).',
          'Tell me your issue or tap a quick suggestion to begin.',
        ].join('\n\n'),
      };
    }

    if (/\b(hindi|translate|हिन्दी|हिंदी)\b/.test(lower)) {
      action = 'translate_hindi';
    } else if (/\b(short|shorter|brief|concise|2 lines|whatsapp)\b/.test(lower)) {
      action = 'shorten';
    } else if (/\b(next step|what should i do|helpline|rights|how to|escalat|guide)\b/.test(lower)) {
      action = 'explain_and_next_steps';
    } else if (
      /\b(warranty|expire|expiry|valid|summary|cover|status|remaining|left)\b/.test(lower) &&
      !isDraftVerb
    ) {
      action = 'summarize_warranty';
    } else if (/\b(refund|money back)\b/.test(lower)) {
      action = 'refund_request';
    } else if (/\b(replace|replacement|exchange)\b/.test(lower)) {
      action = 'replacement_request';
    } else if (/\b(follow.?up|delay|pending|no response)\b/.test(lower)) {
      action = 'service_followup';
    } else if (
      action === 'chat' &&
      !isDraftVerb &&
      !/\b(issue|problem|broken|damaged|defect|not working|repair|fault)\b/.test(lower)
    ) {
      // Conversational question / bill lookup reply
      return {
        subject: '',
        isDraft: false,
        body: [
          `Here is what I found for **${input.productName}**:`,
          `• Merchant: ${input.merchantName}\n• Purchased: ${formatDateIN(input.purchaseDate)}\n• Invoice No.: ${input.invoiceNumber || 'Not recorded'}\n• Warranty: ${remainingWarrantyText}`,
          'If your item has a defect or service delay, tell me what went wrong (e.g., "Battery drains fast, draft a repair complaint") and I will prepare a formal letter for you.',
        ].join('\n\n'),
      };
    }
  }

  const effectiveInput: SmartComplaintRequest = {
    ...input,
    templateType:
      action === 'refund_request'
        ? 'refund_request'
        : action === 'replacement_request'
          ? 'product_replacement'
          : action === 'service_followup'
            ? 'follow_up'
            : input.templateType,
    requestedResolution:
      action === 'refund_request'
        ? 'a full refund to the original payment method'
        : action === 'replacement_request'
          ? 'a free product replacement under warranty'
          : input.requestedResolution,
  };

  const base = generateComplaintText(effectiveInput);

  if (action === 'summarize_warranty') {
    const lines = [
      `Product: ${input.productName}`,
      input.brand ? `Brand: ${input.brand}` : '',
      input.modelNumber ? `Model: ${input.modelNumber}` : '',
      input.serialNumber ? `Serial No.: ${input.serialNumber}` : '',
      `Merchant: ${input.merchantName}`,
      `Purchase Date: ${formatDateIN(input.purchaseDate)}`,
      input.invoiceNumber ? `Invoice No.: ${input.invoiceNumber}` : '',
      `Warranty Validity (from today): ${remainingWarrantyText}`,
    ].filter(Boolean);
    return {
      subject: `Warranty Summary — ${input.productName}`,
      body: lines.join('\n'),
      isDraft: false,
    };
  }

  if (action === 'explain_and_next_steps') {
    const steps = [
      `1. Keep your invoice${input.invoiceNumber ? ` (#${input.invoiceNumber})` : ''} and product serial number${input.serialNumber ? ` (${input.serialNumber})` : ''} ready when contacting ${input.merchantName}.`,
      `2. Submit a written email/WhatsApp ticket citing the purchase date (${formatDateIN(input.purchaseDate)}) and current coverage (${remainingWarrantyText}).`,
      '3. Ask the authorized service centre for a signed job-sheet / complaint number and estimated turnaround date.',
      '4. If unresolved beyond 15 days, escalate to the brand nodal grievance desk or National Consumer Helpline (1915).',
    ];
    return {
      subject: `Recommended Next Steps — ${input.productName}`,
      body: steps.join('\n\n'),
      isDraft: false,
    };
  }

  if (action === 'shorten') {
    const shortLines = [
      `Hi ${input.merchantName} Support,`,
      `I am facing an issue with my ${input.productName}${input.invoiceNumber ? ` (Invoice #${input.invoiceNumber}, purchased ${formatDateIN(input.purchaseDate)})` : ''}: ${input.issueDescription}.`,
      input.warrantyExpiryDate ? `Warranty status: ${remainingWarrantyText}.` : '',
      `Please arrange: ${effectiveInput.requestedResolution}.`,
      `Regards, ${input.customerName}`,
    ].filter(Boolean);
    return {
      subject: `Service Request: ${input.productName}`,
      body: shortLines.join('\n'),
      isDraft: true,
    };
  }

  if (action === 'translate_hindi') {
    const hiLines = [
      `सेवा में, ${input.merchantName} ग्राहक सहायता टीम`,
      `विषय: ${input.productName} के लिए वारंटी / सेवा अनुरोध`,
      `मैंने दिनांक ${formatDateIN(input.purchaseDate)} को ${input.productName}${input.invoiceNumber ? ` (बिल नं. ${input.invoiceNumber})` : ''} खरीदा था।`,
      `समस्या: ${input.issueDescription}`,
      input.warrantyExpiryDate ? `वारंटी समाप्ति तिथि: ${formatDateIN(input.warrantyExpiryDate)}` : '',
      `अनुरोध: कृपया ${effectiveInput.requestedResolution} प्रदान करें।`,
      `धन्यवाद,\n${input.customerName}`,
    ].filter(Boolean);
    return {
      subject: `${input.productName} — वारंटी सहायता अनुरोध`,
      body: hiLines.join('\n\n'),
      isDraft: true,
    };
  }

  return { ...base, isDraft: true };
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function getManagedAiEndpoint(): string {
  return process.env.EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT?.trim() || DEFAULT_CLOUD_FUNCTION_URL;
}

/**
 * Developer-managed AI assistant. Never requires end users to enter API keys.
 * Authenticates with Firebase Auth ID token and falls back seamlessly offline.
 */
export async function generateSmartComplaintWithAi(params: {
  input: SmartComplaintRequest;
  consentGranted: boolean;
  overrideIdToken?: string | null;
  endpointOverride?: string;
}): Promise<SmartComplaintResult> {
  const fallback = generateOfflineAssistantFallback(params.input);

  if (!fallback.isDraft && params.input.action === 'chat') {
    // Conversational greetings & instant local lookups answer immediately with 0 delay
    return {
      subject: fallback.subject,
      body: fallback.body,
      source: 'template',
      isDraft: false,
    };
  }

  if (!params.consentGranted) {
    return {
      ...fallback,
      source: 'template',
      statusNote: 'Prepared using built-in template (enable AI consent above for custom AI drafting).',
    };
  }

  const limit = checkAndRecordAiRateLimit();
  if (!limit.allowed) {
    return {
      ...fallback,
      source: 'template',
      statusNote: `Prepared offline — please wait ${limit.retryAfterSeconds ?? 5}s before the next AI request.`,
    };
  }

  let idToken = params.overrideIdToken ?? null;
  if (!idToken && isFirebaseNativeAvailable()) {
    try {
      const auth = getFirebaseAuth();
      idToken = (await auth.currentUser?.getIdToken()) ?? null;
    } catch {
      idToken = null;
    }
  }

  if (!idToken) {
    return {
      ...fallback,
      source: 'template',
      statusNote: 'Drafted cleanly using built-in offline complaint engine.',
    };
  }

  const endpoint = params.endpointOverride ?? getManagedAiEndpoint();
  const payload = {
    task: params.input.action ?? params.input.templateType,
    userInstruction: sanitizeInputForAi(params.input.userInstruction, 450),
    context: {
      customerName: sanitizeInputForAi(params.input.customerName, 80),
      productName: sanitizeInputForAi(params.input.productName, 140),
      brand: sanitizeInputForAi(params.input.brand, 80),
      modelNumber: sanitizeInputForAi(params.input.modelNumber, 80),
      serialNumber: sanitizeInputForAi(params.input.serialNumber, 80),
      merchantName: sanitizeInputForAi(params.input.merchantName, 140),
      invoiceNumber: sanitizeInputForAi(params.input.invoiceNumber, 80),
      purchaseDate: sanitizeInputForAi(params.input.purchaseDate, 30),
      warrantyExpiryDate: sanitizeInputForAi(params.input.warrantyExpiryDate ?? undefined, 30),
      issueDescription: sanitizeInputForAi(params.input.issueDescription, 600),
      serviceHistory: sanitizeInputForAi(params.input.serviceHistory, 400),
      currentDraftBody: sanitizeInputForAi(params.input.currentDraftBody, 800),
    },
  };

  const attemptRequest = async (): Promise<Response> =>
    fetchWithTimeout(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(payload),
    });

  try {
    let response = await attemptRequest();
    if (response.status === 503) {
      response = await attemptRequest();
    }

    if (!response.ok) {
      const note =
        response.status === 429
          ? 'High traffic right now — drafted seamlessly on-device.'
          : 'Drafted on-device from your verified bill records.';
      return { ...fallback, source: 'template', statusNote: note };
    }

    const data = (await response.json()) as { subject?: string; body?: string };
    if (data.subject?.trim() && data.body?.trim()) {
      return {
        subject: data.subject.trim(),
        body: data.body.trim(),
        source: 'ai',
        isDraft: true,
        statusNote: 'Drafted by BillKeeper Assistant from your verified bill records.',
      };
    }

    return {
      ...fallback,
      source: 'template',
      statusNote: 'Drafted on-device from your verified bill records.',
    };
  } catch (err) {
    logSafeError('generateSmartComplaintWithAi', err);
    return {
      ...fallback,
      source: 'template',
      statusNote: 'Drafted on-device from your verified bill records.',
    };
  }
}
