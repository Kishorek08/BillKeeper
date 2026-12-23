# BillKeeper Synthetic Testing Asset Pack

All documents in this folder contain **100% synthetic sample data** created solely for testing BillKeeper capture, OCR, PDF extraction, QR parsing, warranty calculation, and error handling.

## Folder Structure
- `receipts/` — 10 synthetic Indian retail, electronics, smartphone, laptop, appliance, grocery, clothing, furniture, accessories, multi-product, and thermal receipt PNGs.
- `invoices/` — 8 synthetic PDF invoices covering uncompressed text PDFs, compressed FlateDecode GST PDFs, multi-page PDFs, multi-product PDFs, scanned JPEG-embedded PDFs, discounted invoices, separate CGST/SGST tax invoices, and warranty-clause PDFs.
- `warranty-cards/` — 5 synthetic manufacturer and extended warranty certificates (Smartphone, Laptop, TV, Refrigerator, AppleCare+ sample).
- `qr-codes/` — 6 genuine scannable PNG QR codes (synthetic GST JSON, Lenovo support/warranty URL, e-commerce invoice link, UPI payment QR, plain receipt text, unsupported payload).
- `edge-cases/` — 11 adversarial fixtures (90° rotated, low-light, blurry, low-res, 24-item long receipt, missing fields, multiple dates, multiple amounts, malformed noise, unsupported short QR, corrupted `.pdf`).
- `expected-results/` — JSON ground truth targets for automated accuracy tests (`tests/unit/testAssetsAccuracy.test.ts`).
