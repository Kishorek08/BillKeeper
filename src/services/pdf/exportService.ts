import { File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { BILLKEEPER_LOGO_DATA_URI } from '@/constants/brandLogo';
import {
  APP_TAGLINE,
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
  WarrantyStatus,
} from '@/types/models';
import { formatDateIN, formatINR, getTodayCalendarDate } from '@/utils/formatters';

export interface PdfReportMetadata {
  userName?: string;
  userEmail?: string;
  periodLabel?: string;
  reportRef?: string;
}

function escapeHtml(text: string | null | undefined): string {
  if (!text) return '';
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function generateReportReferenceId(): string {
  const today = getTodayCalendarDate().replace(/-/g, '');
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BK-RPT-${today}-${rand}`;
}

function statusPillHtml(status: WarrantyStatus, label: string): string {
  const styleMap: Record<WarrantyStatus, { bg: string; fg: string; border: string }> = {
    active: { bg: '#ECFDF5', fg: '#047857', border: '#A7F3D0' },
    expiring_soon: { bg: '#FFFBEB', fg: '#B45309', border: '#FDE68A' },
    expired: { bg: '#FEF2F2', fg: '#B91C1C', border: '#FECACA' },
    lifetime: { bg: '#EBF3FF', fg: '#0052CC', border: '#BFDBFE' },
    none: { bg: '#F1F5F9', fg: '#475569', border: '#CBD5E1' },
  };
  const s = styleMap[status] ?? styleMap.none;
  return `<span class="badge" style="background:${s.bg};color:${s.fg};border:1px solid ${s.border};">${escapeHtml(label)}</span>`;
}

export function wrapHtmlDocument(
  title: string,
  bodyHtml: string,
  meta?: PdfReportMetadata
): string {
  const reportRef = meta?.reportRef ?? generateReportReferenceId();
  const generatedOn = formatDateIN(getTodayCalendarDate());
  const period = meta?.periodLabel || 'All Recorded Dates';
  const accountText = meta?.userName
    ? `${escapeHtml(meta.userName)}${meta.userEmail ? ` (${escapeHtml(meta.userEmail)})` : ''}`
    : meta?.userEmail
      ? escapeHtml(meta.userEmail)
      : 'Personal Vault';

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4;
      margin: 15mm 13mm 17mm 13mm;
      @bottom-left {
        content: "BillKeeper Report • Ref ${escapeHtml(reportRef)} • Currency INR (₹)";
        font-family: 'Noto Sans', 'Roboto', 'DejaVu Sans', Arial, sans-serif;
        font-size: 8.5px;
        color: #64748B;
      }
      @bottom-right {
        content: "Page " counter(page) " of " counter(pages);
        font-family: 'Noto Sans', 'Roboto', 'DejaVu Sans', Arial, sans-serif;
        font-size: 8.5px;
        color: #64748B;
      }
    }
    * { box-sizing: border-box; }
    body {
      font-family: 'Noto Sans', 'Roboto', 'DejaVu Sans', Arial, sans-serif;
      color: #0F172A;
      margin: 0;
      padding: 0;
      font-size: 10.5px;
      line-height: 1.45;
    }
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid #0052CC;
      padding-bottom: 12px;
      margin-bottom: 16px;
      gap: 16px;
    }
    .brand-block {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .brand-logo {
      width: 38px;
      height: 38px;
      border-radius: 8px;
      object-fit: contain;
    }
    .brand-name {
      font-size: 18px;
      font-weight: 700;
      color: #071738;
      letter-spacing: -0.2px;
    }
    .brand-sub {
      font-size: 9px;
      color: #475569;
    }
    .doc-meta-right {
      text-align: right;
      font-size: 9.5px;
      color: #475569;
      line-height: 1.45;
    }
    .doc-meta-right strong {
      color: #071738;
    }
    h1 {
      font-size: 16px;
      font-weight: 700;
      color: #071738;
      margin: 0 0 6px;
    }
    .meta-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 16px;
      background: #F6F8FC;
      border: 1px solid #DDE5F1;
      border-radius: 6px;
      padding: 8px 12px;
      margin-bottom: 14px;
      font-size: 9.5px;
      color: #334155;
    }
    .meta-strip strong {
      color: #071738;
    }
    h2 {
      font-size: 12px;
      font-weight: 700;
      margin: 16px 0 8px;
      color: #071738;
      border-left: 3px solid #0052CC;
      padding-left: 8px;
    }
    .kpi-grid {
      display: table;
      width: 100%;
      table-layout: fixed;
      border-spacing: 8px 0;
      margin: 0 -8px 14px -8px;
    }
    .kpi-cell {
      display: table-cell;
      background: #FFFFFF;
      border: 1px solid #DDE5F1;
      border-radius: 6px;
      padding: 9px 10px;
      vertical-align: top;
    }
    .kpi-label {
      font-size: 8.5px;
      text-transform: uppercase;
      letter-spacing: 0.4px;
      color: #64748B;
      font-weight: 600;
    }
    .kpi-value {
      font-size: 14px;
      font-weight: 700;
      color: #071738;
      margin-top: 3px;
    }
    .card {
      background: #F8FAFC;
      border: 1px solid #DDE5F1;
      border-radius: 6px;
      padding: 10px 12px;
      margin-bottom: 12px;
    }
    .kv-table {
      width: 100%;
      border-collapse: collapse;
    }
    .kv-table td {
      padding: 4px 6px;
      vertical-align: top;
      border-bottom: 1px solid #EDF2F7;
    }
    .kv-table tr:last-child td { border-bottom: none; }
    .kv-label {
      width: 155px;
      color: #475569;
      font-weight: 600;
    }
    table.data {
      width: 100%;
      border-collapse: collapse;
      margin-top: 6px;
      table-layout: fixed;
    }
    table.data thead {
      display: table-header-group;
    }
    table.data th {
      background: #071738;
      color: #FFFFFF;
      font-weight: 600;
      font-size: 9px;
      text-align: left;
      padding: 6px 5px;
      border: 1px solid #071738;
      word-wrap: break-word;
    }
    table.data td {
      border: 1px solid #E2E8F0;
      padding: 6px 5px;
      font-size: 9.2px;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }
    table.data tbody tr:nth-child(even) {
      background: #F8FAFC;
    }
    table.data tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .num {
      text-align: right;
      white-space: nowrap;
      font-variant-numeric: tabular-nums;
    }
    .badge {
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 999px;
      font-size: 8.5px;
      font-weight: 600;
      white-space: nowrap;
    }
    .cat-list {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 12px;
    }
    .cat-list td {
      padding: 5px 8px;
      border-bottom: 1px solid #E2E8F0;
      font-size: 9.5px;
    }
    .attachment-img {
      max-width: 100%;
      max-height: 760px;
      border-radius: 6px;
      border: 1px solid #CBD5E1;
      margin-top: 8px;
      display: block;
    }
    .page-break { page-break-before: always; break-before: page; }
    .notice {
      background: #FFFBEB;
      border: 1px solid #FDE68A;
      color: #92400E;
      padding: 8px 10px;
      border-radius: 6px;
      font-size: 9.5px;
      margin-top: 8px;
    }
    .doc-footer {
      margin-top: 18px;
      padding-top: 8px;
      border-top: 1px solid #E2E8F0;
      font-size: 8.8px;
      color: #64748B;
      display: flex;
      justify-content: space-between;
    }
  </style>
</head>
<body>
  <div class="doc-header">
    <div class="brand-block">
      <img class="brand-logo" src="${BILLKEEPER_LOGO_DATA_URI}" alt="BillKeeper Logo" />
      <div>
        <div class="brand-name">BillKeeper</div>
        <div class="brand-sub">${escapeHtml(APP_TAGLINE)}</div>
      </div>
    </div>
    <div class="doc-meta-right">
      <div><strong>${escapeHtml(title)}</strong></div>
      <div>Report Ref: ${escapeHtml(reportRef)}</div>
      <div>Generated: ${escapeHtml(generatedOn)}</div>
    </div>
  </div>
  <div class="meta-strip">
    <div><strong>Account:</strong> ${accountText}</div>
    <div><strong>Reporting Period:</strong> ${escapeHtml(period)}</div>
  </div>
  ${bodyHtml}
  <div class="doc-footer">
    <span>BillKeeper Offline Vault Export • Structured data formatted in INR (₹)</span>
    <span>Ref: ${escapeHtml(reportRef)}</span>
  </div>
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
        `<div class="notice">Original attachment (${escapeHtml(att.fileName)}) is unavailable on this device. Receipt images and PDFs are stored strictly locally and do not transfer automatically between devices.</div>`
      );
      continue;
    }
    if (att.kind === 'image') {
      const b64 = await readAttachmentAsBase64(uid, att.fileName);
      if (b64) {
        parts.push(
          `<div class="page-break"><h2>Original Receipt Image (${escapeHtml(att.fileName)})</h2><img class="attachment-img" src="data:${escapeHtml(att.mimeType)};base64,${b64}" /></div>`
        );
      } else {
        parts.push(
          `<div class="notice">Original image (${escapeHtml(att.fileName)}) could not be read from local storage.</div>`
        );
      }
    } else {
      parts.push(
        `<div class="notice">Original PDF invoice is stored locally on this device: ${escapeHtml(att.fileName)}</div>`
      );
    }
  }
  return parts.join('');
}

export async function generateAndSharePdfReport(params: {
  fileNamePrefix: string;
  title: string;
  htmlBody: string;
  meta?: PdfReportMetadata;
}): Promise<string> {
  const html = wrapHtmlDocument(params.title, params.htmlBody, params.meta);
  const { uri } = await Print.printToFileAsync({ html });
  const target = new File(Paths.cache, `${params.fileNamePrefix}_${Date.now()}.pdf`);
  const source = new File(uri);
  if (source.exists) {
    await source.copy(target, { overwrite: true });
  }
  const copied = new File(target.uri);
  const shareUri = copied.exists ? copied.uri : uri;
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
  meta?: PdfReportMetadata;
}): Promise<string> {
  const { uid, bill, products, claims, categories, includeClaims = true, meta } = params;
  const catMap = new Map(categories.map((c) => [c.id, c.name]));

  const prodRows = products
    .filter((p) => !p.isDeleted)
    .map((p, idx) => {
      const ev = evaluateWarranty(p.purchaseDate, p.warranty);
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(p.name)}</strong>${p.brand ? `<br/><small>${escapeHtml(p.brand)} ${escapeHtml(p.modelNumber ?? '')}</small>` : ''}</td>
        <td>${escapeHtml(bill.merchantName)}</td>
        <td>${escapeHtml(bill.invoiceNumber || '—')}</td>
        <td>${escapeHtml(catMap.get(p.categoryId) ?? 'Other')}</td>
        <td>${escapeHtml(formatDateIN(p.purchaseDate))}</td>
        <td class="num">${escapeHtml(formatINR(p.unitPricePaise * p.quantity))}</td>
        <td>${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : ev.status === 'lifetime' ? 'Lifetime' : '—')}</td>
        <td>${statusPillHtml(ev.status, ev.statusLabel)}</td>
      </tr>`;
    })
    .join('');

  const billClaims = claims.filter((c) => c.billId === bill.id && !c.isDeleted);
  const claimsHtml =
    includeClaims && billClaims.length > 0
      ? `<h2>Service Claim History</h2>
        <table class="data">
          <thead><tr><th style="width:8%">S.No.</th><th style="width:30%">Issue</th><th style="width:22%">Product</th><th style="width:16%">Date</th><th style="width:24%">Status & Ref</th></tr></thead>
          <tbody>${billClaims
            .map(
              (c, idx) => `<tr>
                <td>${idx + 1}</td>
                <td>${escapeHtml(c.problemTitle)}</td>
                <td>${escapeHtml(c.productNameSnapshot)}</td>
                <td>${escapeHtml(formatDateIN(c.claimDate))}</td>
                <td>${escapeHtml(CLAIM_STATUS_LABELS[c.status])}${c.complaintReferenceNumber ? ` • #${escapeHtml(c.complaintReferenceNumber)}` : ''}</td>
              </tr>`
            )
            .join('')}</tbody>
        </table>`
      : '';

  const attachHtml = await buildAttachmentsHtml(uid, bill);

  const htmlBody = `
    <h1>Complete Bill Report — ${escapeHtml(bill.merchantName)}</h1>
    <div class="kpi-grid">
      <div class="kpi-cell"><div class="kpi-label">Purchase Total</div><div class="kpi-value">${escapeHtml(formatINR(bill.totalAmountPaise))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Purchase Date</div><div class="kpi-value">${escapeHtml(formatDateIN(bill.purchaseDate))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Items</div><div class="kpi-value">${products.filter((p) => !p.isDeleted).length}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Payment Mode</div><div class="kpi-value">${escapeHtml(PAYMENT_METHOD_LABELS[bill.paymentMethod])}</div></div>
    </div>
    <div class="card">
      <table class="kv-table">
        <tr><td class="kv-label">Merchant</td><td>${escapeHtml(bill.merchantName)}</td></tr>
        ${bill.merchantAddress ? `<tr><td class="kv-label">Address</td><td>${escapeHtml(bill.merchantAddress)}</td></tr>` : ''}
        ${bill.merchantContact ? `<tr><td class="kv-label">Contact</td><td>${escapeHtml(bill.merchantContact)}</td></tr>` : ''}
        <tr><td class="kv-label">Invoice Number</td><td>${escapeHtml(bill.invoiceNumber || 'Not specified')}</td></tr>
        ${bill.gstin ? `<tr><td class="kv-label">GSTIN</td><td>${escapeHtml(bill.gstin)}</td></tr>` : ''}
        ${bill.taxAmountPaise ? `<tr><td class="kv-label">Tax / GST</td><td>${escapeHtml(formatINR(bill.taxAmountPaise))}</td></tr>` : ''}
        ${bill.notes ? `<tr><td class="kv-label">Notes</td><td>${escapeHtml(bill.notes)}</td></tr>` : ''}
      </table>
    </div>
    <h2>Products & Warranty Coverage</h2>
    <table class="data">
      <thead>
        <tr>
          <th style="width:5%">S.No.</th>
          <th style="width:18%">Product</th>
          <th style="width:13%">Merchant</th>
          <th style="width:11%">Invoice No.</th>
          <th style="width:11%">Category</th>
          <th style="width:11%">Purchase Date</th>
          <th style="width:11%;text-align:right">Amount</th>
          <th style="width:11%">Warranty Expiry</th>
          <th style="width:9%">Status</th>
        </tr>
      </thead>
      <tbody>${prodRows || '<tr><td colspan="9">No line items recorded</td></tr>'}</tbody>
    </table>
    ${claimsHtml}
    ${attachHtml}
  `;

  return generateAndSharePdfReport({
    fileNamePrefix: `billkeeper_bill_${bill.id.slice(0, 8)}`,
    title: 'Complete Bill Report',
    htmlBody,
    meta,
  });
}

