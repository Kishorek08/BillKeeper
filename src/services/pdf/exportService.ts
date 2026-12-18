import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import {
  CLAIM_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
} from '@/constants/config';
import { evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { readAttachmentAsBase64, resolveLocalAttachments } from '@/services/storage/attachmentService';
import {
  Bill,
  Category,
  Claim,
  ClaimTimelineEvent,
  Product,
} from '@/types/models';
import { formatDateIN, formatINR, getTodayCalendarDate } from '@/utils/formatters';

function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function wrapHtmlDocument(title: string, bodyHtml: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page { margin: 18mm 14mm; }
    body {
      font-family: 'Noto Sans', 'Roboto', Arial, sans-serif;
      color: #1D1B18;
      font-size: 12px;
      line-height: 1.5;
      margin: 0;
      padding: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #D97757;
      padding-bottom: 12px;
      margin-bottom: 18px;
    }
    .brand { font-size: 20px; font-weight: 700; color: #D97757; }
    .tagline { font-size: 10px; color: #857F74; }
    .meta { text-align: right; font-size: 10px; color: #59554D; }
    h1 { font-size: 17px; margin: 0 0 10px; color: #1D1B18; }
    h2 { font-size: 14px; margin: 18px 0 8px; color: #1D1B18; border-left: 3px solid #D97757; padding-left: 8px; }
    .card {
      border: 1px solid #E7E3D9;
      border-radius: 10px;
      padding: 12px;
      margin-bottom: 12px;
      background: #FAF9F5;
      page-break-inside: avoid;
    }
    .grid { display: table; width: 100%; border-collapse: collapse; }
    .row { display: table-row; }
    .cell { display: table-cell; padding: 4px 8px 4px 0; vertical-align: top; }
    .label { color: #857F74; font-size: 10px; text-transform: uppercase; }
    .value { font-weight: 600; color: #1D1B18; }
    table.data { width: 100%; border-collapse: collapse; margin-top: 8px; }
    table.data th {
      background: #FBECE6;
      color: #8A3E24;
      text-align: left;
      padding: 7px 8px;
      font-size: 11px;
      border-bottom: 1px solid #EED0C4;
    }
    table.data td {
      padding: 7px 8px;
      border-bottom: 1px solid #E2E8F0;
      vertical-align: top;
    }
    .badge {
      display: inline-block;
      padding: 2px 7px;
      border-radius: 10px;
      font-size: 10px;
      font-weight: 600;
      background: #EEF2FF;
      color: #4338CA;
    }
    .attachment-img {
      max-width: 100%;
      max-height: 460px;
      object-fit: contain;
      border: 1px solid #CBD5E1;
      border-radius: 6px;
      margin-top: 8px;
    }
    .notice {
      padding: 8px 10px;
      background: #FFFBEB;
      border: 1px solid #FDE68A;
      border-radius: 6px;
      color: #92400E;
      font-size: 11px;
    }
    .page-break { page-break-before: always; }
    .footer {
      margin-top: 20px;
      padding-top: 8px;
      border-top: 1px solid #E2E8F0;
      font-size: 10px;
      color: #64748B;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">BillKeeper</div>
      <div class="tagline">Every purchase protected. Every warranty remembered.</div>
    </div>
    <div class="meta">
      <div>Generated: ${escapeHtml(formatDateIN(getTodayCalendarDate()))}</div>
      <div>Report: ${escapeHtml(title)}</div>
    </div>
  </div>
  ${bodyHtml}
  <div class="footer">Generated offline on-device by BillKeeper • Currency formatted in INR (₹)</div>
</body>
</html>`;
}

async function buildAttachmentsHtml(uid: string, bill: Bill): Promise<string> {
  if (bill.attachments.length === 0) {
    return `<div class="notice">No receipt image or PDF was attached to this bill.</div>`;
  }
  const resolved = resolveLocalAttachments(uid, bill.attachments);
  const parts: string[] = [];

  for (const att of resolved) {
    if (!att.existsLocally) {
      parts.push(
        `<div class="notice">Original attachment (${escapeHtml(att.fileName)}) is not stored on this device. Bill images stay local and do not transfer automatically between devices.</div>`
      );
      continue;
    }
    if (att.kind === 'image') {
      const b64 = await readAttachmentAsBase64(uid, att.fileName);
      if (b64) {
        parts.push(
          `<div class="page-break"><h2>Original Bill Image (${escapeHtml(att.fileName)})</h2><img class="attachment-img" src="data:${escapeHtml(att.mimeType)};base64,${b64}" /></div>`
        );
      }
    } else {
      parts.push(
        `<div class="notice">Original PDF invoice retained locally on device: ${escapeHtml(att.fileName)}</div>`
      );
    }
  }
  return parts.join('');
}

export async function generateAndSharePdfReport(params: {
  fileNamePrefix: string;
  title: string;
  htmlBody: string;
}): Promise<string> {
  const html = wrapHtmlDocument(params.title, params.htmlBody);
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, `${params.fileNamePrefix}_${Date.now()}.pdf`);
  const source = new File(uri);
  if (source.exists) {
    source.copy(target);
  }
  const shareUri = target.exists ? target.uri : uri;
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(shareUri, {
      mimeType: 'application/pdf',
      dialogTitle: params.title,
    });
  }
  return shareUri;
}

export async function exportCompleteBillPdf(params: {
  uid: string;
  bill: Bill;
  products: Product[];
  claims: Claim[];
  categories: Category[];
  includeClaims?: boolean;
}): Promise<string> {
  const { uid, bill, products, claims, categories, includeClaims = true } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const productRows = products
    .map((p) => {
      const ev = evaluateWarranty(p.purchaseDate, p.warranty);
      return `<tr>
        <td><strong>${escapeHtml(p.name)}</strong>${p.brand ? `<br/><small>${escapeHtml(p.brand)} ${escapeHtml(p.modelNumber)}</small>` : ''}</td>
        <td>${escapeHtml(catMap.get(p.categoryId) ?? 'Other')}</td>
        <td>${p.quantity}</td>
        <td>${escapeHtml(formatINR(p.unitPricePaise))}</td>
        <td><span class="badge">${escapeHtml(ev.statusLabel)}</span><br/><small>${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : ev.remainingLabel)}</small></td>
      </tr>`;
    })
    .join('');

  const claimsHtml =
    includeClaims && claims.length > 0
      ? `<h2>Service & Warranty Claims</h2>
         <table class="data">
           <thead><tr><th>Date</th><th>Product</th><th>Issue</th><th>Ref #</th><th>Status</th></tr></thead>
           <tbody>
             ${claims
               .map(
                 (c) => `<tr>
                   <td>${escapeHtml(formatDateIN(c.claimDate))}</td>
                   <td>${escapeHtml(c.productNameSnapshot)}</td>
                   <td>${escapeHtml(c.problemTitle)}</td>
                   <td>${escapeHtml(c.complaintReferenceNumber ?? '—')}</td>
                   <td><span class="badge">${escapeHtml(CLAIM_STATUS_LABELS[c.status])}</span></td>
                 </tr>`
               )
               .join('')}
           </tbody>
         </table>`
      : '';

  const attachmentsHtml = await buildAttachmentsHtml(uid, bill);

  const body = `
    <h1>Purchase Record — ${escapeHtml(bill.merchantName)}</h1>
    <div class="card">
      <div class="grid">
        <div class="row">
          <div class="cell"><div class="label">Purchase Date</div><div class="value">${escapeHtml(formatDateIN(bill.purchaseDate))}</div></div>
          <div class="cell"><div class="label">Invoice Number</div><div class="value">${escapeHtml(bill.invoiceNumber || '—')}</div></div>
          <div class="cell"><div class="label">Total Amount</div><div class="value">${escapeHtml(formatINR(bill.totalAmountPaise))}</div></div>
        </div>
        <div class="row">
          <div class="cell"><div class="label">Payment Method</div><div class="value">${escapeHtml(PAYMENT_METHOD_LABELS[bill.paymentMethod])}</div></div>
          <div class="cell"><div class="label">GSTIN</div><div class="value">${escapeHtml(bill.gstin || '—')}</div></div>
          <div class="cell"><div class="label">Tax</div><div class="value">${escapeHtml(bill.taxAmountPaise ? formatINR(bill.taxAmountPaise) : '—')}</div></div>
        </div>
      </div>
    </div>
    <h2>Products (${products.length})</h2>
    <table class="data">
      <thead><tr><th>Product</th><th>Category</th><th>Qty</th><th>Price</th><th>Warranty</th></tr></thead>
      <tbody>${productRows || '<tr><td colspan="5">No products listed</td></tr>'}</tbody>
    </table>
    ${claimsHtml}
    ${attachmentsHtml}
  `;

  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_bill',
    title: `Bill - ${bill.merchantName}`,
    htmlBody: body,
  });
}

export async function exportProductPdf(params: {
  uid: string;
  bill?: Bill;
  product: Product;
  categories: Category[];
}): Promise<string> {
  const { uid, bill, product, categories } = params;
  const ev = evaluateWarranty(product.purchaseDate, product.warranty);
  const catName = categories.find((c) => c.id === product.categoryId)?.name ?? 'Other';
  const attachmentsHtml = bill ? await buildAttachmentsHtml(uid, bill) : '';

  const body = `
    <h1>Product Warranty Certificate — ${escapeHtml(product.name)}</h1>
    <div class="card">
      <div class="grid">
        <div class="row">
          <div class="cell"><div class="label">Merchant</div><div class="value">${escapeHtml(bill?.merchantName ?? '—')}</div></div>
          <div class="cell"><div class="label">Invoice No.</div><div class="value">${escapeHtml(bill?.invoiceNumber ?? '—')}</div></div>
          <div class="cell"><div class="label">Purchase Date</div><div class="value">${escapeHtml(formatDateIN(product.purchaseDate))}</div></div>
        </div>
        <div class="row">
          <div class="cell"><div class="label">Brand / Model</div><div class="value">${escapeHtml([product.brand, product.modelNumber].filter(Boolean).join(' ') || '—')}</div></div>
          <div class="cell"><div class="label">Serial / IMEI</div><div class="value">${escapeHtml(product.serialNumber ?? '—')}</div></div>
          <div class="cell"><div class="label">Category</div><div class="value">${escapeHtml(catName)}</div></div>
        </div>
        <div class="row">
          <div class="cell"><div class="label">Warranty Status</div><div class="value">${escapeHtml(ev.statusLabel)}</div></div>
          <div class="cell"><div class="label">Expires On</div><div class="value">${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : ev.remainingLabel)}</div></div>
          <div class="cell"><div class="label">Remaining</div><div class="value">${escapeHtml(ev.remainingLabel)}</div></div>
        </div>
      </div>
    </div>
    ${attachmentsHtml}
  `;

  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_product',
    title: `Warranty - ${product.name}`,
    htmlBody: body,
  });
}

export async function exportWarrantySummaryPdf(params: {
  products: Product[];
  bills: Bill[];
}): Promise<string> {
  const billMap = new Map(params.bills.map((b) => [b.id, b]));
  const rows = params.products
    .filter((p) => !p.isDeleted)
    .map((p) => {
      const ev = evaluateWarranty(p.purchaseDate, p.warranty);
      const bill = billMap.get(p.billId);
      return `<tr>
        <td><strong>${escapeHtml(p.name)}</strong><br/><small>${escapeHtml(bill?.merchantName ?? '')}</small></td>
        <td>${escapeHtml(formatDateIN(p.purchaseDate))}</td>
        <td>${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : '—')}</td>
        <td>${escapeHtml(ev.remainingLabel)}</td>
        <td><span class="badge">${escapeHtml(ev.statusLabel)}</span></td>
      </tr>`;
    })
    .join('');

  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_warranties',
    title: 'Warranty Summary Report',
    htmlBody: `<h1>Warranty Summary (${params.products.length} products)</h1>
      <table class="data">
        <thead><tr><th>Product</th><th>Purchased</th><th>Expires</th><th>Remaining</th><th>Status</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">No products available</td></tr>'}</tbody>
      </table>`,
  });
}

export async function exportClaimPdf(params: {
  claim: Claim;
  timeline: ClaimTimelineEvent[];
}): Promise<string> {
  const { claim, timeline } = params;
  const timelineRows = timeline
    .map(
      (ev) => `<tr>
        <td>${escapeHtml(formatDateIN(ev.eventDate))}</td>
        <td><span class="badge">${escapeHtml(CLAIM_STATUS_LABELS[ev.status])}</span></td>
        <td><strong>${escapeHtml(ev.title)}</strong>${ev.description ? `<br/><small>${escapeHtml(ev.description)}</small>` : ''}</td>
      </tr>`
    )
    .join('');

  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_claim',
    title: `Claim Report - ${claim.productNameSnapshot}`,
    htmlBody: `
      <h1>Service Claim — ${escapeHtml(claim.problemTitle)}</h1>
      <div class="card">
        <div class="grid">
          <div class="row">
            <div class="cell"><div class="label">Product</div><div class="value">${escapeHtml(claim.productNameSnapshot)}</div></div>
            <div class="cell"><div class="label">Merchant</div><div class="value">${escapeHtml(claim.merchantNameSnapshot)}</div></div>
            <div class="cell"><div class="label">Status</div><div class="value">${escapeHtml(CLAIM_STATUS_LABELS[claim.status])}</div></div>
          </div>
          <div class="row">
            <div class="cell"><div class="label">Claim Date</div><div class="value">${escapeHtml(formatDateIN(claim.claimDate))}</div></div>
            <div class="cell"><div class="label">Reference #</div><div class="value">${escapeHtml(claim.complaintReferenceNumber ?? '—')}</div></div>
            <div class="cell"><div class="label">Service Cost</div><div class="value">${escapeHtml(claim.serviceCostPaise ? formatINR(claim.serviceCostPaise) : '₹0')}</div></div>
          </div>
        </div>
      </div>
      <h2>Issue Description</h2>
      <div class="card">${escapeHtml(claim.issueDescription)}</div>
      <h2>Claim Timeline</h2>
      <table class="data">
        <thead><tr><th>Date</th><th>Status</th><th>Update</th></tr></thead>
        <tbody>${timelineRows || '<tr><td colspan="3">No timeline events recorded</td></tr>'}</tbody>
      </table>
    `,
  });
}

export async function exportPurchaseHistoryPdf(params: {
  bills: Bill[];
  categories: Category[];
}): Promise<string> {
  const activeBills = params.bills.filter((b) => !b.isDeleted);
  const catMap = new Map(params.categories.map((c) => [c.id, c.name]));
  const totalPaise = activeBills.reduce((s, b) => s + b.totalAmountPaise, 0);

  const rows = activeBills
    .map(
      (b) => `<tr>
        <td>${escapeHtml(formatDateIN(b.purchaseDate))}</td>
        <td><strong>${escapeHtml(b.merchantName)}</strong>${b.invoiceNumber ? `<br/><small>#${escapeHtml(b.invoiceNumber)}</small>` : ''}</td>
        <td>${escapeHtml(catMap.get(b.primaryCategoryId) ?? 'Other')}</td>
        <td>${escapeHtml(PAYMENT_METHOD_LABELS[b.paymentMethod])}</td>
        <td><strong>${escapeHtml(formatINR(b.totalAmountPaise))}</strong></td>
      </tr>`
    )
    .join('');

  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_history',
    title: 'Purchase History Report',
    htmlBody: `
      <h1>Purchase History Report</h1>
      <div class="card">Total Bills: <strong>${activeBills.length}</strong> &nbsp;|&nbsp; Total Value: <strong>${escapeHtml(formatINR(totalPaise))}</strong></div>
      <table class="data">
        <thead><tr><th>Date</th><th>Merchant & Invoice</th><th>Category</th><th>Payment</th><th>Amount</th></tr></thead>
        <tbody>${rows || '<tr><td colspan="5">No purchases recorded</td></tr>'}</tbody>
      </table>
    `,
  });
}

function csvEscape(value: string | number | undefined | null): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildPurchasesCsvString(params: {
  bills: Bill[];
  products: Product[];
  categories: Category[];
}): string {
  const catMap = new Map(params.categories.map((c) => [c.id, c.name]));
  const productsByBill = new Map<string, Product[]>();
  for (const p of params.products.filter((x) => !x.isDeleted)) {
    const arr = productsByBill.get(p.billId) ?? [];
    arr.push(p);
    productsByBill.set(p.billId, arr);
  }

  const header = [
    'Bill ID',
    'Purchase Date',
    'Merchant',
    'Invoice Number',
    'GSTIN',
    'Payment Method',
    'Total Amount (INR)',
    'Tax Amount (INR)',
    'Category',
    'Products',
    'Warranty Expiry',
  ].join(',');

  const lines = params.bills
    .filter((b) => !b.isDeleted)
    .map((b) => {
      const prods = productsByBill.get(b.id) ?? [];
      const prodNames = prods.map((p) => `${p.name} (x${p.quantity})`).join('; ');
      const expiries = prods
        .map((p) => evaluateWarranty(p.purchaseDate, p.warranty).expiryDate ?? '')
        .filter(Boolean)
        .join('; ');
      return [
        csvEscape(b.id),
        csvEscape(formatDateIN(b.purchaseDate)),
        csvEscape(b.merchantName),
        csvEscape(b.invoiceNumber ?? ''),
        csvEscape(b.gstin ?? ''),
        csvEscape(PAYMENT_METHOD_LABELS[b.paymentMethod]),
        csvEscape((b.totalAmountPaise / 100).toFixed(2)),
        csvEscape(b.taxAmountPaise ? (b.taxAmountPaise / 100).toFixed(2) : ''),
        csvEscape(catMap.get(b.primaryCategoryId) ?? 'Other'),
        csvEscape(prodNames),
        csvEscape(expiries),
      ].join(',');
    });

  return [header, ...lines].join('\n');
}

export async function exportPurchasesCsv(params: {
  bills: Bill[];
  products: Product[];
  categories: Category[];
}): Promise<string> {
  const csv = buildPurchasesCsvString(params);
  const file = new File(Paths.cache, `billkeeper_purchases_${Date.now()}.csv`);
  file.write('\uFEFF' + csv); // UTF-8 BOM for clean Excel ₹ rendering
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Purchase History (CSV)',
    });
  }
  return file.uri;
}
