import React from 'react';
import { render } from '@testing-library/react-native';
import { BillCard } from '@/components/BillCard';
import { WarrantyProgressBar } from '@/components/WarrantyProgressBar';
import { DEFAULT_CATEGORIES } from '@/constants/categories';
import { evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { ThemeProvider } from '@/theme/ThemeProvider';
import { Bill, Product, SCHEMA_VERSION } from '@/types/models';

describe('UI Component Rendering Integration', () => {
  it('renders BillCard with Indian currency, DD/MM/YYYY date, and warranty badge', async () => {
    const bill: Bill = {
      id: 'b1',
      ownerUid: 'u1',
      merchantName: 'Croma Digital',
      purchaseDate: '2026-12-14',
      totalAmountPaise: 12500000,
      paymentMethod: 'upi',
      attachments: [],
      productIds: ['p1'],
      primaryCategoryId: 'mobile_phones',
      isFavourite: true,
      isArchived: false,
      isDeleted: false,
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
      schemaVersion: SCHEMA_VERSION,
    };

    const product: Product = {
      id: 'p1',
      ownerUid: 'u1',
      billId: 'b1',
      name: 'Samsung Galaxy Smartphone',
      categoryId: 'mobile_phones',
      quantity: 1,
      unitPricePaise: 12500000,
      purchaseDate: '2026-12-14',
      warranty: {
        type: 'manufacturer',
        durationValue: 12,
        durationUnit: 'months',
        computedExpiryDate: '2027-12-14',
      },
      remindersEnabled: true,
      isArchived: false,
      isDeleted: false,
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
      schemaVersion: SCHEMA_VERSION,
    };

    const wEval = evaluateWarranty('2026-12-14', product.warranty, '2026-12-14', 30);

    const { getByText } = await render(
      <ThemeProvider>
        <BillCard
          bill={bill}
          products={[product]}
          category={DEFAULT_CATEGORIES[1]!}
          warrantySummary={wEval}
          onPress={jest.fn()}
        />
      </ThemeProvider>
    );

    expect(getByText('Croma Digital')).toBeTruthy();
    expect(getByText('Samsung Galaxy Smartphone')).toBeTruthy();
    expect(getByText('₹1,25,000')).toBeTruthy();
    expect(getByText('14/12/2026')).toBeTruthy();
    expect(getByText('Active • 12 mos')).toBeTruthy();
  });

  it('renders WarrantyProgressBar with remaining days text', async () => {
    const { getByText } = await render(
      <ThemeProvider>
        <WarrantyProgressBar
          status="active"
          progressRatio={0.25}
          remainingLabel="365 days left"
        />
      </ThemeProvider>
    );
    expect(getByText('Warranty timeline')).toBeTruthy();
    expect(getByText('365 days left')).toBeTruthy();
  });
});
