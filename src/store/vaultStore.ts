import { create } from 'zustand';
import NetInfo from '@react-native-community/netinfo';
import {
  AttachmentMetadata,
  Bill,
  BillDraft,
  Category,
  Claim,
  ClaimStatus,
  ClaimTimelineEvent,
  Product,
  ProductDraft,
  SCHEMA_VERSION,
  SyncState,
} from '@/types/models';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import {
  permanentlyDeleteBillCascade,
  permanentlyDeleteClaimCascade,
  saveBillWithProductsBatch,
  saveClaimWithTimeline,
  saveCustomCategory,
  subscribeToUserCollections,
  updateBillFlagsBatch,
} from '@/services/firebase/firestoreService';
import {
  computeReturnDeadline,
  computeWarrantyExpiry,
} from '@/features/warranties/warrantyEngine';
import {
  generateId,
  normalizeToCalendarDate,
  paiseToRupeesString,
  rupeesToPaise,
} from '@/utils/formatters';
import { deleteLocalAttachment } from '@/services/storage/attachmentService';
import { useSettingsStore } from './settingsStore';

interface VaultState {
  bills: Bill[];
  products: Product[];
  claims: Claim[];
  customCategories: Category[];
  syncState: SyncState;
  isOnline: boolean;
  loading: boolean;
  error: string | null;
  activeDraft: BillDraft | null;
  setActiveDraft: (draft: BillDraft | null) => void;
  startSync: (uid: string) => () => void;
  clearOnLogout: () => void;
  getAllCategories: () => Category[];
  saveBillFromDraft: (uid: string, draft: BillDraft) => Promise<{ bill: Bill; products: Product[] }>;
  duplicateBill: (uid: string, sourceBillId: string) => Promise<Bill>;
  toggleFavourite: (uid: string, billId: string) => Promise<void>;
  setArchived: (uid: string, billId: string, archived: boolean) => Promise<void>;
  softDeleteBill: (uid: string, billId: string) => Promise<void>;
  restoreBill: (uid: string, billId: string) => Promise<void>;
  permanentlyDeleteBill: (uid: string, billId: string) => Promise<void>;
  addCustomCategory: (uid: string, name: string, icon: string, color: string) => Promise<Category>;
  createClaim: (
    uid: string,
    input: {
      billId: string;
      productId: string;
      problemTitle: string;
      issueDescription: string;
      claimDate: string;
      contactDetails?: string;
      serviceCentreDetails?: string;
      complaintReferenceNumber?: string;
      expectedResolutionDate?: string | null;
      serviceCostRupees?: string;
      notes?: string;
      attachments?: AttachmentMetadata[];
      initialStatus?: ClaimStatus;
    }
  ) => Promise<Claim>;
  updateClaimStatus: (
    uid: string,
    claimId: string,
    status: ClaimStatus,
    eventTitle: string,
    description?: string
  ) => Promise<void>;
  deleteClaim: (uid: string, claimId: string) => Promise<void>;
}

function buildProductFromDraft(params: {
  uid: string;
  billId: string;
  purchaseDate: string;
  draft: ProductDraft;
  existing?: Product;
  now: string;
}): Product {
  const { uid, billId, purchaseDate, draft, existing, now } = params;
  const durationValue = Number.parseInt(draft.warrantyDurationValue || '0', 10) || 0;
  const extendedValue = Number.parseInt(draft.extendedDurationValue || '0', 10) || 0;
  const customExpiry = draft.customExpiryDate
    ? normalizeToCalendarDate(draft.customExpiryDate)
    : null;

  const warranty = {
    type: draft.warrantyType,
    durationValue,
    durationUnit: draft.warrantyDurationUnit,
    provider: draft.warrantyProvider.trim() || undefined,
    customExpiryDate: customExpiry,
    computedExpiryDate: null as string | null,
    extendedDurationValue: extendedValue > 0 ? extendedValue : undefined,
    extendedDurationUnit:
      extendedValue > 0 ? draft.extendedDurationUnit : undefined,
    extendedProvider: draft.extendedProvider.trim() || undefined,
    extendedExpiryDate: null as string | null,
    serviceCentreContact: draft.serviceCentreContact.trim() || undefined,
  };
  warranty.computedExpiryDate = computeWarrantyExpiry(purchaseDate, warranty);

  const returnDays = Number.parseInt(draft.returnWindowDays || '0', 10) || 0;
  const returnDeadlineDate = computeReturnDeadline(purchaseDate, returnDays);

  return {
    id: existing?.id ?? draft.existingId ?? generateId(),
    ownerUid: uid,
    billId,
    name: draft.name.trim(),
    brand: draft.brand.trim() || undefined,
    modelNumber: draft.modelNumber.trim() || undefined,
    serialNumber: draft.serialNumber.trim() || undefined,
    categoryId: draft.categoryId || 'other',
    quantity: Math.max(1, Math.trunc(draft.quantity || 1)),
    unitPricePaise: rupeesToPaise(draft.unitPriceRupees),
    purchaseDate,
    warranty,
    returnWindowDays: returnDays > 0 ? returnDays : undefined,
    returnDeadlineDate,
    remindersEnabled: draft.remindersEnabled,
    notes: draft.notes.trim() || undefined,
    isArchived: existing?.isArchived ?? false,
    isDeleted: false,
    deletedAt: null,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    schemaVersion: SCHEMA_VERSION,
  };
}

