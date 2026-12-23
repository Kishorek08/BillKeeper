import { extractTextFromPdfBytes } from '@/services/pdf/pdfTextExtractor';
import {
  buildPurchaseHistoryHtml,
  buildWarrantySummaryHtml,
  wrapHtmlDocument,
} from '@/services/pdf/exportService';
import {
  isSafeBackupAttachmentName,
  validateBackupManifestAndData,
} from '@/services/storage/backupService';
import { DEFAULT_CATEGORIES } from '@/constants/categories';

describe('backup validation and PDF text extraction', () => {
  it('rejects path-traversal attachment names and invalid manifests', () => {
    expect(isSafeBackupAttachmentName('bill_123.jpg')).toBe(true);
    expect(isSafeBackupAttachmentName('../evil.jpg')).toBe(false);
    expect(isSafeBackupAttachmentName('sub/dir.jpg')).toBe(false);
    expect(isSafeBackupAttachmentName('..\\evil.jpg')).toBe(false);

    expect(() =>
      validateBackupManifestAndData(
        {
          app: 'BillKeeper',
          formatVersion: 1,
          schemaVersion: 1,
          attachmentFiles: [
            {
              attachmentId: 'a1',
              archivePath: 'attachments/../../etc/passwd',
              fileName: '../../passwd',
              mimeType: 'image/jpeg',
              sizeBytes: 100,
            },
          ],
        },
        { bills: [], products: [], claims: [] }
      )
    ).toThrow();
  });

  it('validates a legitimate backup manifest', () => {
    const valid = validateBackupManifestAndData(
      {
        app: 'BillKeeper',
        formatVersion: 1,
        schemaVersion: 1,
        exportedAt: '2026-12-14T10:00:00Z',
        ownerUid: 'u1',
        counts: { bills: 0, products: 0, claims: 0, timelineEvents: 0, categories: 0, attachments: 0 },
        attachmentFiles: [],
      },
      { bills: [], products: [], claims: [], timelineEvents: [], customCategories: [] }
    );
    expect(valid.manifest.app).toBe('BillKeeper');
    expect(valid.data.bills).toEqual([]);
  });

  it('extracts text from uncompressed PDF streams and flags scanned PDFs cleanly', () => {
    const samplePdf = `%PDF-1.4
1 0 obj
<< /Length 70 >>
stream
BT
(CROMA TAX INVOICE Grand Total Rs. 12500) Tj
ET
endstream
endobj`;
    const bytes = Uint8Array.from(samplePdf, (c) => c.charCodeAt(0));
    const res = extractTextFromPdfBytes(bytes);
    expect(res.isScannedOrUnsupported).toBe(false);
    expect(res.text).toContain('CROMA TAX INVOICE');

    const invalidBytes = Uint8Array.from('NOT_A_PDF', (c) => c.charCodeAt(0));
    const invalidRes = extractTextFromPdfBytes(invalidBytes);
    expect(invalidRes.isScannedOrUnsupported).toBe(true);
  });

  it('builds A4 branded PDF HTML with official logo, INR formatting, and 9 ledger columns', () => {
    const bills = [
      {
        id: 'b1',
        ownerUid: 'u1',
        merchantName: 'Croma Electronics',
        invoiceNumber: 'CR-991',
        purchaseDate: '2026-10-10',
        totalAmountPaise: 5499900,
        paymentMethod: 'upi' as const,
        primaryCategoryId: 'electronics',
        attachments: [],
        productIds: [],
        notes: '',
        isFavourite: false,
        isArchived: false,
        isDeleted: false,
        createdAt: '2026-10-10T10:00:00Z',
        updatedAt: '2026-10-10T10:00:00Z',
        schemaVersion: 1,
      },
    ];
    const body = buildPurchaseHistoryHtml({ bills, products: [], categories: DEFAULT_CATEGORIES });
    const fullDoc = wrapHtmlDocument('Purchase History Report', body, {
      userName: 'Kishore',
      periodLabel: 'This Year',
      reportRef: 'BK-RPT-TEST',
    });

    expect(fullDoc).toContain('data:image/png;base64,');
    expect(fullDoc).toContain('BK-RPT-TEST');
    expect(fullDoc).toContain('S.No.');
    expect(fullDoc).toContain('Warranty Expiry');
    expect(fullDoc).toContain('₹54,999');

    const warrantyHtml = buildWarrantySummaryHtml({ bills, products: [], categories: DEFAULT_CATEGORIES });
    expect(warrantyHtml).toContain('Warranty Coverage Summary');
  });
});
