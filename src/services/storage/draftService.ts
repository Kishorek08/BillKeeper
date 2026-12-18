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

export async function saveBillDraft(uid: string, draft: BillDraft): Promise<void> {
  await AsyncStorage.setItem(
    getDraftKey(uid),
    JSON.stringify({ ...draft, savedAt: new Date().toISOString() })
  );
}

export async function loadBillDraft(uid: string): Promise<BillDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(getDraftKey(uid));
    if (!raw) return null;
    return JSON.parse(raw) as BillDraft;
  } catch {
    return null;
  }
}

export async function clearBillDraft(uid: string): Promise<void> {
  await AsyncStorage.removeItem(getDraftKey(uid));
}
