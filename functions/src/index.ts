import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';

if (!admin.apps.length) {
  admin.initializeApp();
}

const GEMINI_API_KEY = defineSecret('GEMINI_API_KEY');
const GEMINI_URL =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

const MAX_BODY_CHARS = 3500;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;
const MAX_REQUESTS_PER_HOUR = 25;

// Sliding per-uid in-memory guard (augmented with Firestore usage counter in production)
const userBuckets = new Map<string, number[]>();

function sanitizeText(value: unknown, maxLen = 600): string {
  if (typeof value !== 'string') return '';
  return value
    .replace(/ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions?/gi, '[removed]')
    .replace(/(?:system\s*:|assistant\s*:|<\|im_start\|>)/gi, '')
    .trim()
    .slice(0, maxLen);
}

function allowRateLimit(uid: string): boolean {
  const now = Date.now();
  const prev = (userBuckets.get(uid) ?? []).filter((ts) => now - ts < RATE_LIMIT_WINDOW_MS);
  if (prev.length >= MAX_REQUESTS_PER_HOUR) {
    userBuckets.set(uid, prev);
    return false;
  }
  prev.push(now);
  userBuckets.set(uid, prev);
  return true;
}

export const aiComplaintAssistant = onRequest(
  {
    region: 'us-central1',
    secrets: [GEMINI_API_KEY],
    timeoutSeconds: 30,
    memory: '256MiB',
    maxInstances: 10,
  },
  async (req, res) => {
    if (req.method !== 'POST') {
      res.status(405).json({ error: 'Method not allowed' });
      return;
    }

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    let uid = '';
    try {
      const decoded = await admin.auth().verifyIdToken(token);
      uid = decoded.uid;
    } catch {
      res.status(401).json({ error: 'Invalid authentication token' });
      return;
    }

    if (!allowRateLimit(uid)) {
      res.status(429).json({ error: 'Hourly AI drafting limit reached. Please try again shortly.' });
      return;
    }

    const rawJson = JSON.stringify(req.body ?? {});
    if (rawJson.length > MAX_BODY_CHARS) {
      res.status(413).json({ error: 'Request payload exceeds allowed size' });
      return;
    }

    const apiKey = GEMINI_API_KEY.value();
    if (!apiKey) {
      res.status(503).json({ error: 'AI service not configured on server' });
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const task = sanitizeText(body.task, 40) || 'warranty_complaint';
    const userInstruction = sanitizeText(body.userInstruction, 500);
    const context = (body.context ?? {}) as Record<string, unknown>;

    const facts = [
      `Action Requested: ${task}`,
      userInstruction ? `User Instruction: ${userInstruction}` : '',
      `Customer Name: ${sanitizeText(context.customerName, 80) || 'Customer'}`,
      `Product Name: ${sanitizeText(context.productName, 140) || '[Not provided]'}`,
      `Brand: ${sanitizeText(context.brand, 80) || '[Not provided]'}`,
      `Model Number: ${sanitizeText(context.modelNumber, 80) || '[Not provided]'}`,
      `Serial Number: ${sanitizeText(context.serialNumber, 80) || '[Not provided]'}`,
      `Merchant: ${sanitizeText(context.merchantName, 140) || '[Not provided]'}`,
      `Invoice Number: ${sanitizeText(context.invoiceNumber, 80) || '[Not provided]'}`,
      `Purchase Date: ${sanitizeText(context.purchaseDate, 30) || '[Not provided]'}`,
      `Warranty Expiry: ${sanitizeText(context.warrantyExpiryDate, 30) || '[Not provided]'}`,
      `Issue Summary: ${sanitizeText(context.issueDescription, 600) || '[Not provided]'}`,
      `Service History: ${sanitizeText(context.serviceHistory, 400) || '[None recorded]'}`,
      `Current Draft Text: ${sanitizeText(context.currentDraftBody, 900) || '[None]'}`,
    ]
      .filter(Boolean)
      .join('\n');

    const prompt = [
      'You are BillKeeper’s built-in consumer rights & warranty assistant for Indian consumers.',
      'STRICT RULES:',
      '1. Use ONLY the verified purchase/claim facts below.',
      '2. NEVER invent, guess, or fabricate invoice numbers, serial numbers, purchase dates, warranty dates, prices, or ticket IDs.',
      '3. If a detail is marked [Not provided], omit it rather than inventing a placeholder value.',
      '4. Perform the requested action cleanly (draft formal complaint, replacement/refund/follow-up letter, shorten, translate to Hindi/English, summarize warranty, or suggest practical next steps).',
      '5. Return strictly valid JSON with keys {"subject": string, "body": string}.',
      '',
      facts,
    ].join('\n');

    try {
      const geminiRes = await fetch(GEMINI_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.3,
            responseMimeType: 'application/json',
          },
        }),
      });

      if (!geminiRes.ok) {
        const statusCode = geminiRes.status === 429 ? 429 : 502;
        res.status(statusCode).json({ error: 'AI upstream temporarily unavailable' });
        return;
      }

      const data = (await geminiRes.json()) as {
        candidates?: { content?: { parts?: { text?: string }[] } }[];
      };
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
      const parsed = JSON.parse(text) as { subject?: string; body?: string };
      if (!parsed.subject || !parsed.body) {
        res.status(502).json({ error: 'Invalid AI response format' });
        return;
      }

      res.status(200).json({
        subject: parsed.subject.trim(),
        body: parsed.body.trim(),
      });
    } catch {
      res.status(502).json({ error: 'Failed to reach AI service' });
    }
  }
);
