import {
  buildComplaintAiPrompt,
  checkAndRecordAiRateLimit,
  generateSmartComplaintWithAi,
  parseAiComplaintResponse,
  resetAiRateLimiterForTests,
} from '@/services/ai/complaintAiService';

describe('complaintAiService', () => {
  beforeEach(() => {
    resetAiRateLimiterForTests();
    jest.restoreAllMocks();
  });

  const sampleInput = {
    templateType: 'warranty_repair' as const,
    customerName: 'Kishore K',
    productName: 'Samsung Washing Machine',
    brand: 'Samsung',
    modelNumber: 'WW70T',
    merchantName: 'Croma Electronics',
    invoiceNumber: 'INV-2026-0091',
    purchaseDate: '2026-01-10',
    warrantyExpiryDate: '2028-01-10',
    issueDescription: 'Drum motor stops spinning mid-cycle',
    serviceHistory: 'Technician inspected on 2026-10-01',
    requestedResolution: 'Free motor repair under warranty',
  };

  it('builds a strictly grounded prompt that forbids hallucinating missing invoice/serial facts', () => {
    const prompt = buildComplaintAiPrompt({
      ...sampleInput,
      invoiceNumber: '',
      serialNumber: undefined,
    });
    expect(prompt).toContain('NEVER invent, guess, or fabricate');
    expect(prompt).toContain('Invoice Number: [Not provided]');
    expect(prompt).toContain('Serial Number: [Not provided]');
    expect(prompt).toContain('Samsung Washing Machine');
  });

  it('falls back to offline template when AI consent is not granted', async () => {
    const res = await generateSmartComplaintWithAi({
      input: sampleInput,
      consentGranted: false,
      provider: 'gemini',
      overrideApiKey: 'test-key',
    });
    expect(res.source).toBe('template');
    expect(res.subject).toContain('Samsung Washing Machine');
    expect(res.fallbackReason).toContain('consent');
  });

  it('uses Gemini JSON output cleanly when consent + key succeed', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    subject: 'Warranty Repair Request: Samsung Washing Machine (INV-2026-0091)',
                    body: 'Dear Croma Electronics Team,\n\nI request free warranty repair for my Samsung Washing Machine.',
                  }),
                },
              ],
            },
          },
        ],
      }),
    } as unknown as Response);

    const res = await generateSmartComplaintWithAi({
      input: sampleInput,
      consentGranted: true,
      provider: 'gemini',
      overrideApiKey: 'gemini-user-key',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [, init] = fetchSpy.mock.calls[0]!;
    expect((init?.headers as Record<string, string>)['x-goog-api-key']).toBe('gemini-user-key');
    expect(res.source).toBe('ai');
    expect(res.providerUsed).toBe('gemini');
    expect(res.subject).toContain('INV-2026-0091');
  });

  it('falls back cleanly when Gemini returns HTTP 429 quota exhaustion', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValueOnce({
      ok: false,
      status: 429,
      json: async () => ({}),
    } as unknown as Response);

    const res = await generateSmartComplaintWithAi({
      input: sampleInput,
      consentGranted: true,
      provider: 'gemini',
      overrideApiKey: 'gemini-user-key',
    });

    expect(res.source).toBe('template');
    expect(res.fallbackReason).toContain('quota');
    expect(res.body).toContain('Samsung Washing Machine');
  });

  it('enforces client cooldown rate limiting', () => {
    expect(checkAndRecordAiRateLimit(10_000).allowed).toBe(true);
    const blocked = checkAndRecordAiRateLimit(11_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(checkAndRecordAiRateLimit(15_000).allowed).toBe(true);
  });

  it('parses fenced JSON safely and rejects malformed strings', () => {
    const fallback = { subject: 'Sub', body: 'Body' };
    expect(
      parseAiComplaintResponse('```json\n{"subject":"Hello","body":"World"}\n```', fallback)
    ).toEqual({ subject: 'Hello', body: 'World' });
    expect(parseAiComplaintResponse('not valid json', fallback)).toBeNull();
  });
});
