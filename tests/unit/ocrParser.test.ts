import {
  extractGstin,
  extractInvoiceNumber,
  extractPurchaseDate,
  extractTotalAndTax,
  parseInvoiceOcrText,
  parseMultiPageInvoiceText,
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

  it('extracts multi-page Flipkart Tax Invoice accurately over fee and courier Bill of Supply pages', () => {
    const page1Fee = `
Tax Invoice
Sold By: S V ELECTRONICS PRIVATE LIMITED ,
GSTIN - 29AAECS1679J2ZT
Invoice Number # LBAAAAX270372616
Order ID: OD337948038091639100
Order Date: 28-06-2026
Invoice Date: 28-06-2026
SAC: 998599 Protect Promise Fee
IGST: 18.0 %
Total 1 19.00 0.00 16.10 2.9 19.00
Grand Total ₹ 19.00
`;
    const page2Main = `
Tax Invoice
Sold By: S V ELECTRONICS PRIVATE LIMITED ,
GSTIN - 29AAECS1679J2ZT
Invoice Number # LIAAAJ6270004138
Order Date: 28-06-2026
Invoice Date: 28-06-2026
True Wireless
FSN:
ACCGT3NU5ACCBMRQ
HSN/SAC: 85183011
boAt Nirvana Ion 32dB
Active Noise Cancellation,
120HRS, Bionic Mode,
HIFI5 Bluetooth
Warranty: 1 Year Warranty
IGST: 18.0 %
Total 1 1749.00 -100.00 1397.46 251.55 1649.00
Grand Total ₹ 1649.00
`;
    const page3Courier = `
Bill of Supply
Billed From
Flipkart India Private Limited
GSTIN : 29AABCF8078M1ZX
Bill of Supply Number : NBAA127004580460
Bill of Supply Date : 29-06-2026
GT Charges 996511
Total 1.0 ₹250.00 ₹250.00 ₹0.00 ₹0.00 ₹250.00
`;
    const page4Sig = `
2 of 2
Person Liable to pay tax: GTA i.e. Flipkart India Private Limited
`;

    const parsed = parseMultiPageInvoiceText([page1Fee, page2Main, page3Courier, page4Sig], 'pdf_ocr');
    expect(parsed.merchantName.value).toBe('S V ELECTRONICS PRIVATE LIMITED');
    expect(parsed.gstin.value).toBe('29AAECS1679J2ZT');
    expect(parsed.invoiceNumber.value).toBe('LIAAAJ6270004138');
    expect(parsed.purchaseDate.value).toBe('2026-06-28');
    expect(parsed.productName.value).toContain('boAt Nirvana Ion 32dB');
    expect(parsed.brand.value).toBe('boAt');
    expect(parsed.totalAmountPaise.value).toBe(164900);
    expect(parsed.taxAmountPaise.value).toBe(25155);
    expect(parsed.discountPaise?.value).toBe(10000);
    expect(parsed.warrantyMonths?.value).toBe(12);
  });
});
