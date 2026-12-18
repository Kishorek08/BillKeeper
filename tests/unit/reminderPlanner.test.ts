import { DEFAULT_PREFERENCES } from '@/constants/config';
import { planRemindersForProducts } from '@/services/notifications/reminderService';
import { Bill, Product, SCHEMA_VERSION } from '@/types/models';

function makeBill(overrides: Partial<Bill> = {}): Bill {
  return {
    id: 'bill-1',
    ownerUid: 'user-1',
    merchantName: 'Croma Retail',
    purchaseDate: '2026-12-01',
    totalAmountPaise: 5000000,
    paymentMethod: 'upi',
    attachments: [],
    productIds: ['prod-1'],
    primaryCategoryId: 'electronics',
    isFavourite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
    ...overrides,
  };
}

function makeProduct(overrides: Partial<Product> = {}): Product {
  return {
    id: 'prod-1',
    ownerUid: 'user-1',
    billId: 'bill-1',
    name: 'Samsung Galaxy Smartphone',
    categoryId: 'mobile_phones',
    quantity: 1,
    unitPricePaise: 5000000,
    purchaseDate: '2026-12-01',
    warranty: {
      type: 'manufacturer',
      durationValue: 12,
      durationUnit: 'months',
      computedExpiryDate: '2027-12-01',
    },
    returnWindowDays: 10,
    returnDeadlineDate: '2026-12-11',
    remindersEnabled: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    schemaVersion: SCHEMA_VERSION,
    ...overrides,
  };
}

describe('reminderService planner', () => {
  it('generates 30/7/1 warranty reminders and 2-day return reminder while filtering past dates', () => {
    const bills = [makeBill()];
    const products = [makeProduct()];
    // Current date is 2026-12-05 -> return reminder (2026-12-09) is future; warranty reminders (2027-11-01, 2027-11-24, 2027-11-30) are future
    const planned = planRemindersForProducts({
      bills,
      products,
      preferences: DEFAULT_PREFERENCES,
      now: new Date(2026, 11, 5, 8, 0, 0),
    });

    expect(planned).toHaveLength(4);
    expect(planned[0]!.kind).toBe('return');
    expect(planned.filter((p) => p.kind === 'warranty').map((p) => p.leadDays)).toEqual([30, 7, 1]);
  });

  it('skips reminders whose trigger date has already passed', () => {
    const bills = [makeBill()];
    const products = [
      makeProduct({
        warranty: {
          type: 'manufacturer',
          durationValue: 1,
          durationUnit: 'months',
          computedExpiryDate: '2026-12-10',
        },
        returnDeadlineDate: '2026-12-06',
      }),
    ];

    // Now is 2026-12-08: 30-day & 7-day warranty reminders + return reminder are in the past; only 1-day (2026-12-09) remains
    const planned = planRemindersForProducts({
      bills,
      products,
      preferences: DEFAULT_PREFERENCES,
      now: new Date(2026, 11, 8, 12, 0, 0),
    });

    expect(planned).toHaveLength(1);
    expect(planned[0]!.leadDays).toBe(1);
  });

  it('omits deleted, archived, or reminder-disabled products', () => {
    const bills = [makeBill()];
    const products = [
      makeProduct({ id: 'p-disabled', remindersEnabled: false }),
      makeProduct({ id: 'p-deleted', isDeleted: true }),
      makeProduct({ id: 'p-archived', isArchived: true }),
    ];

    const planned = planRemindersForProducts({
      bills,
      products,
      preferences: DEFAULT_PREFERENCES,
      now: new Date(2026, 11, 2, 8, 0, 0),
    });

    expect(planned).toHaveLength(0);
  });
});
