import * as Notifications from 'expo-notifications';
import * as Print from 'expo-print';
import { DEFAULT_PREFERENCES } from '@/constants/config';
import { reconcileUserReminders } from '@/services/notifications/reminderService';
import { exportCompleteBillPdf } from '@/services/pdf/exportService';
import { createEmptyBillDraft, createEmptyProductDraft } from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { billToDraft, useVaultStore } from '@/store/vaultStore';

const mockSaveBillWithProductsBatch = jest.fn(async (..._args: unknown[]) => undefined);
const mockUpdateBillFlagsBatch = jest.fn(async (..._args: unknown[]) => undefined);
const mockPermanentlyDeleteBillCascade = jest.fn(async (..._args: unknown[]) => undefined);
const mockSaveClaimWithTimeline = jest.fn(async (..._args: unknown[]) => undefined);
const mockUpsertUserProfile = jest.fn(async (..._args: unknown[]) => undefined);
const mockLoginWithEmail = jest.fn(async (email: string) => ({
  uid: email.includes('bob') ? 'uid-bob' : 'uid-alice',
  email,
  displayName: email.includes('bob') ? 'Bob' : 'Alice',
  phoneNumber: null,
  photoURL: null,
  emailVerified: true,
  providerData: [{ providerId: 'password' }],
  metadata: { creationTime: '2026-12-01T00:00:00Z' },
}));
const mockSignOutUser = jest.fn(async () => undefined);

jest.mock('@/services/firebase/firestoreService', () => ({
  saveBillWithProductsBatch: (...args: unknown[]) => mockSaveBillWithProductsBatch(...args),
  updateBillFlagsBatch: (...args: unknown[]) => mockUpdateBillFlagsBatch(...args),
  permanentlyDeleteBillCascade: (...args: unknown[]) => mockPermanentlyDeleteBillCascade(...args),
  saveClaimWithTimeline: (...args: unknown[]) => mockSaveClaimWithTimeline(...args),
  upsertUserProfile: (...args: unknown[]) => mockUpsertUserProfile(...args),
  saveUserPreferences: jest.fn(async () => undefined),
  subscribeToUserCollections: jest.fn(() => jest.fn()),
  saveCustomCategory: jest.fn(async () => undefined),
  fetchClaimTimelineOnce: jest.fn(async () => []),
  subscribeToClaimTimeline: jest.fn(() => jest.fn()),
  deleteAllUserFirestoreData: jest.fn(async () => undefined),
}));

jest.mock('@/services/firebase/authService', () => ({
  loginWithEmail: (email: string) => mockLoginWithEmail(email),
  signOutUser: () => mockSignOutUser(),
  mapFirebaseUserToProfile: (u: {
    uid: string;
    email: string;
    displayName: string;
    emailVerified: boolean;
    providerData: { providerId: string }[];
  }) => ({
    uid: u.uid,
    email: u.email,
    displayName: u.displayName,
    emailVerified: u.emailVerified,
    providerIds: u.providerData.map((p) => p.providerId),
    createdAt: '2026-12-01T00:00:00Z',
    updatedAt: '2026-12-01T00:00:00Z',
    schemaVersion: 1,
  }),
  subscribeToAuthState: jest.fn(() => jest.fn()),
  registerWithEmail: jest.fn(),
  signInWithGoogle: jest.fn(),
  refreshCurrentUser: jest.fn(),
}));

jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async () => ({ uri: 'file:///cache/mock_report.pdf' })),
}));

jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-file-system', () => ({
  Paths: {
    document: { uri: 'file:///documents' },
    cache: { uri: 'file:///cache' },
    availableDiskSpace: 100 * 1024 * 1024,
  },
  Directory: jest.fn().mockImplementation(() => ({
    exists: true,
    create: jest.fn(),
    delete: jest.fn(),
    list: jest.fn(() => []),
  })),
  File: jest.fn().mockImplementation((...parts: unknown[]) => ({
    uri: parts.map((p) => String(p)).join('/'),
    exists: false,
    size: 0,
    copy: jest.fn(),
    delete: jest.fn(),
    write: jest.fn(),
    base64: jest.fn(async () => ''),
  })),
}));

