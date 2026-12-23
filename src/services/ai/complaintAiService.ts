import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import {
  ComplaintTemplateInput,
  generateComplaintText,
} from '@/features/claims/complaintGenerator';
import { logSafeError } from '@/utils/errors';

export type AiComplaintProvider = 'gemini' | 'groq' | 'proxy';

export interface SmartComplaintRequest extends ComplaintTemplateInput {
  serviceHistory?: string;
}

export interface SmartComplaintResult {
  subject: string;
  body: string;
  source: 'ai' | 'template';
  providerUsed?: AiComplaintProvider;
  fallbackReason?: string;
}

const GEMINI_KEY_STORAGE = 'billkeeper:ai_gemini_api_key:v1';
const GROQ_KEY_STORAGE = 'billkeeper:ai_groq_api_key:v1';
const AI_PROVIDER_STORAGE = 'billkeeper:ai_provider:v1';
const AI_CONSENT_STORAGE = 'billkeeper:ai_consent:v1';

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
const GROQ_ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_MODEL = 'llama-3.3-70b-versatile';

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

export async function getAiConsent(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(AI_CONSENT_STORAGE);
    return v === 'true';
  } catch {
    return false;
  }
}

export async function setAiConsent(granted: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_CONSENT_STORAGE, granted ? 'true' : 'false');
  } catch (err) {
    logSafeError('setAiConsent', err);
  }
}

export async function getSelectedAiProvider(): Promise<AiComplaintProvider> {
  try {
    const val = await AsyncStorage.getItem(AI_PROVIDER_STORAGE);
    if (val === 'gemini' || val === 'groq' || val === 'proxy') return val;
  } catch {
    // ignore
  }
  if (process.env.EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT) return 'proxy';
  return 'gemini';
}

export async function setSelectedAiProvider(provider: AiComplaintProvider): Promise<void> {
  try {
    await AsyncStorage.setItem(AI_PROVIDER_STORAGE, provider);
  } catch (err) {
    logSafeError('setSelectedAiProvider', err);
  }
}

export async function getStoredAiApiKey(provider: 'gemini' | 'groq'): Promise<string | null> {
  try {
    const key = provider === 'gemini' ? GEMINI_KEY_STORAGE : GROQ_KEY_STORAGE;
    const val = await SecureStore.getItemAsync(key);
    return val?.trim() || null;
  } catch {
    return null;
  }
}

export async function saveStoredAiApiKey(
  provider: 'gemini' | 'groq',
  apiKey: string
): Promise<void> {
  const storageKey = provider === 'gemini' ? GEMINI_KEY_STORAGE : GROQ_KEY_STORAGE;
  const trimmed = apiKey.trim();
  if (!trimmed) {
    await SecureStore.deleteItemAsync(storageKey);
    return;
  }
  await SecureStore.setItemAsync(storageKey, trimmed);
}

export function buildComplaintAiPrompt(input: SmartComplaintRequest): string {
  const facts = [
    `Complaint Type: ${input.templateType}`,
    `Customer Name: ${input.customerName || 'Customer'}`,
    `Product Name: ${input.productName}`,
    `Brand: ${input.brand?.trim() || '[Not provided]'}`,
    `Model Number: ${input.modelNumber?.trim() || '[Not provided]'}`,
    `Serial Number: ${input.serialNumber?.trim() || '[Not provided]'}`,
    `Merchant / Seller: ${input.merchantName}`,
    `Invoice Number: ${input.invoiceNumber?.trim() || '[Not provided]'}`,
    `Purchase Date: ${input.purchaseDate || '[Not provided]'}`,
    `Warranty Expiry Date: ${input.warrantyExpiryDate || '[Not provided]'}`,
    `Complaint Reference: ${input.complaintReferenceNumber?.trim() || '[Not provided]'}`,
    `Issue Description: ${input.issueDescription}`,
    `Service History: ${input.serviceHistory?.trim() || '[None recorded]'}`,
    `Requested Resolution: ${input.requestedResolution}`,
  ].join('\n');

  return [
    'You are drafting a formal consumer warranty/service complaint email for an Indian consumer.',
    'STRICT ACCURACY RULES:',
    '1. Use ONLY the verified purchase and claim facts supplied below.',
    '2. NEVER invent, guess, or fabricate invoice numbers, serial numbers, model numbers, purchase dates, prices, warranty terms, or ticket IDs.',
    '3. If a field says "[Not provided]" or "[None recorded]", omit that line or do not cite a fake value.',
    '4. Write in polite, firm, professional consumer-rights language suitable for Indian service centres and brands.',
    '5. Include: concise Subject, Formal Greeting, Product & Purchase Summary, Issue Description, Relevant Warranty Context, Requested Resolution, and Professional Closing.',
    '6. Return strictly valid JSON with exact keys: {"subject": string, "body": string}. Do not include markdown outside JSON.',
    '',
    'VERIFIED PURCHASE & CLAIM FACTS:',
    facts,
  ].join('\n');
}

