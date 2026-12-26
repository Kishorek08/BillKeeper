import fs from 'node:fs';
import path from 'node:path';
import { computeWarrantyExpiry } from '@/features/warranties/warrantyEngine';
import { parseInvoiceOcrText } from '@/services/ocr/ocrParser';
import { parseScannedCode } from '@/services/ocr/qrParser';
import {
  extractEmbeddedPdfJpegs,
  extractTextFromPdfBytes,
} from '@/services/pdf/pdfTextExtractor';
import { hasMeaningfulDraftContent, createEmptyBillDraft } from '@/services/storage/draftService';

const ASSETS_ROOT = path.resolve(__dirname, '../../test-assets');

interface ExpectedResultJson {
  file: string;
  merchant?: string;
  product?: string;
  invoiceNumber?: string;
  purchaseDate?: string;
  totalAmount?: number;
  gstin?: string;
  warrantyMonths?: number;
  expectedWarrantyExpiry?: string;
  kind?: string;
  brand?: string;
  modelNumber?: string;
  serialNumber?: string;
  isPaymentOnly?: boolean;
  rawPayload?: string;
}

describe('test-assets pack verification and extraction accuracy', () => {
  it('validates all expected PDF invoices via extractTextFromPdfBytes and embedded JPEG extraction', () => {
    const pdfCases = [
      'invoice-01-standard',
      'invoice-02-gst',
      'invoice-03-multipage',
      'invoice-04-multiproduct',
      'invoice-06-discounts',
      'invoice-07-separate-tax',
      'invoice-08-warranty-clause',
    ];

    let totalFields = 0;
    let exactMatches = 0;

    for (const id of pdfCases) {
      const expected = JSON.parse(
        fs.readFileSync(path.join(ASSETS_ROOT, 'expected-results', `${id}.json`), 'utf8')
      ) as ExpectedResultJson;
      const pdfBytes = new Uint8Array(
        fs.readFileSync(path.join(ASSETS_ROOT, expected.file))
      );

      const extracted = extractTextFromPdfBytes(pdfBytes);
      expect(extracted.isScannedOrUnsupported).toBe(false);
      const parsed = parseInvoiceOcrText(extracted.text, 'pdf_text');

      if (expected.merchant) {
        totalFields += 1;
        if (parsed.merchantName.value?.includes(expected.merchant)) exactMatches += 1;
        expect(parsed.merchantName.value).toContain(expected.merchant);
      }
      if (expected.invoiceNumber) {
        totalFields += 1;
        if (parsed.invoiceNumber.value === expected.invoiceNumber) exactMatches += 1;
        expect(parsed.invoiceNumber.value).toBe(expected.invoiceNumber);
      }
      if (expected.purchaseDate) {
        totalFields += 1;
        if (parsed.purchaseDate.value === expected.purchaseDate) exactMatches += 1;
        expect(parsed.purchaseDate.value).toBe(expected.purchaseDate);
      }
      if (expected.totalAmount !== undefined) {
        totalFields += 1;
        if (parsed.totalAmountPaise.value === expected.totalAmount * 100) exactMatches += 1;
        expect(parsed.totalAmountPaise.value).toBe(expected.totalAmount * 100);
      }
      if (expected.gstin) {
        totalFields += 1;
        if (parsed.gstin.value === expected.gstin) exactMatches += 1;
        expect(parsed.gstin.value).toBe(expected.gstin);
      }
      if (expected.warrantyMonths) {
        totalFields += 1;
        if (parsed.warrantyMonths?.value === expected.warrantyMonths) exactMatches += 1;
        expect(parsed.warrantyMonths?.value).toBe(expected.warrantyMonths);
      }
      if (expected.expectedWarrantyExpiry && expected.warrantyMonths && parsed.purchaseDate.value) {
        const expiry = computeWarrantyExpiry(parsed.purchaseDate.value, {
          type: 'manufacturer',
          durationValue: expected.warrantyMonths,
          durationUnit: 'months',
          computedExpiryDate: null,
        });
        expect(expiry).toBe(expected.expectedWarrantyExpiry);
      }
    }

    // Scanned image PDF fixture contains an extractable JPEG page for image OCR
    const scannedBytes = new Uint8Array(
      fs.readFileSync(path.join(ASSETS_ROOT, 'invoices/invoice-05-scanned.pdf'))
    );
    const textOutcome = extractTextFromPdfBytes(scannedBytes);
    expect(textOutcome.isScannedOrUnsupported).toBe(true);
    const embeddedJpegs = extractEmbeddedPdfJpegs(scannedBytes, 4);
    expect(embeddedJpegs.length).toBe(1);
    expect(embeddedJpegs[0]![0]).toBe(0xff);
    expect(embeddedJpegs[0]![1]).toBe(0xd8);

    // Corrupted PDF edge case fails gracefully
    const badPdf = new Uint8Array(
      fs.readFileSync(path.join(ASSETS_ROOT, 'edge-cases/edge-11-corrupted.pdf'))
    );
    const badOutcome = extractTextFromPdfBytes(badPdf);
    expect(badOutcome.isScannedOrUnsupported).toBe(true);
    expect(badOutcome.reason).toContain('valid PDF');

    expect(exactMatches).toBe(totalFields);
  });

  it('validates all QR test payloads against expected-results JSONs', () => {
    const qrCases = [
      'qr-01-gst-structured',
      'qr-02-product-warranty-url',
      'qr-03-invoice-url',
      'qr-04-upi-payment',
      'qr-05-plain-receipt-text',
    ];

    for (const id of qrCases) {
      const expected = JSON.parse(
        fs.readFileSync(path.join(ASSETS_ROOT, 'expected-results', `${id}.json`), 'utf8')
      ) as ExpectedResultJson;
      expect(expected.rawPayload).toBeTruthy();

      const parsed = parseScannedCode(expected.rawPayload!, 'qr');
      if (expected.kind) expect(parsed.kind).toBe(expected.kind);
      if (expected.merchant) expect(parsed.merchantName).toBe(expected.merchant);
      if (expected.brand) expect(parsed.brand).toBe(expected.brand);
      if (expected.modelNumber) expect(parsed.modelNumber).toBe(expected.modelNumber);
      if (expected.serialNumber) expect(parsed.serialNumber).toBe(expected.serialNumber);
      if (expected.invoiceNumber) expect(parsed.invoiceNumber).toBe(expected.invoiceNumber);
      if (expected.purchaseDate) expect(parsed.purchaseDate).toBe(expected.purchaseDate);
      if (expected.totalAmount !== undefined) {
        expect(parsed.totalAmountPaise).toBe(expected.totalAmount * 100);
      }
      if (expected.isPaymentOnly) {
        expect(parsed.isPaymentOnly).toBe(true);
      }
    }
  });

  it('prevents empty drafts from triggering false unsaved-draft banners', () => {
    const empty = createEmptyBillDraft();
    expect(hasMeaningfulDraftContent(empty)).toBe(false);
    expect(
      hasMeaningfulDraftContent({
        ...empty,
        merchantName: 'Croma',
      })
    ).toBe(true);
  });

  it('decodes Identity-H / ToUnicode CMap hex glyph streams cleanly', () => {
    const cmapPdf = `%PDF-1.4
1 0 obj
<< /Length 140 >>
stream
beginbfchar
<0001> <0053>
<0002> <006F>
<0003> <006E>
<0004> <0079>
endbfchar
beginbfrange
<0010> <0019> <0030>
endbfrange
endstream
endobj
2 0 obj
<< /Length 92 >>
stream
BT
(<0001000200030004> Total Rs. 24,990) Tj
<0001000200030004> Tj
<0011001200130014> Tj
ET
endstream
endobj
%%EOF`;
    const parsed = extractTextFromPdfBytes(Buffer.from(cmapPdf, 'latin1'));
    expect(parsed.isScannedOrUnsupported).toBe(false);
    expect(parsed.text).toContain('Sony');
    expect(parsed.text).toContain('1234');
  });
});
