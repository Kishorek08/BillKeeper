export const SCHEMA_VERSION = 1;

export type ThemeMode = 'system' | 'light' | 'dark';

export type SyncState = 'synced' | 'pending' | 'offline' | 'error';

export type WarrantyDurationUnit = 'days' | 'months' | 'years' | 'lifetime' | 'none';

export type WarrantyType =
  | 'manufacturer'
  | 'seller'
  | 'extended'
  | 'replacement'
  | 'custom';

export type WarrantyStatus =
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'lifetime'
  | 'none';

export type PaymentMethod =
  | 'upi'
  | 'credit_card'
  | 'debit_card'
  | 'net_banking'
  | 'cash'
  | 'emi'
  | 'wallet'
  | 'other';

export type ClaimStatus =
  | 'drafted'
  | 'sent'
  | 'in_progress'
  | 'awaiting_response'
  | 'under_inspection'
  | 'approved'
  | 'rejected'
  | 'resolved';

export type ComplaintTemplateType =
  | 'warranty_repair'
  | 'product_replacement'
  | 'refund_request'
  | 'defective_product'
  | 'delayed_service'
  | 'follow_up';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  phoneNumber?: string;
  photoURL?: string;
  emailVerified: boolean;
  providerIds: string[];
  createdAt: string; // ISO timestamp
  updatedAt: string; // ISO timestamp
  schemaVersion: number;
}

export interface UserPreferences {
  themeMode: ThemeMode;
  remindersEnabled: boolean;
  defaultWarrantyLeadDays: number[]; // e.g., [30, 7, 1]
  defaultReturnLeadDays: number; // e.g., 2
  reminderHourLocal: number; // 0-23, default 9 AM
  expiringSoonThresholdDays: number; // default 30
  appLockEnabled: boolean;
  autoLockTimeoutSeconds: number; // 0 = immediate on background, 60, 300
  onboardingCompleted: boolean;
  updatedAt: string;
  schemaVersion: number;
}

export interface AttachmentMetadata {
  attachmentId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  kind: 'image' | 'pdf';
  sha256?: string;
  createdAt: string;
}

export interface LocalAttachment extends AttachmentMetadata {
  ownerUid: string;
  localUri: string;
  existsLocally: boolean;
}

