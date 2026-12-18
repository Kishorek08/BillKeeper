import { parseInvoiceOcrText } from './ocrParser';
import { createEmptyBillDraft, createEmptyProductDraft } from '@/services/storage/draftService';
import { BillDraft, PaymentMethod } from '@/types/models';
import {
  formatINR,
  getTodayCalendarDate,
  normalizeToCalendarDate,
  paiseToRupeesString,
  rupeesToPaise,
} from '@/utils/formatters';

export type ScannedCodeKind =
  | 'upi'
  | 'gst_invoice'
  | 'invoice_url'
  | 'product_barcode'
  | 'text';

export interface ParsedQrPayload {
  kind: ScannedCodeKind;
  badgeLabel: string;
  rawData: string;
  barcodeType: string;
  summaryTitle: string;
  summarySubtitle: string;
  merchantName?: string;
  merchantContact?: string;
  invoiceNumber?: string;
  gstin?: string;
  purchaseDate?: string;
  totalAmountPaise?: number | null;
  paymentMethod?: PaymentMethod;
  productName?: string;
  serialNumber?: string;
  notes?: string;
}

const ONE_D_BARCODE_TYPES = new Set([
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'code93',
  'itf14',
  'codabar',
]);

function decodeQueryValue(val: string): string {
  try {
    return decodeURIComponent(val.replace(/\+/g, ' ')).trim();
  } catch {
    return val.replace(/\+/g, ' ').trim();
  }
}

function parseQueryString(query: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of query.split('&')) {
    if (!part) continue;
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = decodeQueryValue(part.slice(0, eqIdx)).toLowerCase();
    const value = decodeQueryValue(part.slice(eqIdx + 1));
    if (key && value) {
      out[key] = value;
    }
  }
  return out;
}

function tryDecodeJwtJsonPayload(token: string): Record<string, unknown> | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const b64 = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padded = b64 + '='.repeat((4 - (b64.length % 4)) % 4);
    if (typeof globalThis.atob !== 'function') return null;
    const decoded = globalThis.atob(padded);
    const parsed = JSON.parse(decoded) as Record<string, unknown>;
    if (typeof parsed.data === 'string') {
      try {
        return JSON.parse(parsed.data) as Record<string, unknown>;
      } catch {
        return parsed;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function extractString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'string' && val.trim()) {
      return val.trim();
    }
  }
  return undefined;
}

function extractAmountPaise(obj: Record<string, unknown>, keys: string[]): number | null {
  for (const k of keys) {
    const val = obj[k];
    if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
      return Math.round(val * 100);
    }
    if (typeof val === 'string' && val.trim()) {
      const p = rupeesToPaise(val);
      if (p !== null && p > 0) return p;
    }
  }
  return null;
}

