import { buildDraftFromQr, parseScannedCode } from '@/services/ocr/qrParser';

describe('GPay-style QR & Barcode Parser', () => {
  it('parses Indian UPI merchant QR codes into merchant, amount, and UPI metadata', () => {
    const parsed = parseScannedCode(
      'upi://pay?pa=croma@icici&pn=Croma%20Digital&am=42500.00&cu=INR&tn=Sony%20TV&tr=INV202612',
      'qr'
    );

    expect(parsed.kind).toBe('upi');
    expect(parsed.badgeLabel).toBe('UPI Merchant QR');
    expect(parsed.merchantName).toBe('Croma Digital');
    expect(parsed.totalAmountPaise).toBe(4250000);
    expect(parsed.invoiceNumber).toBe('INV202612');
    expect(parsed.paymentMethod).toBe('upi');
    expect(parsed.productName).toBe('Sony TV');

    const draft = buildDraftFromQr(parsed);
    expect(draft.merchantName).toBe('Croma Digital');
    expect(draft.totalAmountRupees).toBe('42500');
    expect(draft.products[0]?.name).toBe('Sony TV');
  });

  it('parses Indian GST E-Invoice JSON QR payloads', () => {
    const payload = JSON.stringify({
      SellerGstin: '29ABCDE1234F1Z5',
      SellerName: 'Reliance Retail Ltd',
      DocNo: 'RR-2026-991',
      DocDt: '14/12/2026',
      TotInvVal: 18999,
      Irn: 'abc123irn',
    });

    const parsed = parseScannedCode(payload, 'qr');
    expect(parsed.kind).toBe('gst_invoice');
    expect(parsed.gstin).toBe('29ABCDE1234F1Z5');
    expect(parsed.merchantName).toBe('Reliance Retail Ltd');
    expect(parsed.invoiceNumber).toBe('RR-2026-991');
    expect(parsed.purchaseDate).toBe('2026-12-14');
    expect(parsed.totalAmountPaise).toBe(1899900);
  });

  it('parses 1D product barcodes into serial numbers', () => {
    const parsed = parseScannedCode('8901234567890', 'ean13');
    expect(parsed.kind).toBe('product_barcode');
    expect(parsed.badgeLabel).toBe('EAN13 Barcode');
    expect(parsed.serialNumber).toBe('8901234567890');

    const draft = buildDraftFromQr(parsed);
    expect(draft.products[0]?.serialNumber).toBe('8901234567890');
  });

  it('parses invoice URL QRs cleanly', () => {
    const parsed = parseScannedCode(
      'https://orders.amazon.in/receipt?orderId=404-12345&amount=2499&date=2026-12-10',
      'qr'
    );
    expect(parsed.kind).toBe('invoice_url');
    expect(parsed.invoiceNumber).toBe('404-12345');
    expect(parsed.totalAmountPaise).toBe(249900);
    expect(parsed.purchaseDate).toBe('2026-12-10');
  });

  it('extracts brand, serial, and MTM model from manufacturer warranty QRs like Lenovo Support', () => {
    const parsed = parseScannedCode(
      'https://support.lenovo.com/qrcode?sn=YX0FZW37&mtm=83HR000YIN',
      'qr'
    );
    expect(parsed.kind).toBe('warranty_qr');
    expect(parsed.brand).toBe('Lenovo');
    expect(parsed.merchantName).toBeUndefined();
    expect(parsed.serialNumber).toBe('YX0FZW37');
    expect(parsed.modelNumber).toBe('83HR000YIN');

    const draft = buildDraftFromQr(parsed);
    expect(draft.products[0]?.brand).toBe('Lenovo');
    expect(draft.products[0]?.serialNumber).toBe('YX0FZW37');
    expect(draft.products[0]?.modelNumber).toBe('83HR000YIN');
  });
});
