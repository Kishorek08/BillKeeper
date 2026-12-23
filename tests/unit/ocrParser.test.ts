import {
  extractGstin,
  extractInvoiceNumber,
  extractPurchaseDate,
  extractTotalAndTax,
  parseInvoiceOcrText,
} from '@/services/ocr/ocrParser';

const SAMPLE_INDIAN_GST_INVOICE = `
CROMA RETAIL - INFINITI MALL
TAX INVOICE
GSTIN: 27AABCI1234F1Z5
Invoice No: INV-2026-88412
Invoice Date: 14/12/2026
Samsung Galaxy S26 5G 1 x ₹74,999.00
Sub Total: Rs. 63,558.47
CGST 9%: Rs. 5,720.26
SGST 9%: Rs. 5,720.27
Grand Total: ₹1,25,000.00
Model No: SM-S941B
Serial No: RZ8X901234A
`;

describe('ocrParser for Indian invoices', () => {
  it('extracts valid 15-character GSTIN', () => {
    const res = extractGstin(SAMPLE_INDIAN_GST_INVOICE);
    expect(res.value).toBe('27AABCI1234F1Z5');
    expect(res.confidence).toBe('high');
  });

  it('extracts invoice numbers across common patterns', () => {
    expect(extractInvoiceNumber('Invoice No: INV-2026-88412').value).toBe('INV-2026-88412');
    expect(extractInvoiceNumber('Order ID: OD408912345').value).toBe('OD408912345');
    expect(extractInvoiceNumber('Bill # BK/9012').value).toBe('BK/9012');
  });

  it('parses DD/MM/YYYY, DD-MM-YYYY, ISO, and text dates', () => {
    expect(extractPurchaseDate('Invoice Date: 14/12/2026').value).toBe('2026-12-14');
    expect(extractPurchaseDate('Date: 05-02-2026').value).toBe('2026-02-05');
    expect(extractPurchaseDate('Dated: 2026-11-30').value).toBe('2026-11-30');
    expect(extractPurchaseDate('Order Date: 14 Dec 2026').value).toBe('2026-12-14');
  });

  it('parses Indian grouped currency amounts and sums CGST+SGST', () => {
    const { totalAmountPaise, taxAmountPaise } = extractTotalAndTax(SAMPLE_INDIAN_GST_INVOICE);
    expect(totalAmountPaise.value).toBe(12500000);
    expect(totalAmountPaise.confidence).toBe('high');
    expect(taxAmountPaise.value).toBe(1144053);
  });

  it('extracts full structured invoice fields including brand, model, serial, and line items', () => {
    const parsed = parseInvoiceOcrText(SAMPLE_INDIAN_GST_INVOICE, 'image_mlkit');
    expect(parsed.merchantName.value).toContain('CROMA RETAIL');
    expect(parsed.brand.value).toBe('Samsung');
    expect(parsed.modelNumber.value).toBe('SM-S941B');
    expect(parsed.serialNumber.value).toBe('RZ8X901234A');
    expect(parsed.lineItems.length).toBeGreaterThanOrEqual(1);
    expect(parsed.lineItems[0]!.pricePaise).toBe(7499900);
  });

  it('handles empty OCR text gracefully without throwing', () => {
    const parsed = parseInvoiceOcrText('   ', 'image_mlkit');
    expect(parsed.merchantName.confidence).toBe('missing');
    expect(parsed.totalAmountPaise.confidence).toBe('missing');
    expect(parsed.warnings.length).toBeGreaterThan(0);
  });

  it('distinguishes invoice date vs printed date, phone vs invoice no., and tax % vs warranty months', () => {
    const tricky = `
Sample Store India
Phone: 9820112233
Printed On: 22/12/2026
Invoice Date: 09/11/2026
Sub Total: Rs. 10,000.00
CGST 9%: Rs. 900.00
SGST 9%: Rs. 900.00
Grand Total: Rs. 11,800.00
`;
    const parsed = parseInvoiceOcrText(tricky, 'image_mlkit');
    expect(parsed.purchaseDate.value).toBe('2026-11-09');
    expect(parsed.invoiceNumber.value).toBeNull();
    expect(parsed.totalAmountPaise.value).toBe(1180000);
    expect(parsed.warrantyMonths?.value).toBeNull();
  });
});
