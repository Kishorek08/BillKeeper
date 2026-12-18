import * as Clipboard from 'expo-clipboard';
import { Linking, Share } from 'react-native';
import {
  Bill,
  Claim,
  ComplaintTemplateType,
  Product,
} from '@/types/models';
import { formatDateIN, formatINR } from '@/utils/formatters';

export interface ComplaintTemplateInput {
  templateType: ComplaintTemplateType;
  customerName: string;
  productName: string;
  brand?: string;
  modelNumber?: string;
  serialNumber?: string;
  merchantName: string;
  invoiceNumber?: string;
  purchaseDate: string;
  warrantyExpiryDate?: string | null;
  purchaseAmountPaise?: number;
  issueDescription: string;
  requestedResolution: string;
  complaintReferenceNumber?: string;
}

export const COMPLAINT_TEMPLATE_LABELS: Record<ComplaintTemplateType, string> = {
  warranty_repair: 'Warranty Repair',
  product_replacement: 'Product Replacement',
  refund_request: 'Refund Request',
  defective_product: 'Defective Product',
  delayed_service: 'Delayed Service',
  follow_up: 'Follow-up Complaint',
};

export const DEFAULT_RESOLUTIONS: Record<ComplaintTemplateType, string> = {
  warranty_repair: 'Free repair under active warranty coverage',
  product_replacement: 'Full product replacement with a defect-free unit',
  refund_request: 'Full refund of the purchase amount to original payment mode',
  defective_product: 'Immediate inspection and defect resolution / replacement',
  delayed_service: 'Urgent escalation and confirmed resolution timeline',
  follow_up: 'Immediate status update and closure of pending service ticket',
};

export function generateComplaintText(input: ComplaintTemplateInput): {
  subject: string;
  body: string;
} {
  const purchaseFormatted = formatDateIN(input.purchaseDate);
  const expiryFormatted = input.warrantyExpiryDate
    ? formatDateIN(input.warrantyExpiryDate)
    : 'Not specified / Lifetime';
  const invoicePart = input.invoiceNumber || 'Not available';
  const refLine = input.complaintReferenceNumber
    ? `Reference / Ticket No.: ${input.complaintReferenceNumber}\n`
    : '';
  const modelLine = input.modelNumber ? `Model No.: ${input.modelNumber}\n` : '';
  const serialLine = input.serialNumber ? `Serial / IMEI No.: ${input.serialNumber}\n` : '';
  const amountLine =
    input.purchaseAmountPaise && input.purchaseAmountPaise > 0
      ? `Purchase Amount: ${formatINR(input.purchaseAmountPaise)}\n`
      : '';

  const productBlock = [
    `Product: ${input.brand ? `${input.brand} ` : ''}${input.productName}`,
    `Merchant / Seller: ${input.merchantName}`,
    `Invoice No.: ${invoicePart}`,
    `Purchase Date: ${purchaseFormatted}`,
    `Warranty Valid Till: ${expiryFormatted}`,
    modelLine.trim(),
    serialLine.trim(),
    amountLine.trim(),
    refLine.trim(),
  ]
    .filter(Boolean)
    .join('\n');

  const openingByType: Record<ComplaintTemplateType, string> = {
    warranty_repair: `I am writing to request a warranty repair service for my ${input.productName}, which is currently within its warranty period.`,
    product_replacement: `I am writing to formally request a replacement for my ${input.productName}, as the unit has developed a recurring or critical fault within warranty.`,
    refund_request: `I am requesting a full refund for my ${input.productName} purchased from ${input.merchantName}, as the product is unusable / within the eligible resolution terms.`,
    defective_product: `I wish to report a defective ${input.productName} supplied against the invoice below and request immediate remedial action.`,
    delayed_service: `I am escalating the inordinate delay in servicing my ${input.productName}. Despite prior submission, the issue remains unresolved.`,
    follow_up: `This is a follow-up regarding my pending warranty/service request for ${input.productName}. Kindly share an immediate update.`,
  };

  const subjectPrefix: Record<ComplaintTemplateType, string> = {
    warranty_repair: 'Warranty Repair Request',
    product_replacement: 'Product Replacement Request',
    refund_request: 'Refund Request',
    defective_product: 'Defective Product Complaint',
    delayed_service: 'Escalation: Delayed Service',
    follow_up: 'Follow-up on Service Complaint',
  };

  const subject = `${subjectPrefix[input.templateType]} — ${input.productName}${
    input.invoiceNumber ? ` (Invoice: ${input.invoiceNumber})` : ''
  }`;

  const body = [
    `Dear ${input.merchantName} / Customer Support Team,`,
    '',
    openingByType[input.templateType],
    '',
    'Purchase & Product Details:',
    productBlock,
    '',
    'Issue Description:',
    input.issueDescription.trim() || 'Product is experiencing a functional defect during normal use.',
    '',
    'Requested Resolution:',
    input.requestedResolution.trim() || DEFAULT_RESOLUTIONS[input.templateType],
    '',
    'I have retained the original tax invoice and warranty record and can share copies on request. Please confirm the next steps and service schedule within 48 hours.',
    '',
    'Sincerely,',
    input.customerName || 'Customer',
  ].join('\n');

  return { subject, body };
}

export function buildComplaintInputFromRecords(params: {
  templateType: ComplaintTemplateType;
  customerName: string;
  bill?: Bill;
  product?: Product;
  claim?: Claim;
}): ComplaintTemplateInput {
  const { templateType, customerName, bill, product, claim } = params;
  return {
    templateType,
    customerName,
    productName: product?.name ?? claim?.productNameSnapshot ?? 'Purchased Product',
    brand: product?.brand,
    modelNumber: product?.modelNumber,
    serialNumber: product?.serialNumber,
    merchantName: bill?.merchantName ?? claim?.merchantNameSnapshot ?? 'Seller',
    invoiceNumber: bill?.invoiceNumber ?? claim?.invoiceNumberSnapshot,
    purchaseDate: product?.purchaseDate ?? bill?.purchaseDate ?? '',
    warrantyExpiryDate: product?.warranty.computedExpiryDate ?? null,
    purchaseAmountPaise: bill?.totalAmountPaise,
    issueDescription: claim?.issueDescription ?? '',
    requestedResolution: DEFAULT_RESOLUTIONS[templateType],
    complaintReferenceNumber: claim?.complaintReferenceNumber,
  };
}

export async function shareViaWhatsApp(message: string): Promise<boolean> {
  const url = `whatsapp://send?text=${encodeURIComponent(message)}`;
  const canOpen = await Linking.canOpenURL(url);
  if (canOpen) {
    await Linking.openURL(url);
    return true;
  }
  const webFallback = `https://wa.me/?text=${encodeURIComponent(message)}`;
  await Linking.openURL(webFallback);
  return true;
}

export async function shareViaEmail(params: {
  recipientEmail?: string;
  subject: string;
  body: string;
}): Promise<void> {
  const to = params.recipientEmail?.trim() ?? '';
  const url = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(
    params.subject
  )}&body=${encodeURIComponent(params.body)}`;
  await Linking.openURL(url);
}

export async function shareViaNativeSheet(subject: string, body: string): Promise<void> {
  await Share.share({
    title: subject,
    message: `${subject}\n\n${body}`,
  });
}

export async function copyToClipboard(text: string): Promise<void> {
  await Clipboard.setStringAsync(text);
}
