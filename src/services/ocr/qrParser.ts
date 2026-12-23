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
  | 'warranty_qr'
  | 'invoice_url'
  | 'product_barcode'
  | 'text'
  | 'unsupported';

export interface ParsedQrPayload {
  kind: ScannedCodeKind;
  badgeLabel: string;
  rawData: string;
  barcodeType: string;
  summaryTitle: string;
  summarySubtitle: string;
  isPaymentOnly?: boolean;
  merchantName?: string;
  merchantContact?: string;
  invoiceNumber?: string;
  gstin?: string;
  purchaseDate?: string;
  totalAmountPaise?: number | null;
  paymentMethod?: PaymentMethod;
  productName?: string;
  brand?: string;
  modelNumber?: string;
  serialNumber?: string;
  warrantyMonths?: number;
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

const GENERIC_SUBDOMAINS = new Set([
  'www',
  'm',
  'support',
  'warranty',
  'care',
  'service',
  'services',
  'register',
  'portal',
  'track',
  'invoice',
  'invoices',
  'orders',
  'order',
  'shop',
  'store',
  'pay',
  'help',
  'my',
  'app',
  'qr',
  'qrcode',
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

function hostToBrandOrMerchant(host: string): { label: string; isSupportSubdomain: boolean } {
  const parts = host.toLowerCase().split('.').filter(Boolean);
  let isSupportSubdomain = false;
  while (parts.length > 2 && GENERIC_SUBDOMAINS.has(parts[0]!)) {
    if (['support', 'warranty', 'care', 'service', 'register'].includes(parts[0]!)) {
      isSupportSubdomain = true;
    }
    parts.shift();
  }
  if (parts.length >= 2 && GENERIC_SUBDOMAINS.has(parts[0]!)) {
    if (['support', 'warranty', 'care', 'service', 'register'].includes(parts[0]!)) {
      isSupportSubdomain = true;
    }
    parts.shift();
  }
  const core = (parts[0] ?? 'merchant').replace(/[-_]+/g, ' ');
  return {
    label: core.charAt(0).toUpperCase() + core.slice(1),
    isSupportSubdomain,
  };
}

export function parseScannedCode(
  rawInput: string,
  barcodeType = 'qr'
): ParsedQrPayload {
  const rawData = rawInput.trim();
  const normalizedType = barcodeType.toLowerCase();
  const today = getTodayCalendarDate();

  if (!rawData || rawData.length < 2) {
    return {
      kind: 'unsupported',
      badgeLabel: 'Empty QR',
      rawData,
      barcodeType: normalizedType,
      summaryTitle: 'Unreadable QR / Barcode',
      summarySubtitle: 'No payload data could be extracted. Enter details manually.',
    };
  }

  // 1. UPI Payment QR — explicitly NOT a complete invoice
  if (/^upi:\/\/(pay|mandate)/i.test(rawData)) {
    const qIndex = rawData.indexOf('?');
    const params = qIndex >= 0 ? parseQueryString(rawData.slice(qIndex + 1)) : {};
    const merchantName = params.pn || params.pa?.split('@')[0] || 'UPI Merchant';
    const amountPaise = params.am ? rupeesToPaise(params.am) : null;
    const upiId = params.pa;
    const note = params.tn;
    const txRef = params.tr;

    const noteParts = [
      'Payment QR only — verify and add complete tax invoice & product details.',
      upiId ? `UPI ID: ${upiId}` : '',
      note ? `Note: ${note}` : '',
      txRef ? `Ref: ${txRef}` : '',
    ].filter(Boolean);

    return {
      kind: 'upi',
      badgeLabel: 'UPI Merchant QR',
      isPaymentOnly: true,
      rawData,
      barcodeType: normalizedType,
      summaryTitle: merchantName,
      summarySubtitle:
        [amountPaise ? formatINR(amountPaise) : null, upiId ?? 'Payment QR only']
          .filter(Boolean)
          .join(' • '),
      merchantName,
      merchantContact: upiId,
      invoiceNumber: txRef,
      purchaseDate: today,
      totalAmountPaise: amountPaise,
      paymentMethod: 'upi',
      productName: note || undefined,
      notes: noteParts.join('\n'),
    };
  }

  // 2. Indian GST E-Invoice / Synthetic Structured Invoice JSON or JWT QR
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
    const brand = extractString(jsonObj, ['brand', 'Brand', 'manufacturer']);
    const modelNumber = extractString(jsonObj, ['model', 'modelNumber', 'mtm']);
    const serialNumber = extractString(jsonObj, ['serial', 'serialNumber', 'sn']);
    const warrantyMonthsRaw = extractString(jsonObj, ['warrantyMonths', 'warranty']);
    const warrantyMonths = warrantyMonthsRaw ? Number.parseInt(warrantyMonthsRaw, 10) : undefined;
    const irn = extractString(jsonObj, ['Irn', 'irn', 'IRN']);

    return {
      kind: 'gst_invoice',
      badgeLabel: 'GST E-Invoice QR',
      rawData,
      barcodeType: normalizedType,
      summaryTitle: merchantName || (gstin ? `GSTIN ${gstin}` : 'GST E-Invoice'),
      summarySubtitle:
        [
          totalAmountPaise ? formatINR(totalAmountPaise) : null,
          invoiceNumber ? `Inv #${invoiceNumber}` : null,
          gstin ?? null,
        ]
          .filter(Boolean)
          .join(' • ') || 'Structured invoice metadata',
      merchantName: merchantName || 'GST Merchant',
      invoiceNumber,
      gstin: gstin?.toUpperCase(),
      purchaseDate,
      totalAmountPaise,
      productName,
      brand,
      modelNumber,
      serialNumber,
      warrantyMonths: warrantyMonths && Number.isFinite(warrantyMonths) ? warrantyMonths : undefined,
      notes: irn ? `IRN: ${irn}` : undefined,
    };
  }

  // 3. URL QR (Warranty / Brand Product Registration OR E-Commerce Invoice Link)
  if (/^https?:\/\//i.test(rawData)) {
    try {
      const parsedUrl = new URL(rawData);
      const qIndex = rawData.indexOf('?');
      const params = qIndex >= 0 ? parseQueryString(rawData.slice(qIndex + 1)) : {};
      const { label: brandFromHost, isSupportSubdomain } = hostToBrandOrMerchant(parsedUrl.hostname);

      const serialNumber = params.sn || params.serial || params.serialno || params.s;
      const modelNumber = params.mtm || params.model || params.sku || params.part || params.pn || params.pid;
      const brand = params.brand || params.mfg || (isSupportSubdomain ? brandFromHost : undefined);
      const productName =
        params.product ||
        params.item ||
        (brand && modelNumber ? `${brand} ${modelNumber}` : brand || undefined);
      const merchantName =
        params.merchant || params.store || (isSupportSubdomain ? '' : brandFromHost);
      const amountRaw = params.amount || params.total || params.am;
      const amountPaise = amountRaw ? rupeesToPaise(amountRaw) : null;
      const invoiceNumber =
        params.inv || params.invoice || params.orderid || params.order_id;
      const dateRaw = params.date;
      const purchaseDate = dateRaw ? normalizeToCalendarDate(dateRaw) ?? today : today;
      const warrantyRaw = params.warranty || params.wmonths;
      const warrantyMonths = warrantyRaw ? Number.parseInt(warrantyRaw, 10) : undefined;

      const isWarrantyQr = Boolean(
        isSupportSubdomain || serialNumber || modelNumber || /warranty|register|support/i.test(parsedUrl.pathname)
      );

      if (isWarrantyQr) {
        return {
          kind: 'warranty_qr',
          badgeLabel: 'Product & Warranty QR',
          rawData,
          barcodeType: normalizedType,
          summaryTitle: productName || `${brandFromHost} Product`,
          summarySubtitle:
            [
              serialNumber ? `S/N ${serialNumber}` : null,
              modelNumber ? `Model ${modelNumber}` : null,
              brand ?? brandFromHost,
            ]
              .filter(Boolean)
              .join(' • ') || parsedUrl.hostname,
          merchantName: merchantName || undefined,
          brand: brand ?? brandFromHost,
          productName,
          modelNumber,
          serialNumber,
          invoiceNumber,
          purchaseDate,
          totalAmountPaise: amountPaise,
          warrantyMonths: warrantyMonths && Number.isFinite(warrantyMonths) ? warrantyMonths : undefined,
          notes: `Product Registration URL: ${rawData}`,
        };
      }

      return {
        kind: 'invoice_url',
        badgeLabel: 'Invoice Link QR',
        rawData,
        barcodeType: normalizedType,
        summaryTitle: merchantName || brandFromHost,
        summarySubtitle:
          [
            amountPaise ? formatINR(amountPaise) : null,
            invoiceNumber ? `#${invoiceNumber}` : parsedUrl.hostname,
          ]
            .filter(Boolean)
            .join(' • '),
        merchantName: merchantName || brandFromHost,
        invoiceNumber,
        purchaseDate,
        totalAmountPaise: amountPaise,
        notes: `Scanned QR Link: ${rawData}`,
      };
    } catch {
      return {
        kind: 'unsupported',
        badgeLabel: 'Unsupported QR',
        rawData,
        barcodeType: normalizedType,
        summaryTitle: 'Invalid URL QR Payload',
        summarySubtitle: 'This QR URL could not be parsed safely. Enter details manually.',
      };
    }
  }

  // 4. 1D Product / Serial Barcode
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
  const hasUsefulFields = Boolean(
    ocr.merchantName.value || ocr.totalAmountPaise.value || ocr.invoiceNumber.value || ocr.serialNumber.value
  );

  if (!hasUsefulFields && rawData.length < 6) {
    return {
      kind: 'unsupported',
      badgeLabel: 'Unsupported QR',
      rawData,
      barcodeType: normalizedType,
      summaryTitle: 'No Invoice Data Detected',
      summarySubtitle: `Scanned plain text ("${rawData}") does not contain structured purchase fields.`,
    };
  }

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
      [amountPaise ? formatINR(amountPaise) : null, invoiceNumber ? `Inv #${invoiceNumber}` : null]
        .filter(Boolean)
        .join(' • ') || rawData.slice(0, 64),
    merchantName: ocr.merchantName.value ?? '',
    invoiceNumber,
    gstin: ocr.gstin.value ?? undefined,
    purchaseDate: ocr.purchaseDate.value ?? today,
    totalAmountPaise: amountPaise,
    productName: ocr.productName.value ?? undefined,
    brand: ocr.brand.value ?? undefined,
    modelNumber: ocr.modelNumber.value ?? undefined,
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
    parsed.productName || parsed.serialNumber || parsed.modelNumber || amountRupees || parsed.merchantName
  );

  const products = hasProductDetails
    ? [
        {
          ...createEmptyProductDraft(),
          name: parsed.productName || (parsed.brand ? `${parsed.brand} Product` : parsed.merchantName || ''),
          brand: parsed.brand ?? '',
          modelNumber: parsed.modelNumber ?? '',
          serialNumber: parsed.serialNumber ?? '',
          unitPriceRupees: amountRupees,
          warrantyDurationValue: parsed.warrantyMonths ? String(parsed.warrantyMonths) : '12',
          warrantyDurationUnit: parsed.warrantyMonths ? ('months' as const) : ('months' as const),
          warrantyProvider: parsed.brand ?? '',
        },
      ]
    : [createEmptyProductDraft()];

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