function hostToMerchantName(host: string): string {
  const cleaned = host
    .replace(/^www\./i, '')
    .split('.')[0]
    ?.replace(/[-_]+/g, ' ');
  if (!cleaned) return 'Online Merchant';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

export function parseScannedCode(
  rawInput: string,
  barcodeType = 'qr'
): ParsedQrPayload {
  const rawData = rawInput.trim();
  const normalizedType = barcodeType.toLowerCase();
  const today = getTodayCalendarDate();

  // 1. UPI Merchant / Payment QR (upi://pay?pa=...&pn=...&am=...)
  if (/^upi:\/\/(pay|mandate)/i.test(rawData)) {
    const qIndex = rawData.indexOf('?');
    const params = qIndex >= 0 ? parseQueryString(rawData.slice(qIndex + 1)) : {};
    const merchantName = params.pn || params.pa?.split('@')[0] || 'UPI Merchant';
    const amountPaise = params.am ? rupeesToPaise(params.am) : null;
    const upiId = params.pa;
    const note = params.tn;
    const txRef = params.tr;

    const noteParts = [
      upiId ? `UPI ID: ${upiId}` : '',
      note ? `Note: ${note}` : '',
      txRef ? `Ref: ${txRef}` : '',
    ].filter(Boolean);

    return {
      kind: 'upi',
      badgeLabel: 'UPI Merchant QR',
      rawData,
      barcodeType: normalizedType,
      summaryTitle: merchantName,
      summarySubtitle: [
        amountPaise ? formatINR(amountPaise) : null,
        upiId ?? 'UPI Payment QR',
      ]
        .filter(Boolean)
        .join(' • '),
      merchantName,
      merchantContact: upiId,
      invoiceNumber: txRef,
      purchaseDate: today,
      totalAmountPaise: amountPaise,
      paymentMethod: 'upi',
      productName: note || undefined,
      notes: noteParts.join('\n') || undefined,
    };
  }

  // 2. Indian GST E-Invoice JSON or Signed JWT QR
  let jsonObj: Record<string, unknown> | null = null;
  if (rawData.startsWith('{') && rawData.endsWith('}')) {
    try {
      jsonObj = JSON.parse(rawData) as Record<string, unknown>;
    } catch {
      jsonObj = null;
    }
  } else if (rawData.startsWith('eyJ') && rawData.split('.').length === 3) {
    jsonObj = tryDecodeJwtJsonPayload(rawData);
  }

  if (jsonObj) {
    const gstin = extractString(jsonObj, [
      'SellerGstin',
      'sellerGstin',
      'gstin',
      'GSTIN',
      'SellerGSTIN',
    ]);
    const merchantName = extractString(jsonObj, [
      'SellerName',
      'sellerName',
      'SellerLglNm',
      'merchantName',
      'merchant',
      'vendor',
    ]);
    const invoiceNumber = extractString(jsonObj, [
      'DocNo',
      'docNo',
      'invoiceNumber',
      'invNo',
      'InvoiceNo',
    ]);
    const rawDate = extractString(jsonObj, [
      'DocDt',
      'docDt',
      'purchaseDate',
      'date',
      'InvoiceDate',
    ]);
    const purchaseDate = rawDate ? normalizeToCalendarDate(rawDate) ?? today : today;
    const totalAmountPaise = extractAmountPaise(jsonObj, [
      'TotInvVal',
      'totInvVal',
      'totalAmount',
      'total',
      'amount',
      'GrandTotal',
    ]);
    const productName = extractString(jsonObj, [
      'productName',
      'itemName',
      'PrdDesc',
      'description',
    ]);
    const irn = extractString(jsonObj, ['Irn', 'irn', 'IRN']);

    return {
      kind: 'gst_invoice',
      badgeLabel: 'GST E-Invoice QR',
      rawData,
      barcodeType: normalizedType,
      summaryTitle: merchantName || (gstin ? `GSTIN ${gstin}` : 'GST E-Invoice'),
      summarySubtitle: [
        totalAmountPaise ? formatINR(totalAmountPaise) : null,
        invoiceNumber ? `Inv #${invoiceNumber}` : null,
        gstin ?? null,
      ]
        .filter(Boolean)
        .join(' • ') || 'Verified GST invoice metadata',
      merchantName: merchantName || 'GST Merchant',
      invoiceNumber,
      gstin: gstin?.toUpperCase(),
      purchaseDate,
      totalAmountPaise,
      productName,
      notes: irn ? `IRN: ${irn}` : undefined,
    };
  }

  // 3. Invoice / Receipt Web Link QR
  if (/^https?:\/\//i.test(rawData)) {
    try {
      const parsedUrl = new URL(rawData);
      const qIndex = rawData.indexOf('?');
      const params = qIndex >= 0 ? parseQueryString(rawData.slice(qIndex + 1)) : {};
      const merchantName =
        params.merchant || params.store || hostToMerchantName(parsedUrl.hostname);
      const amountRaw = params.amount || params.total || params.am;
      const amountPaise = amountRaw ? rupeesToPaise(amountRaw) : null;
      const invoiceNumber =
        params.inv || params.invoice || params.orderid || params.order_id;
      const dateRaw = params.date;
      const purchaseDate = dateRaw
        ? normalizeToCalendarDate(dateRaw) ?? today
        : today;

      return {
        kind: 'invoice_url',
        badgeLabel: 'Invoice Link QR',
        rawData,
        barcodeType: normalizedType,
        summaryTitle: merchantName,
        summarySubtitle: [
          amountPaise ? formatINR(amountPaise) : null,
          invoiceNumber ? `#${invoiceNumber}` : parsedUrl.hostname,
        ]
          .filter(Boolean)
          .join(' • '),
        merchantName,
        invoiceNumber,
        purchaseDate,
        totalAmountPaise: amountPaise,
        notes: `Scanned QR Link: ${rawData}`,
      };
    } catch {
      // Fall through to text parser
    }
  }

  // 4. 1D Product / Serial Barcode (EAN-13, UPC, Code128, Code39...)
  if (ONE_D_BARCODE_TYPES.has(normalizedType)) {
    const labelType = normalizedType.toUpperCase();
    return {
      kind: 'product_barcode',
      badgeLabel: `${labelType} Barcode`,
      rawData,
      barcodeType: normalizedType,
      summaryTitle: `Code ${rawData}`,
      summarySubtitle: `Captured as product serial / barcode (${labelType})`,
      purchaseDate: today,
      serialNumber: rawData,
      notes: `Scanned ${labelType} barcode: ${rawData}`,
    };
  }

  // 5. Generic Multi-line Receipt / Invoice Text QR
  const ocr = parseInvoiceOcrText(rawData, 'manual_fallback');
  const merchantName = ocr.merchantName.value ?? 'Scanned Receipt';
  const amountPaise = ocr.totalAmountPaise.value;
  const invoiceNumber = ocr.invoiceNumber.value ?? undefined;

  return {
    kind: 'text',
    badgeLabel: 'Receipt QR',
    rawData,
    barcodeType: normalizedType,
    summaryTitle: merchantName,
    summarySubtitle:
      [
        amountPaise ? formatINR(amountPaise) : null,
        invoiceNumber ? `Inv #${invoiceNumber}` : null,
      ]
        .filter(Boolean)
        .join(' • ') || rawData.slice(0, 64),
    merchantName: ocr.merchantName.value ?? '',
    invoiceNumber,
    gstin: ocr.gstin.value ?? undefined,
    purchaseDate: ocr.purchaseDate.value ?? today,
    totalAmountPaise: amountPaise,
    productName: ocr.productName.value ?? undefined,
    serialNumber: ocr.serialNumber.value ?? undefined,
    notes: rawData,
  };
}

export function buildDraftFromQr(parsed: ParsedQrPayload): BillDraft {
  const base = createEmptyBillDraft();
  const amountRupees = parsed.totalAmountPaise
    ? paiseToRupeesString(parsed.totalAmountPaise)
    : '';

  const hasProductDetails = Boolean(
    parsed.productName || parsed.serialNumber || amountRupees || parsed.merchantName
  );

  const products = hasProductDetails
    ? [
        {
          ...createEmptyProductDraft(),
          name: parsed.productName || parsed.merchantName || 'Purchased Item',
          serialNumber: parsed.serialNumber ?? '',
          unitPriceRupees: amountRupees,
        },
      ]
    : [];

  return {
    ...base,
    merchantName: parsed.merchantName ?? '',
    merchantContact: parsed.merchantContact ?? '',
    invoiceNumber: parsed.invoiceNumber ?? '',
    gstin: parsed.gstin ?? '',
    purchaseDate: parsed.purchaseDate ?? base.purchaseDate,
    totalAmountRupees: amountRupees,
    paymentMethod: parsed.paymentMethod ?? base.paymentMethod,
    notes: parsed.notes ?? '',
    products,
  };
}
