import AsyncStorage from '@react-native-async-storage/async-storage';
import { BillDraft, ProductDraft } from '@/types/models';
import { generateId, getTodayCalendarDate } from '@/utils/formatters';

function getDraftKey(uid: string): string {
  return `billkeeper:bill_draft:v1:${uid}`;
}

export function createEmptyProductDraft(): ProductDraft {
  return {
    tempId: generateId(),
    name: '',
    brand: '',
    modelNumber: '',
    serialNumber: '',
    categoryId: 'electronics',
    quantity: 1,
    unitPriceRupees: '',
    warrantyType: 'manufacturer',
    warrantyDurationValue: '12',
    warrantyDurationUnit: 'months',
    warrantyProvider: '',
    customExpiryDate: '',
    extendedDurationValue: '',
    extendedDurationUnit: 'none',
    extendedProvider: '',
    returnWindowDays: '7',
    serviceCentreContact: '',
    remindersEnabled: true,
    notes: '',
  };
}

export function createEmptyBillDraft(): BillDraft {
  return {
    merchantName: '',
    merchantAddress: '',
    merchantContact: '',
    invoiceNumber: '',
    gstin: '',
    purchaseDate: getTodayCalendarDate(),
    totalAmountRupees: '',
    taxAmountRupees: '',
    paymentMethod: 'upi',
    notes: '',
    isFavourite: false,
    attachments: [],
    products: [createEmptyProductDraft()],
    savedAt: new Date().toISOString(),
  };
}

/**
 * Returns true only if the draft contains actual user-entered or extracted content.
 * Prevents empty default forms ("Untitled merchant") from ever persisting as fake drafts.
 */
export function hasMeaningfulDraftContent(draft: BillDraft | null | undefined): boolean {
  if (!draft) return false;
  if (draft.attachments.length > 0) return true;

  const billTextFields = [
    draft.merchantName,
    draft.merchantAddress,
    draft.merchantContact,
    draft.invoiceNumber,
    draft.gstin,
    draft.totalAmountRupees,
    draft.taxAmountRupees,
    draft.notes,
  ];
  if (billTextFields.some((v) => v.trim().length > 0)) {
    return true;
  }

  return draft.products.some((p) =>
    [
      p.name,
      p.brand,
      p.modelNumber,
      p.serialNumber,
      p.unitPriceRupees,
      p.warrantyProvider,
      p.serviceCentreContact,
      p.notes,
    ].some((v) => v.trim().length > 0)
  );
}

export async function saveBillDraft(uid: string, draft: BillDraft): Promise<void> {
  if (!hasMeaningfulDraftContent(draft)) {
    await AsyncStorage.removeItem(getDraftKey(uid));
    return;
  }
  await AsyncStorage.setItem(
    getDraftKey(uid),
    JSON.stringify({ ...draft, savedAt: new Date().toISOString() })
  );
}

export async function loadBillDraft(uid: string): Promise<BillDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(getDraftKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BillDraft;
    if (!hasMeaningfulDraftContent(parsed)) {
      await AsyncStorage.removeItem(getDraftKey(uid));
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export async function clearBillDraft(uid: string): Promise<void> {
  await AsyncStorage.removeItem(getDraftKey(uid));
}