export async function exportProductPdf(params: {
  uid: string;
  bill?: Bill;
  product: Product;
  categories: Category[];
  meta?: PdfReportMetadata;
}): Promise<string> {
  const { uid, bill, product, categories, meta } = params;
  const ev = evaluateWarranty(product.purchaseDate, product.warranty);
  const catName = categories.find((c) => c.id === product.categoryId)?.name ?? 'Other';
  const attachHtml = bill ? await buildAttachmentsHtml(uid, bill) : '';

  const htmlBody = `
    <h1>Product Warranty Certificate</h1>
    <div class="kpi-grid">
      <div class="kpi-cell"><div class="kpi-label">Product Value</div><div class="kpi-value">${escapeHtml(formatINR(product.unitPricePaise * product.quantity))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Purchase Date</div><div class="kpi-value">${escapeHtml(formatDateIN(product.purchaseDate))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Warranty Expiry</div><div class="kpi-value">${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : ev.status === 'lifetime' ? 'Lifetime' : 'No Warranty')}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Coverage Status</div><div class="kpi-value">${escapeHtml(ev.statusLabel)}</div></div>
    </div>
    <div class="card">
      <table class="kv-table">
        <tr><td class="kv-label">Product Name</td><td><strong>${escapeHtml(product.name)}</strong></td></tr>
        ${product.brand ? `<tr><td class="kv-label">Brand</td><td>${escapeHtml(product.brand)}</td></tr>` : ''}
        ${product.modelNumber ? `<tr><td class="kv-label">Model Number</td><td>${escapeHtml(product.modelNumber)}</td></tr>` : ''}
        ${product.serialNumber ? `<tr><td class="kv-label">Serial Number</td><td>${escapeHtml(product.serialNumber)}</td></tr>` : ''}
        <tr><td class="kv-label">Category</td><td>${escapeHtml(catName)}</td></tr>
        <tr><td class="kv-label">Quantity</td><td>${product.quantity}</td></tr>
        <tr><td class="kv-label">Merchant</td><td>${escapeHtml(bill?.merchantName ?? '—')}</td></tr>
        <tr><td class="kv-label">Invoice Number</td><td>${escapeHtml(bill?.invoiceNumber || '—')}</td></tr>
        <tr><td class="kv-label">Warranty Provider</td><td>${escapeHtml(product.warranty.provider || 'Manufacturer')}</td></tr>
        <tr><td class="kv-label">Remaining Window</td><td>${escapeHtml(ev.remainingLabel)}</td></tr>
        ${product.warranty.serviceCentreContact ? `<tr><td class="kv-label">Service Centre</td><td>${escapeHtml(product.warranty.serviceCentreContact)}</td></tr>` : ''}
        ${product.returnDeadlineDate ? `<tr><td class="kv-label">Return Window Ends</td><td>${escapeHtml(formatDateIN(product.returnDeadlineDate))}</td></tr>` : ''}
      </table>
    </div>
    ${attachHtml}
  `;

  return generateAndSharePdfReport({
    fileNamePrefix: `billkeeper_product_${product.id.slice(0, 8)}`,
    title: 'Product Warranty Report',
    htmlBody,
    meta,
  });
}