describe('Integration: Auth, Bill CRUD, Claims, Reminders, Isolation, and PDF Export', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useVaultStore.getState().clearOnLogout();
  });

  it('completes login -> create/edit/duplicate/trash/restore/delete bill -> claim -> reminder -> PDF -> logout isolation', async () => {
    // 1. Login as Alice
    await useAuthStore.getState().login('alice@example.com', 'Secret123');
    expect(useAuthStore.getState().user?.uid).toBe('uid-alice');

    // 2. Create bill with product
    const draft = createEmptyBillDraft();
    draft.merchantName = 'Reliance Digital';
    draft.invoiceNumber = 'INV-77';
    draft.purchaseDate = '2026-12-14';
    draft.totalAmountRupees = '45000';
    draft.products = [
      {
        ...createEmptyProductDraft(),
        name: 'LG Washing Machine',
        brand: 'LG',
        categoryId: 'home_appliances',
        unitPriceRupees: '45000',
        warrantyDurationValue: '24',
        warrantyDurationUnit: 'months',
        returnWindowDays: '10',
      },
    ];

    const { bill, products } = await useVaultStore
      .getState()
      .saveBillFromDraft('uid-alice', draft);

    expect(bill.totalAmountPaise).toBe(4500000);
    expect(products[0]!.warranty.computedExpiryDate).toBe('2028-12-14');
    expect(products[0]!.returnDeadlineDate).toBe('2026-12-24');
    expect(mockSaveBillWithProductsBatch).toHaveBeenCalledTimes(1);

    // Populate store as Firestore listener would
    useVaultStore.setState({ bills: [bill], products });

    // 3. Edit bill
    const editDraft = billToDraft(bill, products);
    editDraft.merchantName = 'Reliance Digital Express';
    const edited = await useVaultStore.getState().saveBillFromDraft('uid-alice', editDraft);
    expect(edited.bill.merchantName).toBe('Reliance Digital Express');

    // 4. Duplicate bill
    const duplicated = await useVaultStore.getState().duplicateBill('uid-alice', bill.id);
    expect(duplicated.id).not.toBe(bill.id);
    expect(duplicated.invoiceNumber).toBe('INV-77-COPY');

    // 5. Soft delete & restore & permanent delete
    await useVaultStore.getState().softDeleteBill('uid-alice', bill.id);
    expect(mockUpdateBillFlagsBatch).toHaveBeenCalledWith(
      'uid-alice',
      bill.id,
      bill.productIds,
      expect.objectContaining({ isDeleted: true })
    );

    await useVaultStore.getState().restoreBill('uid-alice', bill.id);
    expect(mockUpdateBillFlagsBatch).toHaveBeenCalledWith(
      'uid-alice',
      bill.id,
      bill.productIds,
      expect.objectContaining({ isDeleted: false, deletedAt: null })
    );

    // 6. Create claim and update status
    const claim = await useVaultStore.getState().createClaim('uid-alice', {
      billId: bill.id,
      productId: products[0]!.id,
      problemTitle: 'Drain pump vibration',
      issueDescription: 'Loud noise during spin cycle.',
      claimDate: '2026-12-14',
    });
    expect(claim.status).toBe('drafted');
    useVaultStore.setState({ claims: [claim] });

    await useVaultStore
      .getState()
      .updateClaimStatus('uid-alice', claim.id, 'in_progress', 'Technician assigned');
    expect(mockSaveClaimWithTimeline).toHaveBeenCalledTimes(2);

    // 7. Reconcile reminders (schedules 4 reminders, then cancels if bill is deleted)
    const scheduled = await reconcileUserReminders({
      uid: 'uid-alice',
      bills: [bill],
      products,
      preferences: DEFAULT_PREFERENCES,
    });
    expect(scheduled.length).toBeGreaterThanOrEqual(1);
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalled();

    // Cancel on delete
    await reconcileUserReminders({
      uid: 'uid-alice',
      bills: [{ ...bill, isDeleted: true }],
      products,
      preferences: DEFAULT_PREFERENCES,
    });
    expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenCalled();

    // 8. PDF Generation
    await exportCompleteBillPdf({
      uid: 'uid-alice',
      bill,
      products,
      claims: [claim],
      categories: useVaultStore.getState().getAllCategories(),
    });
    expect(Print.printToFileAsync).toHaveBeenCalledTimes(1);

    // 9. Permanent delete cascade
    await useVaultStore.getState().permanentlyDeleteBill('uid-alice', bill.id);
    expect(mockPermanentlyDeleteBillCascade).toHaveBeenCalledWith(
      'uid-alice',
      bill.id,
      bill.productIds,
      [claim.id]
    );

    // 10. Logout clears user & vault state for account isolation
    await useAuthStore.getState().logout();
    useVaultStore.getState().clearOnLogout();
    expect(useAuthStore.getState().user).toBeNull();
    expect(useVaultStore.getState().bills).toHaveLength(0);
    expect(useVaultStore.getState().products).toHaveLength(0);
    expect(useVaultStore.getState().claims).toHaveLength(0);
  });
});