export interface Bill {
  id: string;
  ownerUid: string;
  merchantName: string;
  merchantAddress?: string;
  merchantContact?: string;
  invoiceNumber?: string;
  gstin?: string;
  purchaseDate: string; // Calendar date YYYY-MM-DD
  totalAmountPaise: number; // Integer paise
  taxAmountPaise?: number; // Integer paise
  paymentMethod: PaymentMethod;
  notes?: string;
  attachments: AttachmentMetadata[];
  productIds: string[];
  primaryCategoryId: string;
  isFavourite: boolean;
  isArchived: boolean;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface Warranty {
  type: WarrantyType;
  durationValue: number;
  durationUnit: WarrantyDurationUnit;
  provider?: string;
  customExpiryDate?: string | null; // YYYY-MM-DD when type === 'custom'
  computedExpiryDate: string | null; // YYYY-MM-DD
  extendedDurationValue?: number;
  extendedDurationUnit?: WarrantyDurationUnit;
  extendedProvider?: string;
  extendedExpiryDate?: string | null;
  serviceCentreContact?: string;
}

export interface Product {
  id: string;
  ownerUid: string;
  billId: string;
  name: string;
  brand?: string;
  modelNumber?: string;
  serialNumber?: string;
  categoryId: string;
  quantity: number;
  unitPricePaise: number; // Integer paise
  purchaseDate: string; // YYYY-MM-DD
  warranty: Warranty;
  returnWindowDays?: number;
  returnDeadlineDate?: string | null; // YYYY-MM-DD
  remindersEnabled: boolean;
  customReminderLeadDays?: number[];
  notes?: string;
  isArchived: boolean;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface Claim {
  id: string;
  ownerUid: string;
  billId: string;
  productId: string;
  productNameSnapshot: string;
  merchantNameSnapshot: string;
  invoiceNumberSnapshot?: string;
  problemTitle: string;
  issueDescription: string;
  claimDate: string; // YYYY-MM-DD
  contactDetails?: string;
  serviceCentreDetails?: string;
  complaintReferenceNumber?: string;
  expectedResolutionDate?: string | null; // YYYY-MM-DD
  serviceCostPaise?: number;
  status: ClaimStatus;
  attachments: AttachmentMetadata[];
  notes?: string;
  isDeleted: boolean;
  deletedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  schemaVersion: number;
}

export interface ClaimTimelineEvent {
  id: string;
  claimId: string;
  ownerUid: string;
  status: ClaimStatus;
  title: string;
  description?: string;
  eventDate: string; // ISO timestamp
  createdAt: string;
  schemaVersion: number;
}

export interface Category {
  id: string;
  ownerUid?: string;
  name: string;
  icon: string;
  color: string;
  isDefault: boolean;
  createdAt: string;
  schemaVersion: number;
}

export interface Reminder {
  id: string;
  ownerUid: string;
  productId: string;
  billId: string;
  productName: string;
  merchantName: string;
  kind: 'warranty' | 'return';
  leadDays: number;
  targetDate: string; // YYYY-MM-DD
  triggerAtIso: string; // ISO timestamp
  notificationId?: string;
  status: 'scheduled' | 'triggered' | 'cancelled' | 'skipped_past';
}

export interface NotificationLogItem {
  id: string;
  ownerUid: string;
  productId: string;
  billId: string;
  kind: 'warranty' | 'return' | 'system';
  title: string;
  body: string;
  triggerDate: string; // ISO timestamp
  read: boolean;
  createdAt: string;
}

export interface BackupManifest {
  app: 'BillKeeper';
  formatVersion: number;
  schemaVersion: number;
  exportedAt: string;
  ownerUid: string;
  counts: {
    bills: number;
    products: number;
    claims: number;
    timelineEvents: number;
    categories: number;
    attachments: number;
  };
  attachmentFiles: Array<{
    attachmentId: string;
    archivePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
  }>;
}

export interface OcrFieldSuggestion<T> {
  value: T | null;
  confidence: 'high' | 'medium' | 'low' | 'missing';
  sourceLine?: string;
}

export interface OcrLineItemSuggestion {
  name: string;
  quantity: number;
  pricePaise: number | null;
}

export interface OcrExtractionResult {
  rawText: string;
  sourceType: 'image_mlkit' | 'pdf_text' | 'pdf_ocr' | 'manual_fallback';
  documentKind?: 'invoice' | 'warranty_card';
  merchantName: OcrFieldSuggestion<string>;
  merchantAddress?: OcrFieldSuggestion<string>;
  productName: OcrFieldSuggestion<string>;
  purchaseDate: OcrFieldSuggestion<string>; // YYYY-MM-DD
  invoiceNumber: OcrFieldSuggestion<string>;
  totalAmountPaise: OcrFieldSuggestion<number>;
  subtotalPaise?: OcrFieldSuggestion<number>;
  discountPaise?: OcrFieldSuggestion<number>;
  taxAmountPaise: OcrFieldSuggestion<number>;
  cgstPaise?: OcrFieldSuggestion<number>;
  sgstPaise?: OcrFieldSuggestion<number>;
  igstPaise?: OcrFieldSuggestion<number>;
  gstin: OcrFieldSuggestion<string>;
  paymentMethod?: OcrFieldSuggestion<PaymentMethod>;
  brand: OcrFieldSuggestion<string>;
  modelNumber: OcrFieldSuggestion<string>;
  serialNumber: OcrFieldSuggestion<string>;
  warrantyMonths?: OcrFieldSuggestion<number>;
  warrantyExpiryDate?: OcrFieldSuggestion<string>;
  returnWindowDays?: OcrFieldSuggestion<number>;
  serviceContact?: OcrFieldSuggestion<string>;
  registrationRef?: OcrFieldSuggestion<string>;
  lineItems: OcrLineItemSuggestion[];
  warnings: string[];
}

export interface ProductDraft {
  tempId: string;
  existingId?: string;
  name: string;
  brand: string;
  modelNumber: string;
  serialNumber: string;
  categoryId: string;
  quantity: number;
  unitPriceRupees: string;
  warrantyType: WarrantyType;
  warrantyDurationValue: string;
  warrantyDurationUnit: WarrantyDurationUnit;
  warrantyProvider: string;
  customExpiryDate: string;
  extendedDurationValue: string;
  extendedDurationUnit: WarrantyDurationUnit;
  extendedProvider: string;
  returnWindowDays: string;
  serviceCentreContact: string;
  remindersEnabled: boolean;
  notes: string;
}

export interface BillDraft {
  id?: string;
  merchantName: string;
  merchantAddress: string;
  merchantContact: string;
  invoiceNumber: string;
  gstin: string;
  purchaseDate: string; // YYYY-MM-DD
  totalAmountRupees: string;
  taxAmountRupees: string;
  paymentMethod: PaymentMethod;
  notes: string;
  isFavourite: boolean;
  attachments: AttachmentMetadata[];
  products: ProductDraft[];
  savedAt: string;
}

export type BillFilterWarranty =
  | 'all'
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'lifetime'
  | 'none';

export type BillSortOption =
  | 'recent'
  | 'oldest'
  | 'amount_high'
  | 'amount_low'
  | 'warranty_nearest'
  | 'alphabetical';

export interface BillFilterCriteria {
  query: string;
  warrantyStatus: BillFilterWarranty;
  categoryId: string | null;
  favouriteOnly: boolean;
  includeArchived: boolean;
  dateFrom: string | null;
  dateTo: string | null;
  minAmountPaise: number | null;
  maxAmountPaise: number | null;
  sortBy: BillSortOption;
}