export function billToDraft(bill: Bill, products: Product[]): BillDraft {
  return {
    id: bill.id,
    merchantName: bill.merchantName,
    merchantAddress: bill.merchantAddress ?? '',
    merchantContact: bill.merchantContact ?? '',
    invoiceNumber: bill.invoiceNumber ?? '',
    gstin: bill.gstin ?? '',
    purchaseDate: bill.purchaseDate,
    totalAmountRupees: paiseToRupeesString(bill.totalAmountPaise),
    taxAmountRupees: paiseToRupeesString(bill.taxAmountPaise),
    paymentMethod: bill.paymentMethod,
    notes: bill.notes ?? '',
    isFavourite: bill.isFavourite,
    attachments: [...bill.attachments],
    products: products.map((p) => ({
      tempId: p.id,
      existingId: p.id,
      name: p.name,
      brand: p.brand ?? '',
      modelNumber: p.modelNumber ?? '',
      serialNumber: p.serialNumber ?? '',
      categoryId: p.categoryId,
      quantity: p.quantity,
      unitPriceRupees: paiseToRupeesString(p.unitPricePaise),
      warrantyType: p.warranty.type,
      warrantyDurationValue: String(p.warranty.durationValue || 0),
      warrantyDurationUnit: p.warranty.durationUnit,
      warrantyProvider: p.warranty.provider ?? '',
      customExpiryDate: p.warranty.customExpiryDate ?? '',
      extendedDurationValue: p.warranty.extendedDurationValue
        ? String(p.warranty.extendedDurationValue)
        : '',
      extendedDurationUnit: p.warranty.extendedDurationUnit ?? 'none',
      extendedProvider: p.warranty.extendedProvider ?? '',
      returnWindowDays: p.returnWindowDays ? String(p.returnWindowDays) : '',
      serviceCentreContact: p.warranty.serviceCentreContact ?? '',
      remindersEnabled: p.remindersEnabled,
      notes: p.notes ?? '',
    })),
    savedAt: new Date().toISOString(),
  };
}

