import {
  OcrExtractionResult,
  OcrFieldSuggestion,
  OcrLineItemSuggestion,
} from '@/types/models';
import { normalizeToCalendarDate, rupeesToPaise } from '@/utils/formatters';

const KNOWN_BRANDS = [
  'Samsung',
  'Apple',
  'LG',
  'Sony',
  'Dell',
  'HP',
  'Lenovo',
  'Asus',
  'Acer',
  'Whirlpool',
  'Bosch',
  'IFB',
  'Voltas',
  'Daikin',
  'Blue Star',
  'Haier',
  'Panasonic',
  'Philips',
  'Bajaj',
  'Prestige',
  'Havells',
  'Crompton',
  'Xiaomi',
  'Redmi',
  'OnePlus',
  'Realme',
  'Vivo',
  'Oppo',
  'Nothing',
  'Motorola',
  'boAt',
  'JBL',
  'Canon',
  'Epson',
  'Nikon',
  'Godrej',
  'Eureka Forbes',
  'Dyson',
];

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function missing<T>(): OcrFieldSuggestion<T> {
  return { value: null, confidence: 'missing' };
}

export function extractGstin(text: string): OcrFieldSuggestion<string> {
  const upper = text.toUpperCase();
  const strictMatch = /\b([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1})\b/.exec(upper);
  if (strictMatch?.[1]) {
    return { value: strictMatch[1], confidence: 'high', sourceLine: strictMatch[0] };
  }
  const labeled = /(?:GSTIN|GST\s*NO|GST\s*IN)[:\s#-]*([A-Z0-9]{15})/i.exec(text);
  if (labeled?.[1]) {
    return { value: labeled[1].toUpperCase(), confidence: 'medium', sourceLine: labeled[0] };
  }
  return missing();
}

export function extractInvoiceNumber(text: string): OcrFieldSuggestion<string> {
  const patterns = [
    /(?:TAX\s+INVOICE\s*(?:NO|NUMBER|#)|INVOICE\s*(?:NO|NUMBER|#)|BILL\s*(?:NO|NUMBER|#)|INV\s*(?:NO|#))[:.\s-]*([A-Z0-9\/_-]{3,32})/i,
    /(?:ORDER\s*(?:ID|NO|NUMBER)|RECEIPT\s*(?:NO|#))[:.\s-]*([A-Z0-9\/_-]{4,32})/i,
  ];
  const lines = text.split(/\r?\n/);
  for (const line of lines) {
    for (let i = 0; i < patterns.length; i += 1) {
      const match = patterns[i]!.exec(line);
      if (match?.[1]) {
        const candidate = match[1].trim().replace(/[,;.]$/, '');
        if (candidate.length >= 3 && !/^(DATE|GST|TOTAL|AMOUNT)$/i.test(candidate)) {
          return {
            value: candidate,
            confidence: i === 0 ? 'high' : 'medium',
            sourceLine: line.trim(),
          };
        }
      }
    }
  }
  return missing();
}

export function extractPurchaseDate(text: string): OcrFieldSuggestion<string> {
  const lines = text.split(/\r?\n/);

  const datePatterns: Array<{ regex: RegExp; type: 'dmy' | 'iso' | 'text' }> = [
    { regex: /\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\b/, type: 'dmy' },
    { regex: /\b(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})\b/, type: 'iso' },
    {
      regex:
        /\b(\d{1,2})\s+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[,\s]+(\d{4})\b/i,
      type: 'text',
    },
  ];

  // Prioritize lines containing Date keywords
  const sortedLines = [...lines].sort((a, b) => {
    const aScore = /(invoice\s*date|bill\s*date|purchase\s*date|order\s*date|date)/i.test(a) ? 0 : 1;
    const bScore = /(invoice\s*date|bill\s*date|purchase\s*date|order\s*date|date)/i.test(b) ? 0 : 1;
    return aScore - bScore;
  });

  for (const line of sortedLines) {
    for (const pat of datePatterns) {
      const match = pat.regex.exec(line);
      if (!match) continue;
      let normalized: string | null = null;
      if (pat.type === 'text') {
        const day = Number(match[1]);
        const month = MONTH_MAP[(match[2] ?? '').toLowerCase()];
        const year = Number(match[3]);
        if (month && year >= 1990 && year <= 2100) {
          const mm = String(month).padStart(2, '0');
          const dd = String(day).padStart(2, '0');
          normalized = normalizeToCalendarDate(`${year}-${mm}-${dd}`);
        }
      } else {
        normalized = normalizeToCalendarDate((match[1] ?? '').replace(/\//g, '-'));
      }
      if (normalized) {
        const hasKeyword = /(date|dated|dt)/i.test(line);
        return {
          value: normalized,
          confidence: hasKeyword ? 'high' : 'medium',
          sourceLine: line.trim(),
        };
      }
    }
  }

  return missing();
}

export function parseIndianAmountToken(token: string): number | null {
  const cleaned = token
    .replace(/[₹]/g, '')
    .replace(/\b(?:Rs\.?|INR)\b/gi, '')
    .replace(/,/g, '')
    .trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(cleaned)) return null;
  const paise = rupeesToPaise(cleaned);
  return paise > 0 ? paise : null;
}

export function extractTotalAndTax(text: string): {
  totalAmountPaise: OcrFieldSuggestion<number>;
  taxAmountPaise: OcrFieldSuggestion<number>;
} {
  const lines = text.split(/\r?\n/);
  const amountRegex = /(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/gi;

  const totalCandidates: Array<{ paise: number; weight: number; line: string }> = [];
  const taxCandidates: Array<{ paise: number; weight: number; line: string }> = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const matches: number[] = [];
    let m: RegExpExecArray | null;
    amountRegex.lastIndex = 0;
    while ((m = amountRegex.exec(line)) !== null) {
      if (!m[1]) continue;
      // Ignore pure 4-digit years or 10-digit phone numbers unless prefixed by currency
      const hasCurrency = /(?:₹|Rs\.?|INR)/i.test(m[0]);
      const rawDigits = m[1].replace(/,/g, '');
      if (!hasCurrency && rawDigits.length >= 10 && !rawDigits.includes('.')) continue;
      const paise = parseIndianAmountToken(m[1]);
      if (paise !== null) matches.push(paise);
    }

    if (matches.length === 0) continue;
    const lastAmount = matches[matches.length - 1]!;

    if (/\b(grand\s*total|net\s*amount|amount\s*payable|total\s*payable|invoice\s*total|final\s*amount)\b/i.test(line)) {
      totalCandidates.push({ paise: lastAmount, weight: 10, line });
    } else if (/\btotal\b/i.test(line) && !/(sub\s*total|subtotal|tax\s*total|gst\s*total|total\s*qty|total\s*items)/i.test(line)) {
      totalCandidates.push({ paise: lastAmount, weight: 7, line });
    } else if (/(?:₹|Rs\.?|INR)/i.test(line)) {
      totalCandidates.push({ paise: lastAmount, weight: 2, line });
    }

    if (/\b(total\s*(?:gst|tax)|gst\s*amount|tax\s*amount|igst|cgst|sgst)\b/i.test(line)) {
      taxCandidates.push({ paise: lastAmount, weight: 8, line });
    }
  }

  let totalAmountPaise: OcrFieldSuggestion<number> = missing();
  if (totalCandidates.length > 0) {
    totalCandidates.sort((a, b) => b.weight - a.weight || b.paise - a.paise);
    const best = totalCandidates[0]!;
    totalAmountPaise = {
      value: best.paise,
      confidence: best.weight >= 10 ? 'high' : best.weight >= 7 ? 'medium' : 'low',
      sourceLine: best.line,
    };
  }

  let taxAmountPaise: OcrFieldSuggestion<number> = missing();
  if (taxCandidates.length > 0) {
    // Sum CGST + SGST if both appear separately and no combined Total GST line exists
    const combined = taxCandidates.find((t) => /total\s*(?:gst|tax)|gst\s*amount|tax\s*amount/i.test(t.line));
    if (combined) {
      taxAmountPaise = {
        value: combined.paise,
        confidence: 'medium',
        sourceLine: combined.line,
      };
    } else {
      const cgst = taxCandidates.find((t) => /\bcgst\b/i.test(t.line));
      const sgst = taxCandidates.find((t) => /\bsgst\b/i.test(t.line));
      if (cgst && sgst) {
        taxAmountPaise = {
          value: cgst.paise + sgst.paise,
          confidence: 'medium',
          sourceLine: `${cgst.line} + ${sgst.line}`,
        };
      } else {
        taxAmountPaise = {
          value: taxCandidates[0]!.paise,
          confidence: 'low',
          sourceLine: taxCandidates[0]!.line,
        };
      }
    }
  }

  return { totalAmountPaise, taxAmountPaise };
}

export function extractMerchantName(text: string): OcrFieldSuggestion<string> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const labeled = /(?:sold\s*by|merchant|seller|store|billed\s*by)[:\s-]+([A-Za-z0-9 &.,'-]{3,80})/i.exec(text);
  if (labeled?.[1]) {
    return {
      value: labeled[1].trim(),
      confidence: 'high',
      sourceLine: labeled[0],
    };
  }

  const ignorePattern = /^(tax\s*invoice|invoice|bill\s*of\s*supply|retail\s*invoice|gstin|date|original\s*for\s*recipient|receipt|cash\s*memo)/i;
  for (const line of lines.slice(0, 8)) {
    if (ignorePattern.test(line)) continue;
    if (/^\d+$/.test(line)) continue;
    if (line.length > 70) continue;
    return {
      value: line.replace(/[*_=]{2,}/g, '').trim(),
      confidence: 'medium',
      sourceLine: line,
    };
  }
  return missing();
}

export function extractBrandAndIdentifiers(text: string): {
  brand: OcrFieldSuggestion<string>;
  modelNumber: OcrFieldSuggestion<string>;
  serialNumber: OcrFieldSuggestion<string>;
} {
  let brand: OcrFieldSuggestion<string> = missing();
  for (const known of KNOWN_BRANDS) {
    const regex = new RegExp(`\\b${known}\\b`, 'i');
    const match = regex.exec(text);
    if (match) {
      brand = { value: known, confidence: 'medium', sourceLine: match[0] };
      break;
    }
  }

  let modelNumber: OcrFieldSuggestion<string> = missing();
  const modelMatch = /(?:model\s*(?:no|number|#)?|sku)[:\s-]+([A-Z0-9\/_-]{3,28})/i.exec(text);
  if (modelMatch?.[1]) {
    modelNumber = { value: modelMatch[1].trim(), confidence: 'medium', sourceLine: modelMatch[0] };
  }

  let serialNumber: OcrFieldSuggestion<string> = missing();
  const serialMatch =
    /(?:serial\s*(?:no|number|#)?|s\/n|imei(?:\s*1)?)[:\s-]+([A-Z0-9-]{5,30})/i.exec(text);
  if (serialMatch?.[1]) {
    serialNumber = {
      value: serialMatch[1].trim(),
      confidence: 'high',
      sourceLine: serialMatch[0],
    };
  }

  return { brand, modelNumber, serialNumber };
}

export function extractLineItems(text: string): OcrLineItemSuggestion[] {
  const lines = text.split(/\r?\n/);
  const items: OcrLineItemSuggestion[] = [];
  const skipRegex = /\b(total|subtotal|sub\s*total|cgst|sgst|igst|gst|tax|discount|round\s*off|shipping|delivery|amount\s*payable|balance)\b/i;
  const lineItemRegex =
    /^([A-Za-z][A-Za-z0-9\s()\/&.,-]{3,65}?)\s+(?:(\d+)\s*[xX*]\s*)?(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})*(?:\.[0-9]{1,2})?|[0-9]{3,7}(?:\.[0-9]{1,2})?)$/;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || skipRegex.test(line)) continue;
    const match = lineItemRegex.exec(line);
    if (match?.[1] && match[3]) {
      const paise = parseIndianAmountToken(match[3]);
      if (paise !== null && paise >= 1000) {
        items.push({
          name: match[1].trim(),
          quantity: match[2] ? Math.max(1, Number.parseInt(match[2], 10)) : 1,
          pricePaise: paise,
        });
      }
    }
  }
  return items.slice(0, 20);
}

export function parseInvoiceOcrText(
  rawText: string,
  sourceType: OcrExtractionResult['sourceType'] = 'image_mlkit'
): OcrExtractionResult {
  const trimmed = rawText.trim();
  const warnings: string[] = [];

  if (!trimmed) {
    return {
      rawText: '',
      sourceType,
      merchantName: missing(),
      productName: missing(),
      purchaseDate: missing(),
      invoiceNumber: missing(),
      totalAmountPaise: missing(),
      taxAmountPaise: missing(),
      gstin: missing(),
      brand: missing(),
      modelNumber: missing(),
      serialNumber: missing(),
      lineItems: [],
      warnings: ['No readable text was detected. Enter details manually below.'],
    };
  }

  const merchantName = extractMerchantName(trimmed);
  const purchaseDate = extractPurchaseDate(trimmed);
  const invoiceNumber = extractInvoiceNumber(trimmed);
  const gstin = extractGstin(trimmed);
  const { totalAmountPaise, taxAmountPaise } = extractTotalAndTax(trimmed);
  const { brand, modelNumber, serialNumber } = extractBrandAndIdentifiers(trimmed);
  const lineItems = extractLineItems(trimmed);

  const productName: OcrFieldSuggestion<string> =
    lineItems.length > 0
      ? { value: lineItems[0]!.name, confidence: 'medium', sourceLine: lineItems[0]!.name }
      : brand.value
        ? { value: `${brand.value} Product`, confidence: 'low' }
        : missing();

  if (totalAmountPaise.confidence === 'missing') {
    warnings.push('Could not reliably detect total amount.');
  }
  if (purchaseDate.confidence === 'missing') {
    warnings.push('Purchase date was not detected — please verify.');
  }

  return {
    rawText: trimmed,
    sourceType,
    merchantName,
    productName,
    purchaseDate,
    invoiceNumber,
    totalAmountPaise,
    taxAmountPaise,
    gstin,
    brand,
    modelNumber,
    serialNumber,
    lineItems,
    warnings,
  };
}
