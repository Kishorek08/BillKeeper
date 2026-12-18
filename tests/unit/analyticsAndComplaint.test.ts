import { DEFAULT_CATEGORIES } from '@/constants/categories';
import {
  computeAnalyticsSnapshot,
  resolveRangeBounds,
} from '@/features/analytics/analyticsEngine';
import { generateComplaintText } from '@/features/claims/complaintGenerator';
import { buildPurchasesCsvString } from '@/services/pdf/exportService';
import { Bill, Claim, Product, SCHEMA_VERSION } from '@/types/models';

const sampleBills: Bill[] = [
  {
    id: 'b1',
    ownerUid: 'u1',
    merchantName: 'Croma',
    invoiceNumber: 'INV-10',
    purchaseDate: '2026-12-05',
    totalAmountPaise: 3000000, // ₹30,000 total bill (includes taxes/shipping)
    paymentMethod: 'upi',
    attachments: [],
    productIds: ['p1', 'p2'],
    primaryCategoryId: 'electronics',
    isFavourite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

const sampleProducts: Product[] = [
  {
    id: 'p1',
    ownerUid: 'u1',
    billId: 'b1',
    name: 'Monitor',
    categoryId: 'computers',
    quantity: 1,
    unitPricePaise: 2000000,
    purchaseDate: '2026-12-05',
    warranty: {
      type: 'manufacturer',
      durationValue: 3,
      durationUnit: 'years',
      computedExpiryDate: '2029-12-05',
    },
    remindersEnabled: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
  {
    id: 'p2',
    ownerUid: 'u1',
    billId: 'b1',
    name: 'Keyboard',
    categoryId: 'accessories',
    quantity: 1,
    unitPricePaise: 500000,
    purchaseDate: '2026-12-05',
    warranty: {
      type: 'manufacturer',
      durationValue: 1,
      durationUnit: 'years',
      computedExpiryDate: '2027-12-05',
    },
    remindersEnabled: true,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-05T10:00:00Z',
    updatedAt: '2026-12-05T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

const sampleClaims: Claim[] = [
  {
    id: 'c1',
    ownerUid: 'u1',
    billId: 'b1',
    productId: 'p1',
    productNameSnapshot: 'Monitor',
    merchantNameSnapshot: 'Croma',
    problemTitle: 'Dead pixel cluster',
    issueDescription: 'Visible dark pixels in center screen.',
    claimDate: '2026-12-10',
    status: 'in_progress',
    attachments: [],
    isDeleted: false,
    createdAt: '2026-12-10T10:00:00Z',
    updatedAt: '2026-12-10T10:00:00Z',
    schemaVersion: SCHEMA_VERSION,
  },
];

describe('analyticsEngine, complaintGenerator, and CSV export', () => {
  it('avoids double counting bill totals and product prices', () => {
    const snap = computeAnalyticsSnapshot({
      bills: sampleBills,
      products: sampleProducts,
      claims: sampleClaims,
      categories: DEFAULT_CATEGORIES,
      bounds: resolveRangeBounds('this_month', '2026-12-14'),
      referenceDate: '2026-12-14',
    });

    expect(snap.totalSpendingPaise).toBe(3000000);
    const allocatedSum = snap.categoryBreakdown.reduce((s, c) => s + c.amountPaise, 0);
    expect(allocatedSum).toBe(3000000);
    expect(snap.claimStats.open).toBe(1);
    expect(snap.warrantyBreakdown.active).toBe(2);
  });

  it('generates structured complaint messages with actual bill fields', () => {
    const msg = generateComplaintText({
      templateType: 'warranty_repair',
      customerName: 'Aarav Sharma',
      productName: 'Samsung Galaxy S26',
      merchantName: 'Croma',
      invoiceNumber: 'INV-10',
      purchaseDate: '2026-12-05',
      warrantyExpiryDate: '2027-12-05',
      purchaseAmountPaise: 3000000,
      issueDescription: 'Screen flickering intermittently',
      requestedResolution: 'Free warranty repair',
    });

    expect(msg.subject).toContain('Samsung Galaxy S26');
    expect(msg.body).toContain('INV-10');
    expect(msg.body).toContain('05/12/2026');
    expect(msg.body).toContain('Aarav Sharma');
  });

  it('builds properly escaped CSV output', () => {
    const csv = buildPurchasesCsvString({
      bills: sampleBills,
      products: sampleProducts,
      categories: DEFAULT_CATEGORIES,
    });
    expect(csv).toContain('Bill ID,Purchase Date,Merchant');
    expect(csv).toContain('Croma,INV-10');
    expect(csv).toContain('30000.00');
  });
});
