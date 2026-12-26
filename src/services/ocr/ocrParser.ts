import {
  OcrExtractionResult,
  OcrFieldSuggestion,
  OcrLineItemSuggestion,
  PaymentMethod,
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
  'MSI',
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
  'Google',
  'boAt',
  'JBL',
  'Canon',
  'Epson',
  'Nikon',
  'Godrej',
  'Eureka Forbes',
  'Dyson',
  'IKEA',
  'Titan',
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

function isLikelyIndianPhoneNumber(token: string): boolean {
  const digits = token.replace(/[\s+()-]/g, '');
  return /^(?:91|0)?[6-9]\d{9}$/.test(digits);
}

function isLikelyGstin(token: string): boolean {
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/i.test(token.trim());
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
    /(?:TAX\s+INVOICE\s*(?:NO|NUMBER|#)|INVOICE\s*(?:NO|NUMBER|#)|BILL\s*(?:OF\s*SUPPLY\s*)?(?:NO|NUMBER|#)|INV\s*(?:NO|#))[\s:#.-]*([A-Z0-9\/_-]{3,32})/i,
    /(?:ORDER\s*(?:ID|NO|NUMBER)|RECEIPT\s*(?:NO|#)|VOUCHER\s*(?:NO|#)|DOCUMENT\s*(?:NO|#)|REF(?:ERENCE)?\s*(?:NO|ID|#))[\s:#.-]*([A-Z0-9\/_-]{4,32})/i,
  ];
  const lines = text.split(/\r?\n/);
  for (let idx = 0; idx < lines.length; idx += 1) {
    const line = lines[idx]!;
    // Never extract phone / helpline lines as invoice numbers
    if (/\b(?:phone|mobile|mob|tel|helpline|call|whatsapp|toll\s*free)\b/i.test(line)) {
      continue;
    }
    const candidateBlock = lines[idx + 1] ? `${line} ${lines[idx + 1]}` : line;
    for (let i = 0; i < patterns.length; i += 1) {
      const match = patterns[i]!.exec(line) ?? patterns[i]!.exec(candidateBlock);
      if (match?.[1]) {
        const candidate = match[1].trim().replace(/[,;.:]+$/, '');
        if (
          candidate.length >= 3 &&
          !/^(DATE|GST|GSTIN|TOTAL|AMOUNT|NUMBER|NO|INVOICE|BILL|NA|DETAILS)$/i.test(candidate) &&
          !isLikelyIndianPhoneNumber(candidate) &&
          !isLikelyGstin(candidate) &&
          !/^\d{6}$/.test(candidate) // ignore 6-digit Indian PIN codes
        ) {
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

  const datePatterns: { regex: RegExp; type: 'dmy' | 'iso' | 'text' }[] = [
    { regex: /\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\b/, type: 'dmy' },
    { regex: /\b(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2})\b/, type: 'iso' },
    {
      regex:
        /\b(\d{1,2})[\s-]+(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)[,\s-]+(\d{4})\b/i,
      type: 'text',
    },
  ];

  const scoreLine = (line: string): number => {
    // Deprioritize printed/expiry/due dates vs actual invoice/purchase/order dates
    if (/(printed\s*on|generated\s*on|due\s*date|expir(?:y|es)|valid\s*(?:till|until|upto))/i.test(line)) {
      return 3;
    }
    if (/(invoice\s*date|bill\s*date|purchase\s*date|order\s*date|date\s*of\s*issue|txn\s*date)/i.test(line)) {
      return 0;
    }
    if (/\b(date|dated|dt)\b/i.test(line)) {
      return 1;
    }
    return 2;
  };

  const sortedLines = [...lines].sort((a, b) => scoreLine(a) - scoreLine(b));

  for (const line of sortedLines) {
    const lineScore = scoreLine(line);
    if (lineScore === 3) continue; // skip expiry/printed dates during purchase-date scan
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
        let token = (match[1] ?? '').replace(/\//g, '-');
        // Expand 2-digit years (e.g., 14-12-26 -> 14-12-2026)
        const twoDigitYear = /^(\d{1,2})-(\d{1,2})-(\d{2})$/.exec(token);
        if (twoDigitYear) {
          const yr = Number(twoDigitYear[3]);
          const fullYear = yr >= 70 ? 1900 + yr : 2000 + yr;
          token = `${twoDigitYear[1]}-${twoDigitYear[2]}-${fullYear}`;
        }
        normalized = normalizeToCalendarDate(token);
      }
      if (normalized) {
        return {
          value: normalized,
          confidence: lineScore === 0 ? 'high' : lineScore === 1 ? 'medium' : 'low',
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
  subtotalPaise: OcrFieldSuggestion<number>;
  discountPaise: OcrFieldSuggestion<number>;
  taxAmountPaise: OcrFieldSuggestion<number>;
  cgstPaise: OcrFieldSuggestion<number>;
  sgstPaise: OcrFieldSuggestion<number>;
  igstPaise: OcrFieldSuggestion<number>;
} {
  const lines = text.split(/\r?\n/);
  const amountRegex =
    /(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]+(?:\.[0-9]{1,2})?)/gi;

  const totalCandidates: { paise: number; weight: number; line: string }[] = [];
  const subtotalCandidates: { paise: number; line: string }[] = [];
  const discountCandidates: { paise: number; line: string }[] = [];
  const combinedTaxCandidates: { paise: number; line: string }[] = [];
  let cgstPaise: OcrFieldSuggestion<number> = missing();
  let sgstPaise: OcrFieldSuggestion<number> = missing();
  let igstPaise: OcrFieldSuggestion<number> = missing();

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    if (/\b(?:phone|mobile|tel|helpline|gstin|pin\s*code|hsn|sac)\b/i.test(line)) {
      // Only skip lines that aren't currency lines
      if (!/(?:₹|Rs\.?|INR|total|amount|payable|cgst|sgst|igst|gst)/i.test(line)) {
        continue;
      }
    }

    const matches: number[] = [];
    const negativeMatches: number[] = [];
    let m: RegExpExecArray | null;
    amountRegex.lastIndex = 0;
    while ((m = amountRegex.exec(line)) !== null) {
      if (!m[1]) continue;
      const hasCurrency = /(?:₹|Rs\.?|INR)/i.test(m[0]);
      const rawDigits = m[1].replace(/,/g, '');
      // Ignore phone numbers, dates, and pure tax rate percentages even with spaces like "18.0 %"
      const afterIndex = m.index + m[0].length;
      if (!hasCurrency && /^\s*%/.test(line.slice(afterIndex))) continue;
      if (!hasCurrency && rawDigits.length >= 10 && !rawDigits.includes('.')) continue;
      const paise = parseIndianAmountToken(m[1]);
      if (paise !== null) {
        if (m.index > 0 && line[m.index - 1] === '-') {
          negativeMatches.push(paise);
        } else {
          matches.push(paise);
        }
      }
    }

    if (matches.length === 0) continue;
    const lastAmount = matches[matches.length - 1]!;

    // Detect multi-column GST invoice summary rows like:
    // "Total 1 1749.00 -100.00 1397.46 251.55 1649.00"
    if (/^total\b/i.test(line) && matches.length >= 4 && lastAmount >= 500) {
      const taxable = matches[matches.length - 3]!;
      const taxCol = matches[matches.length - 2]!;
      if (Math.abs(taxable + taxCol - lastAmount) <= 200) {
        subtotalCandidates.push({ paise: taxable, line });
        if (igstPaise.value === null && cgstPaise.value === null && sgstPaise.value === null) {
          combinedTaxCandidates.push({ paise: taxCol, line });
        }
      }
      if (negativeMatches.length > 0 && discountCandidates.length === 0) {
        discountCandidates.push({ paise: negativeMatches[0]!, line });
      }
    }

    if (/\b(sub\s*total|subtotal|taxable\s*(?:value|amount))\b/i.test(line)) {
      subtotalCandidates.push({ paise: lastAmount, line });
    } else if (/\b(discount|promo|coupon|savings)\b/i.test(line) && !/total/i.test(line)) {
      const discVal = negativeMatches[0] ?? lastAmount;
      discountCandidates.push({ paise: discVal, line });
    } else if (
      /\b(grand\s*total|net\s*(?:amount|payable)|amount\s*payable|total\s*payable|invoice\s*total|final\s*amount|total\s*(?:incl|amount)\b|amount\s*paid)\b/i.test(
        line
      )
    ) {
      totalCandidates.push({ paise: lastAmount, weight: 10, line });
    } else if (
      /\btotal\b/i.test(line) &&
      !/(sub\s*total|subtotal|tax\s*total|gst\s*total|total\s*tax|total\s*gst|total\s*qty|total\s*items|total\s*discount)/i.test(
        line
      )
    ) {
      totalCandidates.push({ paise: lastAmount, weight: 7, line });
    } else if (/(?:₹|Rs\.?|INR)/i.test(line) && !/\b(?:cgst|sgst|igst|tax|gst|mrp)\b/i.test(line)) {
      totalCandidates.push({ paise: lastAmount, weight: 2, line });
    }

    if (/\bcgst\b/i.test(line) && !/^\s*%/.test(line.split(/cgst/i)[1] ?? '')) {
      cgstPaise = { value: lastAmount, confidence: 'medium', sourceLine: line };
    } else if (/\bsgst\b/i.test(line) && !/^\s*%/.test(line.split(/sgst/i)[1] ?? '')) {
      sgstPaise = { value: lastAmount, confidence: 'medium', sourceLine: line };
    } else if (/\bigst\b/i.test(line) && !/igst[:\s]*\d+(?:\.\d+)?\s*%/i.test(line)) {
      igstPaise = { value: lastAmount, confidence: 'medium', sourceLine: line };
    } else if (/\b(total\s*(?:gst|tax)|gst\s*amount|tax\s*amount)\b/i.test(line)) {
      combinedTaxCandidates.push({ paise: lastAmount, line });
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

  const subtotalPaise: OcrFieldSuggestion<number> = subtotalCandidates[0]
    ? {
        value: subtotalCandidates[0].paise,
        confidence: 'medium',
        sourceLine: subtotalCandidates[0].line,
      }
    : missing();

  const discountPaise: OcrFieldSuggestion<number> = discountCandidates[0]
    ? {
        value: discountCandidates[0].paise,
        confidence: 'medium',
        sourceLine: discountCandidates[0].line,
      }
    : missing();

  let taxAmountPaise: OcrFieldSuggestion<number> = missing();
  if (combinedTaxCandidates[0]) {
    taxAmountPaise = {
      value: combinedTaxCandidates[0].paise,
      confidence: 'medium',
      sourceLine: combinedTaxCandidates[0].line,
    };
  } else if (cgstPaise.value !== null && sgstPaise.value !== null) {
    taxAmountPaise = {
      value: cgstPaise.value + sgstPaise.value,
      confidence: 'medium',
      sourceLine: `${cgstPaise.sourceLine ?? ''} + ${sgstPaise.sourceLine ?? ''}`,
    };
  } else if (igstPaise.value !== null) {
    taxAmountPaise = {
      value: igstPaise.value,
      confidence: 'medium',
      sourceLine: igstPaise.sourceLine,
    };
  }

  return {
    totalAmountPaise,
    subtotalPaise,
    discountPaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
  };
}

export function extractMerchantName(text: string): OcrFieldSuggestion<string> {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 3);

  const labeled =
    /\b(?:sold\s*by|merchant|seller|store|billed\s*by|dealer)[ \t]*[:\-][ \t]*([A-Za-z0-9 &.,'-]{3,80})/i.exec(
      text
    );
  if (labeled?.[1]) {
    return {
      value: labeled[1].replace(/[,;.\s]+$/, '').trim(),
      confidence: 'high',
      sourceLine: labeled[0],
    };
  }

  // Handle multi-line "Billed From\nCompany Name" blocks
  const billedFromIdx = lines.findIndex((l) => /^billed\s*from$/i.test(l));
  if (billedFromIdx >= 0 && lines[billedFromIdx + 1]) {
    const nextLine = lines[billedFromIdx + 1]!.replace(/[,;.\s]+$/, '').trim();
    if (nextLine.length >= 3 && !/^(gstin|pan|address)/i.test(nextLine)) {
      return {
        value: nextLine,
        confidence: 'medium',
        sourceLine: lines[billedFromIdx + 1],
      };
    }
  }

  const ignorePattern =
    /^(?:synthetic\s+test|sample\s+only|test\s+document|tax\s*invoice|invoice(?:\s*(?:no|#|date))?|bill\s*(?:of\s*supply|to|no|#)|ship\s*to|billing\s*address|shipping\s*address|ship-?from|shipped\s*(?:to|from)|place\s*of\s*origin|destination|consign(?:or|ee)|returns\s*policy|total\s*items|e\.?\s*&\s*o\.?\s*e\.?|page\s+\d+\s+of\s+\d+|retail\s*invoice|gstin|date|original\s*for\s*recipient|receipt(?:\s*(?:no|#))?|cash\s*memo|warranty\s*(?:card|certificate)|certificate\s*of\s*warranty|duplicate|phone|tel|address|order\s*(?:id|no))/i;
  for (const line of lines.slice(0, 12)) {
    if (ignorePattern.test(line)) continue;
    if (/^\d+$/.test(line)) continue;
    if (isLikelyIndianPhoneNumber(line) || isLikelyGstin(line)) continue;
    if (line.length > 70) continue;
    return {
      value: line.replace(/[*_=]{2,}/g, '').replace(/[,;.\s]+$/, '').trim(),
      confidence: 'medium',
      sourceLine: line,
    };
  }
  return missing();
}

export function extractMerchantAddress(text: string): OcrFieldSuggestion<string> {
  const labeled = /(?:address|location|branch)[:\s-]+([^\n]{8,140})/i.exec(text);
  if (labeled?.[1]) {
    return { value: labeled[1].trim(), confidence: 'medium', sourceLine: labeled[0] };
  }
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  for (const line of lines.slice(0, 12)) {
    if (/\b\d{6}\b/.test(line) && /[A-Za-z]{3,}/.test(line) && !/invoice|gstin/i.test(line)) {
      return { value: line, confidence: 'low', sourceLine: line };
    }
  }
  return missing();
}

export function extractPaymentMethod(text: string): OcrFieldSuggestion<PaymentMethod> {
  if (/\b(upi|gpay|google\s*pay|phonepe|paytm|bhim|vpa)\b/i.test(text)) {
    return { value: 'upi', confidence: 'high' };
  }
  if (/\b(emi|no\s*cost\s*emi|bajaj\s*finserv|instalment)\b/i.test(text)) {
    return { value: 'emi', confidence: 'high' };
  }
  if (/\b(credit\s*card|cc\s*payment)\b/i.test(text)) {
    return { value: 'credit_card', confidence: 'high' };
  }
  if (/\b(debit\s*card|atm\s*card)\b/i.test(text)) {
    return { value: 'debit_card', confidence: 'high' };
  }
  if (/\b(net\s*banking|neft|imps|rtgs)\b/i.test(text)) {
    return { value: 'net_banking', confidence: 'medium' };
  }
  if (/\b(cash\s*(?:paid|received|memo)|paid\s*by\s*cash)\b/i.test(text)) {
    return { value: 'cash', confidence: 'high' };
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
  const modelMatch =
    /(?:model\s*(?:no|number|#)?|mtm|sku|part\s*no)[:\s-]+([A-Z0-9\/_-]{3,28})/i.exec(text);
  if (modelMatch?.[1] && !isLikelyGstin(modelMatch[1])) {
    modelNumber = { value: modelMatch[1].trim(), confidence: 'medium', sourceLine: modelMatch[0] };
  }

  let serialNumber: OcrFieldSuggestion<string> = missing();
  const serialMatch =
    /(?:serial\s*(?:no|number|#)?|s\/n|imei(?:\s*1)?)[:\s-]+([A-Z0-9-]{5,30})/i.exec(text);
  if (serialMatch?.[1] && !isLikelyGstin(serialMatch[1]) && !isLikelyIndianPhoneNumber(serialMatch[1])) {
    serialNumber = {
      value: serialMatch[1].trim(),
      confidence: 'high',
      sourceLine: serialMatch[0],
    };
  }

  return { brand, modelNumber, serialNumber };
}

export function extractWarrantyAndReturnInfo(text: string): {
  warrantyMonths: OcrFieldSuggestion<number>;
  warrantyExpiryDate: OcrFieldSuggestion<string>;
  returnWindowDays: OcrFieldSuggestion<number>;
  serviceContact: OcrFieldSuggestion<string>;
  registrationRef: OcrFieldSuggestion<string>;
} {
  let warrantyMonths: OcrFieldSuggestion<number> = missing();
  const wYearMatch = /(?:warranty|coverage|guarantee)[^\n]{0,35}?(\d{1,2})\s*(?:years?|yrs?)\b/i.exec(
    text
  ) ?? /\b(\d{1,2})\s*(?:years?|yrs?)\s*(?:manufacturer|seller|brand|extended|standard)?\s*warranty\b/i.exec(text);
  const wMonthMatch = /(?:warranty|coverage|guarantee)[^\n]{0,35}?(\d{1,3})\s*(?:months?|mos?)\b/i.exec(
    text
  ) ?? /\b(\d{1,3})\s*(?:months?|mos?)\s*(?:manufacturer|seller|brand|extended|standard)?\s*warranty\b/i.exec(text);

  if (wYearMatch?.[1]) {
    const yrs = Number.parseInt(wYearMatch[1], 10);
    if (yrs >= 1 && yrs <= 20) {
      warrantyMonths = { value: yrs * 12, confidence: 'high', sourceLine: wYearMatch[0] };
    }
  } else if (wMonthMatch?.[1]) {
    const mos = Number.parseInt(wMonthMatch[1], 10);
    if (mos >= 1 && mos <= 240) {
      warrantyMonths = { value: mos, confidence: 'high', sourceLine: wMonthMatch[0] };
    }
  }

  let warrantyExpiryDate: OcrFieldSuggestion<string> = missing();
  const expMatch =
    /(?:warranty\s*(?:valid\s*(?:till|until|upto)|expir(?:y|es))|valid\s*(?:till|until|upto)|expires\s*on)[:\s-]*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})/i.exec(
      text
    );
  if (expMatch?.[1]) {
    const norm = normalizeToCalendarDate(expMatch[1].replace(/\//g, '-'));
    if (norm) {
      warrantyExpiryDate = { value: norm, confidence: 'high', sourceLine: expMatch[0] };
    }
  }

  let returnWindowDays: OcrFieldSuggestion<number> = missing();
  const retMatch =
    /(?:return|replacement|exchange)\s*(?:window|policy|period|within)?[:\s-]*(\d{1,2})\s*days?\b/i.exec(
      text
    ) ?? /\b(\d{1,2})\s*days?\s*(?:return|replacement|exchange)\b/i.exec(text);
  if (retMatch?.[1]) {
    const d = Number.parseInt(retMatch[1], 10);
    if (d >= 1 && d <= 90) {
      returnWindowDays = { value: d, confidence: 'high', sourceLine: retMatch[0] };
    }
  }

  let serviceContact: OcrFieldSuggestion<string> = missing();
  const contactMatch =
    /(?:service\s*(?:centre|center|helpline|support)|care\s*no|support\s*email)[:\s-]*([A-Za-z0-9@.+_\-\s]{6,60})/i.exec(
      text
    );
  if (contactMatch?.[1]) {
    serviceContact = {
      value: contactMatch[1].trim(),
      confidence: 'medium',
      sourceLine: contactMatch[0],
    };
  }

  let registrationRef: OcrFieldSuggestion<string> = missing();
  const regMatch = /(?:registration\s*(?:no|id|ref)|certificate\s*no|policy\s*no)[:\s#-]*([A-Z0-9\/_-]{4,32})/i.exec(
    text
  );
  if (regMatch?.[1]) {
    registrationRef = {
      value: regMatch[1].trim(),
      confidence: 'high',
      sourceLine: regMatch[0],
    };
  }

  return {
    warrantyMonths,
    warrantyExpiryDate,
    returnWindowDays,
    serviceContact,
    registrationRef,
  };
}

const FEE_ONLY_ITEM_REGEX =
  /\b(?:protect\s*promise\s*fee|promise\s*fee|gt\s*charges?|shipping\s*(?:fee|charges?)|delivery\s*(?:fee|charges?)|convenience\s*fee|handling\s*(?:fee|charges?)|packing\s*(?:fee|charges?)|platform\s*fee|cod\s*fee|gift\s*wrap)\b/i;

export function isFeeOnlyProductName(name: string | null | undefined): boolean {
  if (!name) return false;
  return FEE_ONLY_ITEM_REGEX.test(name.trim());
}

/**
 * Extracts multi-line e-commerce product titles (e.g., Flipkart's Title column below
 * HSN/SAC / FSN / ASIN and above Warranty / IGST / Total rows).
 */
export function extractEcommerceProductBlock(text: string): OcrFieldSuggestion<string> {
  const lines = text.split(/\r?\n/).map((l) => l.trim());
  const blockStartMarkers = /^(?:HSN\/SAC|HSN|SAC|FSN|ASIN|SKU)\s*[:#-]/i;
  const blockStopMarkers =
    /^(?:Warranty:|IGST:|CGST:|SGST:|Total\b|Grand Total|Description\b|Product\b|Title\b|Qty\b|Gross\b|Discounts\b|Taxable\b|1\s+\d|^\d+\s+\d)/i;

  for (let i = 0; i < lines.length; i += 1) {
    if (!blockStartMarkers.test(lines[i]!)) continue;

    // Advance past adjacent FSN / HSN / SKU code lines
    let cursor = i + 1;
    while (
      cursor < lines.length &&
      (blockStartMarkers.test(lines[cursor]!) || /^[A-Z0-9]{8,20}$/.test(lines[cursor]!))
    ) {
      cursor += 1;
    }

    const titleLines: string[] = [];
    while (cursor < lines.length && titleLines.length < 6) {
      const cur = lines[cursor]!;
      if (!cur) {
        cursor += 1;
        continue;
      }
      if (blockStopMarkers.test(cur)) break;
      if (/^[0-9,.\s-]+$/.test(cur)) break;
      titleLines.push(cur);
      cursor += 1;
    }

    const combined = titleLines.join(' ').replace(/\s+/g, ' ').trim();
    if (combined.length >= 4 && !isFeeOnlyProductName(combined)) {
      return {
        value: combined.slice(0, 120),
        confidence: 'high',
        sourceLine: titleLines[0],
      };
    }
  }
  return missing();
}

export function extractLineItems(text: string): OcrLineItemSuggestion[] {
  const lines = text.split(/\r?\n/);
  const items: OcrLineItemSuggestion[] = [];
  const skipRegex =
    /\b(total|subtotal|sub\s*total|cgst|sgst|igst|gst|tax|discount|round\s*off|shipping|delivery|amount\s*payable|balance|mrp\s*savings)\b/i;
  const lineItemRegex =
    /^([A-Za-z][A-Za-z0-9\s()\/&.,-]{3,70}?)\s+(?:(\d+)\s*[xX*]\s*)?(?:₹|Rs\.?|INR)?\s*([0-9]{1,3}(?:,[0-9]{2,3})+(?:\.[0-9]{1,2})?|[0-9]{2,7}(?:\.[0-9]{1,2})?)$/;

  for (const raw of lines) {
    const line = raw.trim();
    if (!line || skipRegex.test(line)) continue;
    const match = lineItemRegex.exec(line);
    if (match?.[1] && match[3]) {
      const paise = parseIndianAmountToken(match[3]);
      if (paise !== null && paise >= 500) {
        items.push({
          name: match[1].trim(),
          quantity: match[2] ? Math.max(1, Number.parseInt(match[2], 10)) : 1,
          pricePaise: paise,
        });
      }
    }
  }
  // Prefer actual products ahead of auxiliary fee lines (Protect Promise Fee, GT Charges)
  items.sort((a, b) => Number(isFeeOnlyProductName(a.name)) - Number(isFeeOnlyProductName(b.name)));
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
      documentKind: 'invoice',
      merchantName: missing(),
      merchantAddress: missing(),
      productName: missing(),
      purchaseDate: missing(),
      invoiceNumber: missing(),
      totalAmountPaise: missing(),
      subtotalPaise: missing(),
      discountPaise: missing(),
      taxAmountPaise: missing(),
      cgstPaise: missing(),
      sgstPaise: missing(),
      igstPaise: missing(),
      gstin: missing(),
      paymentMethod: missing(),
      brand: missing(),
      modelNumber: missing(),
      serialNumber: missing(),
      warrantyMonths: missing(),
      warrantyExpiryDate: missing(),
      returnWindowDays: missing(),
      serviceContact: missing(),
      registrationRef: missing(),
      lineItems: [],
      warnings: ['No readable text was detected. Enter details manually below.'],
    };
  }

  const merchantName = extractMerchantName(trimmed);
  const merchantAddress = extractMerchantAddress(trimmed);
  const purchaseDate = extractPurchaseDate(trimmed);
  const invoiceNumber = extractInvoiceNumber(trimmed);
  const gstin = extractGstin(trimmed);
  const {
    totalAmountPaise,
    subtotalPaise,
    discountPaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
  } = extractTotalAndTax(trimmed);
  const paymentMethod = extractPaymentMethod(trimmed);
  const { brand, modelNumber, serialNumber } = extractBrandAndIdentifiers(trimmed);
  const warrantyInfo = extractWarrantyAndReturnInfo(trimmed);
  const lineItems = extractLineItems(trimmed);

  const ecomProduct = extractEcommerceProductBlock(trimmed);
  const nonFeeLineItem = lineItems.find((it) => !isFeeOnlyProductName(it.name));
  const labeledProduct = /(?:product\s*name|item\s*description|model\s*name)[:\s-]+([^\n]{3,80})/i.exec(
    trimmed
  );
  const productName: OcrFieldSuggestion<string> = labeledProduct?.[1]
    ? { value: labeledProduct[1].trim(), confidence: 'high', sourceLine: labeledProduct[0] }
    : ecomProduct.value
      ? ecomProduct
      : nonFeeLineItem
        ? { value: nonFeeLineItem.name, confidence: 'medium', sourceLine: nonFeeLineItem.name }
        : brand.value
          ? { value: `${brand.value} Product`, confidence: 'low' }
          : lineItems[0]
            ? { value: lineItems[0].name, confidence: 'low', sourceLine: lineItems[0].name }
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
    documentKind: 'invoice',
    merchantName,
    merchantAddress,
    productName,
    purchaseDate,
    invoiceNumber,
    totalAmountPaise,
    subtotalPaise,
    discountPaise,
    taxAmountPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    gstin,
    paymentMethod,
    brand,
    modelNumber,
    serialNumber,
    ...warrantyInfo,
    lineItems,
    warnings,
  };
}

export function parseWarrantyDocumentText(
  rawText: string,
  sourceType: OcrExtractionResult['sourceType'] = 'image_mlkit'
): OcrExtractionResult {
  const base = parseInvoiceOcrText(rawText, sourceType);
  const startDateMatch =
    /(?:warranty\s*start|start\s*date|date\s*of\s*purchase|purchased\s*on)[:\s-]*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}|\d{4}-\d{1,2}-\d{1,2})/i.exec(
      rawText
    );
  const normalizedStart = startDateMatch?.[1]
    ? normalizeToCalendarDate(startDateMatch[1].replace(/\//g, '-'))
    : null;

  return {
    ...base,
    documentKind: 'warranty_card',
    purchaseDate: normalizedStart
      ? { value: normalizedStart, confidence: 'high', sourceLine: startDateMatch?.[0] }
      : base.purchaseDate,
    warnings:
      base.warrantyMonths?.value || base.warrantyExpiryDate?.value
        ? base.warnings.filter((w) => !w.includes('total amount'))
        : [
            'Warranty duration or expiry date could not be verified automatically — please confirm below.',
          ],
  };
}

function scoreParsedInvoicePage(rawText: string, res: OcrExtractionResult): number {
  let score = 0;
  if (/\btax\s+invoice\b/i.test(rawText)) score += 25;
  if (/\bbill\s+of\s+supply\b/i.test(rawText) || /\bgta\s+supplier\b/i.test(rawText)) score -= 25;
  if (res.productName.value && !isFeeOnlyProductName(res.productName.value)) score += 35;
  if (isFeeOnlyProductName(res.productName.value)) score -= 20;
  if (res.warrantyMonths?.value) score += 15;
  if (res.invoiceNumber.value) score += 8;
  if (res.totalAmountPaise.value) {
    score += res.totalAmountPaise.value >= 10000 ? 15 : 3;
  }
  return score;
}

/**
 * Parses multi-page invoices (such as Flipkart PDFs that place a ₹19 fee invoice on Page 1,
 * the main product Tax Invoice on Page 2, and a Courier Bill of Supply on Pages 3-4) so the
 * main product purchase wins cleanly instead of auxiliary fee pages.
 */
export function parseMultiPageInvoiceText(
  pages: string[],
  sourceType: OcrExtractionResult['sourceType'] = 'pdf_text'
): OcrExtractionResult {
  const nonEmptyPages = pages.map((p) => p.trim()).filter((p) => p.length > 0);
  if (nonEmptyPages.length === 0) {
    return parseInvoiceOcrText('', sourceType);
  }
  if (nonEmptyPages.length === 1) {
    return parseInvoiceOcrText(nonEmptyPages[0]!, sourceType);
  }

  const parsedPages = nonEmptyPages.map((pageText) => ({
    pageText,
    parsed: parseInvoiceOcrText(pageText, sourceType),
  }));

  const ranked = [...parsedPages].sort(
    (a, b) =>
      scoreParsedInvoicePage(b.pageText, b.parsed) -
      scoreParsedInvoicePage(a.pageText, a.parsed)
  );
  const primary = ranked[0]!.parsed;

  // Fill any missing secondary fields from sibling pages when absent on primary page
  const pickFallback = <T>(
    getter: (r: OcrExtractionResult) => OcrFieldSuggestion<T>
  ): OcrFieldSuggestion<T> => {
    const first = getter(primary);
    if (first.value !== null && first.confidence !== 'missing') return first;
    for (const item of ranked.slice(1)) {
      const cand = getter(item.parsed);
      if (cand.value !== null && cand.confidence !== 'missing') return cand;
    }
    return first;
  };

  return {
    ...primary,
    rawText: nonEmptyPages.join('\n\n--- PAGE BREAK ---\n\n'),
    merchantName: pickFallback((r) => r.merchantName),
    merchantAddress: pickFallback((r) => r.merchantAddress ?? missing()),
    gstin: pickFallback((r) => r.gstin),
    paymentMethod: pickFallback((r) => r.paymentMethod ?? missing()),
    warrantyMonths: pickFallback((r) => r.warrantyMonths ?? missing()),
    warrantyExpiryDate: pickFallback((r) => r.warrantyExpiryDate ?? missing()),
    returnWindowDays: pickFallback((r) => r.returnWindowDays ?? missing()),
    serviceContact: pickFallback((r) => r.serviceContact ?? missing()),
  };
}