export const useVaultStore = create<VaultState>((set, get) => ({
  bills: [],
  products: [],
  claims: [],
  customCategories: [],
  syncState: 'synced',
  isOnline: true,
  loading: false,
  error: null,
  activeDraft: null,

  setActiveDraft: (activeDraft) => set({ activeDraft }),

  startSync: (uid) => {
    set({ loading: true, error: null });

    const unsubNet = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected && state.isInternetReachable !== false);
      set((prev) => ({
        isOnline: online,
        syncState: !online ? 'offline' : prev.syncState === 'offline' ? 'synced' : prev.syncState,
      }));
    });

    const unsubFirestore = subscribeToUserCollections(uid, {
      onBills: (bills, syncState) => {
        set((prev) => ({
          bills,
          syncState: !prev.isOnline ? 'offline' : syncState,
          loading: false,
          error: null,
        }));
      },
      onProducts: (products) => set({ products }),
      onClaims: (claims) => set({ claims }),
      onCategories: (customCategories) => set({ customCategories }),
      onPreferences: (prefs) => {
        void useSettingsStore.getState().applyCloudPreferences(prefs);
      },
      onError: (err) => set({ loading: false, syncState: 'error', error: err.message }),
    });

    return () => {
      unsubNet();
      unsubFirestore();
    };
  },

  clearOnLogout: () => {
    set({
      bills: [],
      products: [],
      claims: [],
      customCategories: [],
      syncState: 'synced',
      loading: false,
      error: null,
      activeDraft: null,
    });
  },

  getAllCategories: () => [...DEFAULT_CATEGORIES, ...get().customCategories],

  saveBillFromDraft: async (uid, draft) => {
    const now = new Date().toISOString();
    const billId = draft.id ?? generateId();
    const existingBill = get().bills.find((b) => b.id === billId);
    const existingProducts = get().products.filter((p) => p.billId === billId && !p.isDeleted);

    const purchaseDate = normalizeToCalendarDate(draft.purchaseDate) ?? draft.purchaseDate;
    const productsToSave = draft.products
      .filter((p) => p.name.trim().length > 0)
      .map((pDraft) => {
        const existing = existingProducts.find((ep) => ep.id === pDraft.existingId);
        return buildProductFromDraft({
          uid,
          billId,
          purchaseDate,
          draft: pDraft,
          existing,
          now,
        });
      });

    const keptIds = new Set(productsToSave.map((p) => p.id));
    const removedIds = existingProducts
      .filter((ep) => !keptIds.has(ep.id))
      .map((ep) => ep.id);

    const totalAmountPaise = rupeesToPaise(draft.totalAmountRupees);
    const taxPaise = draft.taxAmountRupees.trim()
      ? rupeesToPaise(draft.taxAmountRupees)
      : undefined;

    const bill: Bill = {
      id: billId,
      ownerUid: uid,
      merchantName: draft.merchantName.trim(),
      merchantAddress: draft.merchantAddress.trim() || undefined,
      merchantContact: draft.merchantContact.trim() || undefined,
      invoiceNumber: draft.invoiceNumber.trim() || undefined,
      gstin: draft.gstin.trim().toUpperCase() || undefined,
      purchaseDate,
      totalAmountPaise,
      taxAmountPaise: taxPaise,
      paymentMethod: draft.paymentMethod,
      notes: draft.notes.trim() || undefined,
      attachments: draft.attachments,
      productIds: productsToSave.map((p) => p.id),
      primaryCategoryId: productsToSave[0]?.categoryId ?? 'other',
      isFavourite: draft.isFavourite,
      isArchived: existingBill?.isArchived ?? false,
      isDeleted: false,
      deletedAt: null,
      createdAt: existingBill?.createdAt ?? now,
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    };

    await saveBillWithProductsBatch(uid, bill, productsToSave, removedIds);
    return { bill, products: productsToSave };
  },

  duplicateBill: async (uid, sourceBillId) => {
    const sourceBill = get().bills.find((b) => b.id === sourceBillId);
    if (!sourceBill) throw new Error('Original bill not found.');
    const sourceProducts = get().products.filter(
      (p) => p.billId === sourceBillId && !p.isDeleted
    );
    const now = new Date().toISOString();
    const newBillId = generateId();

    const clonedProducts: Product[] = sourceProducts.map((p) => ({
      ...p,
      id: generateId(),
      billId: newBillId,
      createdAt: now,
      updatedAt: now,
    }));

    const clonedBill: Bill = {
      ...sourceBill,
      id: newBillId,
      invoiceNumber: sourceBill.invoiceNumber ? `${sourceBill.invoiceNumber}-COPY` : undefined,
      productIds: clonedProducts.map((p) => p.id),
      attachments: [], // Local attachments are not silently duplicated to avoid storage bloat
      isFavourite: false,
      isArchived: false,
      isDeleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await saveBillWithProductsBatch(uid, clonedBill, clonedProducts);
    return clonedBill;
  },

  toggleFavourite: async (uid, billId) => {
    const bill = get().bills.find((b) => b.id === billId);
    if (!bill) return;
    await updateBillFlagsBatch(uid, billId, bill.productIds, {
      isFavourite: !bill.isFavourite,
    });
  },

  setArchived: async (uid, billId, archived) => {
    const bill = get().bills.find((b) => b.id === billId);
    if (!bill) return;
    await updateBillFlagsBatch(uid, billId, bill.productIds, {
      isArchived: archived,
    });
  },

  softDeleteBill: async (uid, billId) => {
    const bill = get().bills.find((b) => b.id === billId);
    if (!bill) return;
    await updateBillFlagsBatch(uid, billId, bill.productIds, {
      isDeleted: true,
      deletedAt: new Date().toISOString(),
    });
  },

  restoreBill: async (uid, billId) => {
    const bill = get().bills.find((b) => b.id === billId);
    if (!bill) return;
    await updateBillFlagsBatch(uid, billId, bill.productIds, {
      isDeleted: false,
      deletedAt: null,
    });
  },

  permanentlyDeleteBill: async (uid, billId) => {
    const bill = get().bills.find((b) => b.id === billId);
    if (!bill) return;
    const relatedClaimIds = get()
      .claims.filter((c) => c.billId === billId)
      .map((c) => c.id);

    await permanentlyDeleteBillCascade(uid, billId, bill.productIds, relatedClaimIds);
    for (const att of bill.attachments) {
      deleteLocalAttachment(uid, att.fileName);
    }
  },

  addCustomCategory: async (uid, name, icon, color) => {
    const cat: Category = {
      id: `custom_${generateId().slice(0, 8)}`,
      ownerUid: uid,
      name: name.trim(),
      icon,
      color,
      isDefault: false,
      createdAt: new Date().toISOString(),
      schemaVersion: SCHEMA_VERSION,
    };
    await saveCustomCategory(uid, cat);
    return cat;
  },

  createClaim: async (uid, input) => {
    const bill = get().bills.find((b) => b.id === input.billId);
    const product = get().products.find((p) => p.id === input.productId);
    const now = new Date().toISOString();
    const claimId = generateId();
    const status = input.initialStatus ?? 'drafted';

    const claim: Claim = {
      id: claimId,
      ownerUid: uid,
      billId: input.billId,
      productId: input.productId,
      productNameSnapshot: product?.name ?? 'Product',
      merchantNameSnapshot: bill?.merchantName ?? 'Merchant',
      invoiceNumberSnapshot: bill?.invoiceNumber,
      problemTitle: input.problemTitle.trim(),
      issueDescription: input.issueDescription.trim(),
      claimDate: normalizeToCalendarDate(input.claimDate) ?? input.claimDate,
      contactDetails: input.contactDetails?.trim() || undefined,
      serviceCentreDetails: input.serviceCentreDetails?.trim() || undefined,
      complaintReferenceNumber: input.complaintReferenceNumber?.trim() || undefined,
      expectedResolutionDate: input.expectedResolutionDate
        ? normalizeToCalendarDate(input.expectedResolutionDate)
        : null,
      serviceCostPaise: input.serviceCostRupees
        ? rupeesToPaise(input.serviceCostRupees)
        : undefined,
      status,
      attachments: input.attachments ?? [],
      notes: input.notes?.trim() || undefined,
      isDeleted: false,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      schemaVersion: SCHEMA_VERSION,
    };

    const initialEvent: ClaimTimelineEvent = {
      id: generateId(),
      claimId,
      ownerUid: uid,
      status,
      title: `Claim ${status === 'sent' ? 'submitted' : 'created'}`,
      description: input.problemTitle.trim(),
      eventDate: now,
      createdAt: now,
      schemaVersion: SCHEMA_VERSION,
    };

    await saveClaimWithTimeline(uid, claim, initialEvent);
    return claim;
  },

  updateClaimStatus: async (uid, claimId, status, eventTitle, description) => {
    const existing = get().claims.find((c) => c.id === claimId);
    if (!existing) throw new Error('Claim not found.');
    const now = new Date().toISOString();

    const updated: Claim = {
      ...existing,
      status,
      updatedAt: now,
    };

    const event: ClaimTimelineEvent = {
      id: generateId(),
      claimId,
      ownerUid: uid,
      status,
      title: eventTitle.trim(),
      description: description?.trim() || undefined,
      eventDate: now,
      createdAt: now,
      schemaVersion: SCHEMA_VERSION,
    };

    await saveClaimWithTimeline(uid, updated, event);
  },

  deleteClaim: async (uid, claimId) => {
    await permanentlyDeleteClaimCascade(uid, claimId);
    set((state) => ({
      claims: state.claims.filter((c) => c.id !== claimId),
    }));
  },
}));