export function buildWarrantySummaryHtml(params: {
  products: Product[];
  bills: Bill[];
  categories?: Category[];
}): string {
  const billMap = new Map(params.bills.map((b) => [b.id, b]));
  const catMap = new Map((params.categories ?? []).map((c) => [c.id, c.name]));
  const activeProducts = params.products.filter((p) => !p.isDeleted);

  let activeCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;

  const rows = activeProducts
    .map((p, idx) => {
      const ev = evaluateWarranty(p.purchaseDate, p.warranty);
      const bill = billMap.get(p.billId);
      if (ev.status === 'active' || ev.status === 'lifetime') activeCount += 1;
      else if (ev.status === 'expiring_soon') {
        activeCount += 1;
        expiringSoonCount += 1;
      } else if (ev.status === 'expired') expiredCount += 1;

      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(p.name)}</strong>${p.brand ? `<br/><small>${escapeHtml(p.brand)}</small>` : ''}</td>
        <td>${escapeHtml(bill?.merchantName ?? '—')}</td>
        <td>${escapeHtml(bill?.invoiceNumber || '—')}</td>
        <td>${escapeHtml(catMap.get(p.categoryId) ?? 'Other')}</td>
        <td>${escapeHtml(formatDateIN(p.purchaseDate))}</td>
        <td class="num">${escapeHtml(formatINR(p.unitPricePaise * p.quantity))}</td>
        <td>${escapeHtml(ev.expiryDate ? formatDateIN(ev.expiryDate) : ev.status === 'lifetime' ? 'Lifetime' : '—')}</td>
        <td>${statusPillHtml(ev.status, ev.statusLabel)}</td>
      </tr>`;
    })
    .join('');

  return `
    <h1>Warranty Coverage Summary</h1>
    <div class="kpi-grid">
      <div class="kpi-cell"><div class="kpi-label">Tracked Products</div><div class="kpi-value">${activeProducts.length}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Active Warranties</div><div class="kpi-value" style="color:#047857">${activeCount}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Expiring Soon</div><div class="kpi-value" style="color:#B45309">${expiringSoonCount}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Expired</div><div class="kpi-value" style="color:#B91C1C">${expiredCount}</div></div>
    </div>
    <table class="data">
      <thead>
        <tr>
          <th style="width:5%">S.No.</th>
          <th style="width:18%">Product</th>
          <th style="width:13%">Merchant</th>
          <th style="width:11%">Invoice No.</th>
          <th style="width:11%">Category</th>
          <th style="width:11%">Purchase Date</th>
          <th style="width:11%;text-align:right">Amount</th>
          <th style="width:11%">Warranty Expiry</th>
          <th style="width:9%">Status</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="9">No products recorded</td></tr>'}</tbody>
    </table>
  `;
}

export async function exportWarrantySummaryPdf(params: {
  products: Product[];
  bills: Bill[];
  categories?: Category[];
  meta?: PdfReportMetadata;
}): Promise<string> {
  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_warranties',
    title: 'Warranty Summary Report',
    htmlBody: buildWarrantySummaryHtml(params),
    meta: params.meta,
  });
}

export async function exportClaimPdf(params: {
  claim: Claim;
  timeline: ClaimTimelineEvent[];
  meta?: PdfReportMetadata;
}): Promise<string> {
  const { claim, timeline, meta } = params;
  const timelineRows = timeline
    .map(
      (ev, idx) => `<tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(formatDateIN(ev.eventDate.slice(0, 10)))}</td>
        <td>${escapeHtml(CLAIM_STATUS_LABELS[ev.status])}</td>
        <td><strong>${escapeHtml(ev.title)}</strong>${ev.description ? `<br/><small>${escapeHtml(ev.description)}</small>` : ''}</td>
      </tr>`
    )
    .join('');

  const htmlBody = `
    <h1>Service Claim Report — ${escapeHtml(claim.problemTitle)}</h1>
    <div class="kpi-grid">
      <div class="kpi-cell"><div class="kpi-label">Status</div><div class="kpi-value">${escapeHtml(CLAIM_STATUS_LABELS[claim.status])}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Claim Filed</div><div class="kpi-value">${escapeHtml(formatDateIN(claim.claimDate))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Reference No.</div><div class="kpi-value">${escapeHtml(claim.complaintReferenceNumber || '—')}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Service Cost</div><div class="kpi-value">${escapeHtml(claim.serviceCostPaise ? formatINR(claim.serviceCostPaise) : '₹0')}</div></div>
    </div>
    <div class="card">
      <table class="kv-table">
        <tr><td class="kv-label">Product</td><td><strong>${escapeHtml(claim.productNameSnapshot)}</strong></td></tr>
        <tr><td class="kv-label">Merchant</td><td>${escapeHtml(claim.merchantNameSnapshot)}</td></tr>
        <tr><td class="kv-label">Issue Description</td><td>${escapeHtml(claim.issueDescription)}</td></tr>
        ${claim.serviceCentreDetails ? `<tr><td class="kv-label">Service Centre</td><td>${escapeHtml(claim.serviceCentreDetails)}</td></tr>` : ''}
        ${claim.expectedResolutionDate ? `<tr><td class="kv-label">Expected Resolution</td><td>${escapeHtml(formatDateIN(claim.expectedResolutionDate))}</td></tr>` : ''}
        ${claim.notes ? `<tr><td class="kv-label">Notes</td><td>${escapeHtml(claim.notes)}</td></tr>` : ''}
      </table>
    </div>
    <h2>Claim Timeline</h2>
    <table class="data">
      <thead>
        <tr>
          <th style="width:8%">S.No.</th>
          <th style="width:18%">Date</th>
          <th style="width:20%">Stage</th>
          <th style="width:54%">Update Note</th>
        </tr>
      </thead>
      <tbody>${timelineRows || '<tr><td colspan="4">No timeline events recorded</td></tr>'}</tbody>
    </table>
  `;

  return generateAndSharePdfReport({
    fileNamePrefix: `billkeeper_claim_${claim.id.slice(0, 8)}`,
    title: 'Service Claim Report',
    htmlBody,
    meta,
  });
}

export function buildPurchaseHistoryHtml(params: {
  bills: Bill[];
  products?: Product[];
  categories: Category[];
}): string {
  const activeBills = params.bills.filter((b) => !b.isDeleted);
  const catMap = new Map(params.categories.map((c) => [c.id, c.name]));
  const productsByBill = new Map<string, Product[]>();
  for (const p of (params.products ?? []).filter((x) => !x.isDeleted)) {
    const arr = productsByBill.get(p.billId) ?? [];
    arr.push(p);
    productsByBill.set(p.billId, arr);
  }

  const totalPaise = activeBills.reduce((s, b) => s + b.totalAmountPaise, 0);
  const categoryTotals = new Map<string, number>();
  let activeWarranties = 0;
  let expiredWarranties = 0;

  const rows = activeBills
    .map((b, idx) => {
      const catName = catMap.get(b.primaryCategoryId) ?? 'Other';
      categoryTotals.set(catName, (categoryTotals.get(catName) ?? 0) + b.totalAmountPaise);
      const billProds = productsByBill.get(b.id) ?? [];
      const firstProd = billProds[0];
      const productLabel =
        billProds.length > 0
          ? `${billProds[0]!.name}${billProds.length > 1 ? ` (+${billProds.length - 1})` : ''}`
          : catName;

      let expiryText = '—';
      let statusHtml = statusPillHtml('none', 'No Warranty');
      if (firstProd) {
        const ev = evaluateWarranty(firstProd.purchaseDate, firstProd.warranty);
        expiryText = ev.expiryDate
          ? formatDateIN(ev.expiryDate)
          : ev.status === 'lifetime'
            ? 'Lifetime'
            : '—';
        statusHtml = statusPillHtml(ev.status, ev.statusLabel);
        if (ev.status === 'expired') expiredWarranties += 1;
        else if (ev.status !== 'none') activeWarranties += 1;
      }

      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(productLabel)}</strong></td>
        <td>${escapeHtml(b.merchantName)}</td>
        <td>${escapeHtml(b.invoiceNumber || '—')}</td>
        <td>${escapeHtml(catName)}</td>
        <td>${escapeHtml(formatDateIN(b.purchaseDate))}</td>
        <td class="num"><strong>${escapeHtml(formatINR(b.totalAmountPaise))}</strong></td>
        <td>${escapeHtml(expiryText)}</td>
        <td>${statusHtml}</td>
      </tr>`;
    })
    .join('');

  const catSummaryRows = Array.from(categoryTotals.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([name, val]) => {
      const pct = totalPaise > 0 ? Math.round((val / totalPaise) * 100) : 0;
      return `<tr><td><strong>${escapeHtml(name)}</strong></td><td class="num">${pct}%</td><td class="num"><strong>${escapeHtml(formatINR(val))}</strong></td></tr>`;
    })
    .join('');

  return `
    <h1>Purchase History Report</h1>
    <div class="kpi-grid">
      <div class="kpi-cell"><div class="kpi-label">Total Bills</div><div class="kpi-value">${activeBills.length}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Total Purchase Value</div><div class="kpi-value" style="color:#0052CC">${escapeHtml(formatINR(totalPaise))}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Active Warranties</div><div class="kpi-value" style="color:#047857">${activeWarranties}</div></div>
      <div class="kpi-cell"><div class="kpi-label">Expired Warranties</div><div class="kpi-value" style="color:#B91C1C">${expiredWarranties}</div></div>
    </div>
    ${
      catSummaryRows
        ? `<h2>Category-wise Expenditure</h2>
           <table class="cat-list"><tbody>${catSummaryRows}</tbody></table>`
        : ''
    }
    <h2>Detailed Purchase Ledger</h2>
    <table class="data">
      <thead>
        <tr>
          <th style="width:5%">S.No.</th>
          <th style="width:18%">Product</th>
          <th style="width:13%">Merchant</th>
          <th style="width:11%">Invoice No.</th>
          <th style="width:11%">Category</th>
          <th style="width:11%">Purchase Date</th>
          <th style="width:11%;text-align:right">Amount</th>
          <th style="width:11%">Warranty Expiry</th>
          <th style="width:9%">Status</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="9">No purchases recorded for selected filters</td></tr>'}</tbody>
    </table>
  `;
}

export async function exportPurchaseHistoryPdf(params: {
  bills: Bill[];
  products?: Product[];
  categories: Category[];
  meta?: PdfReportMetadata;
}): Promise<string> {
  return generateAndSharePdfReport({
    fileNamePrefix: 'billkeeper_history',
    title: 'Purchase History Report',
    htmlBody: buildPurchaseHistoryHtml(params),
    meta: params.meta,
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
  await file.write('\uFEFF' + csv); // UTF-8 BOM for clean Excel ₹ rendering
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(file.uri, {
      mimeType: 'text/csv',
      dialogTitle: 'Export Purchase History (CSV)',
    });
  }
  return file.uri;
}
