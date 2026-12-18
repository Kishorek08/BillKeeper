import { DEFAULT_CATEGORIES } from '@/constants/categories';
import {
  DEFAULT_BILL_FILTERS,
  filterAndSortBills,
  findDuplicateBillCandidate,
} from '@/features/bills/billFilters';
import { Bill, Product, SCHEMA_VERSION } from '@/types/models';
import { formatDateIN, formatINR, rupeesToPaise } from '@/utils/formatters';

const bills: Bill[] = [
  {
    id: 'b1',
    ownerUid: 'u1',
    merchantName: 'Reliance Digital',
    invoiceNumber: 'RD-101',
    purchaseDate: '2026-12-01',
    totalAmountPaise: 12500000,
    paymentMethod: 'credit_card',
    attachments: [],
    productIds: ['p1'],
    primaryCategoryId: 'computers',
    isFavourite: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'b2',
    ownerUid: 'u1',
    merchantName: 'Amazon India',
    invoiceNumber: 'AMZ-202',
    purchaseDate: '2025-01-10',
    totalAmountPaise: 249900,
    paymentMethod: 'upi',
    attachments: [],
    productIds: ['p2'],
    primaryCategoryId: 'kitchen_appliances',
    isFavourite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: '2025-01-10T10:00:00Z',
    updatedAt: '2025-01-10T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

const products: Product[] = [
  {
    id: 'p1',
    ownerUid: 'u1',
    billId: 'b1',
    name: 'MacBook Pro M4',
    brand: 'Apple',
    serialNumber: 'C02XYZ99',
    categoryId: 'computers',
    quantity: 1,
    unitPricePaise: 12500000,
    purchaseDate: '2026-12-01',
    warranty: {
      type: 'manufacturer',
      durationValue: 1,
      durationUnit: 'years',
      computedExpiryDate: '2027-12-01',
    },
    remindersEnabled: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'p2',
    ownerUid: 'u1',
    billId: 'b2',
    name: 'Prestige Induction Cooktop',
    brand: 'Prestige',
    serialNumber: 'PR9988',
    categoryId: 'kitchen_appliances',
    quantity: 1,
    unitPricePaise: 249900,
    purchaseDate: '2025-01-10',
    warranty: {
      type: 'manufacturer',
      durationValue: 1,
      durationUnit: 'years',
      computedExpiryDate: '2026-01-10',
    },
    remindersEnabled: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2025-01-10T10:00:00Z',
    updatedAt: '2025-01-10T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

describe('formatters and billFilters', () => {
  it('formats Indian currency in en-IN grouping and DD/MM/YYYY dates', () => {
    expect(formatINR(12500000)).toBe('₹1,25,000');
    expect(formatINR(249950)).toBe('₹2,499.50');
    expect(rupeesToPaise('₹1,25,000')).toBe(12500000);
    expect(formatDateIN('2026-12-14')).toBe('14/12/2026');
  });

  it('searches across serial number, brand, merchant, and invoice number', () => {
    const bySerial = filterAndSortBills(
      bills,
      products,
      DEFAULT_CATEGORIES,
      { ...DEFAULT_BILL_FILTERS, query: 'C02XYZ99' },
      { referenceDate: '2026-12-14' }
    );
    expect(bySerial).toHaveLength(1);
    expect(bySerial[0]!.bill.id).toBe('b1');

    const byExpired = filterAndSortBills(
      bills,
      products,
      DEFAULT_CATEGORIES,
      { ...DEFAULT_BILL_FILTERS, warrantyStatus: 'expired' },
      { referenceDate: '2026-12-14' }
    );
    expect(byExpired).toHaveLength(1);
    expect(byExpired[0]!.bill.id).toBe('b2');
  });

  it('sorts by amount_low and detects duplicate bills', () => {
    const sorted = filterAndSortBills(
      bills,
      products,
      DEFAULT_CATEGORIES,
      { ...DEFAULT_BILL_FILTERS, sortBy: 'amount_low' },
      { referenceDate: '2026-12-14' }
    );
    expect(sorted.map((s) => s.bill.id)).toEqual(['b2', 'b1']);

    const dup = findDuplicateBillCandidate(
      bills,
      'Reliance Digital',
      'RD-101',
      '2026-12-01',
      12500000
    );
    expect(dup?.id).toBe('b1');
  });
});