export function parseAiComplaintResponse(
  rawText: string,
  fallback: { subject: string; body: string }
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
    return fallback ? null : null;
  }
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

export async function generateSmartComplaintWithAi(params: {
  input: SmartComplaintRequest;
  consentGranted: boolean;
  provider?: AiComplaintProvider;
  overrideApiKey?: string | null;
}): Promise<SmartComplaintResult> {
  const fallback = generateComplaintText(params.input);

  if (!params.consentGranted) {
    return {
      ...fallback,
      source: 'template',
      fallbackReason: 'AI consent not enabled — using offline template.',
    };
  }

  const provider = params.provider ?? (await getSelectedAiProvider());
  const proxyUrl = process.env.EXPO_PUBLIC_AI_COMPLAINT_ENDPOINT?.trim();

  const apiKey =
    provider === 'proxy'
      ? null
      : (params.overrideApiKey ?? (await getStoredAiApiKey(provider)));

  if (provider === 'proxy' && !proxyUrl) {
    return {
      ...fallback,
      source: 'template',
      fallbackReason: 'No backend AI proxy URL configured — using offline template.',
    };
  }

  if (provider !== 'proxy' && !apiKey) {
    return {
      ...fallback,
      source: 'template',
      fallbackReason:
        'Add a free-tier Gemini or Groq API key in AI Settings to use AI drafting. Using offline template.',
    };
  }

  const limit = checkAndRecordAiRateLimit();
  if (!limit.allowed) {
    return {
      ...fallback,
      source: 'template',
      fallbackReason: `Rate limit reached. Wait ${limit.retryAfterSeconds ?? 5}s or edit the offline template below.`,
    };
  }

  const prompt = buildComplaintAiPrompt(params.input);

  try {
    if (provider === 'proxy' && proxyUrl) {
      const response = await fetchWithTimeout(proxyUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt,
          templateType: params.input.templateType,
        }),
      });
      if (!response.ok) {
        throw new Error(`Proxy error ${response.status}`);
      }
      const data = (await response.json()) as {
        subject?: string;
        body?: string;
        text?: string;
      };
      if (data.subject?.trim() && data.body?.trim()) {
        return {
          subject: data.subject.trim(),
          body: data.body.trim(),
          source: 'ai',
          providerUsed: 'proxy',
        };
      }
      const parsed = data.text ? parseAiComplaintResponse(data.text, fallback) : null;
      if (parsed) {
        return { ...parsed, source: 'ai', providerUsed: 'proxy' };
      }
      throw new Error('Malformed proxy response');
    }

    if (provider === 'gemini' && apiKey) {
      const response = await fetchWithTimeout(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.35,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!response.ok) {
        const reason =
          response.status === 429
            ? 'Gemini free-tier quota exceeded — switched to offline template.'
            : response.status === 401 || response.status === 403
              ? 'Gemini API key rejected — check your key or use offline template.'
              : `Gemini request failed (${response.status}) — using offline template.`;
        return { ...fallback, source: 'template', fallbackReason: reason };
      }

      const data = (await response.json()) as {
        candidates?: {
          content?: { parts?: { text?: string }[] };
        }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const parsed = parseAiComplaintResponse(text, fallback);
      if (parsed) {
        return { ...parsed, source: 'ai', providerUsed: 'gemini' };
      }
      return {
        ...fallback,
        source: 'template',
        fallbackReason: 'Could not parse AI output — using offline template.',
      };
    }

    if (provider === 'groq' && apiKey) {
      const response = await fetchWithTimeout(GROQ_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          temperature: 0.35,
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
        }),
      });

      if (!response.ok) {
        const reason =
          response.status === 429
            ? 'Groq free-tier rate limit reached — switched to offline template.'
            : 'Groq API request failed — using offline template.';
        return { ...fallback, source: 'template', fallbackReason: reason };
      }

      const data = (await response.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = data.choices?.[0]?.message?.content ?? '';
      const parsed = parseAiComplaintResponse(text, fallback);
      if (parsed) {
        return { ...parsed, source: 'ai', providerUsed: 'groq' };
      }
      return {
        ...fallback,
        source: 'template',
        fallbackReason: 'Could not parse AI output — using offline template.',
      };
    }
  } catch (err) {
    logSafeError('generateSmartComplaintWithAi', err);
    return {
      ...fallback,
      source: 'template',
      fallbackReason: 'Network unavailable or timed out — using offline template.',
    };
  }

  return {
    ...fallback,
    source: 'template',
    fallbackReason: 'Using offline template.',
  };
}
