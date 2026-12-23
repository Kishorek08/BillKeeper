import fs from 'node:fs';
import path from 'node:path';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';

const PROJECT_ID = 'billkeeper-security-test';

let testEnv: RulesTestEnvironment | null = null;

function validBill(uid: string, billId: string) {
  return {
    id: billId,
    ownerUid: uid,
    merchantName: 'Croma Retail',
    purchaseDate: '2026-12-14',
    totalAmountPaise: 1250000,
    paymentMethod: 'upi',
    attachments: [],
    productIds: ['prod-1'],
    primaryCategoryId: 'electronics',
    isFavourite: false,
    isArchived: false,
    isDeleted: false,
    createdAt: '2026-12-14T10:00:00.000Z',
    updatedAt: '2026-12-14T10:00:00.000Z',
    schemaVersion: 1,
  };
}

describe('Firestore Security Rules (Firebase Emulator Suite)', () => {
  beforeAll(async () => {
    delete process.env.FIREBASE_EMULATOR_HUB;
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules,
        host: '127.0.0.1',
        port: 8080,
      },
    });
  });

  afterEach(async () => {
    await testEnv?.clearFirestore();
  });

  afterAll(async () => {
    await testEnv?.cleanup();
  });

  it('denies all unauthenticated reads and writes', async () => {
    if (!testEnv) throw new Error('Test env not initialized');
    const unauthDb = testEnv.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(unauthDb, 'users/alice/bills/b1')));
    await assertFails(setDoc(doc(unauthDb, 'users/alice/bills/b1'), validBill('alice', 'b1')));
  });

  it('allows owner to create/read valid bill and prevents cross-user access', async () => {
    if (!testEnv) throw new Error('Test env not initialized');
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const bobDb = testEnv.authenticatedContext('bob').firestore();

    await assertSucceeds(setDoc(doc(aliceDb, 'users/alice/bills/b1'), validBill('alice', 'b1')));
    await assertSucceeds(getDoc(doc(aliceDb, 'users/alice/bills/b1')));

    // Bob cannot read or modify Alice's bill
    await assertFails(getDoc(doc(bobDb, 'users/alice/bills/b1')));
    await assertFails(updateDoc(doc(bobDb, 'users/alice/bills/b1'), { merchantName: 'Hacked' }));
    await assertFails(setDoc(doc(bobDb, 'users/alice/bills/b2'), validBill('alice', 'b2')));
  });

  it('rejects malformed documents (negative paise, bad date, mismatched ownerUid)', async () => {
    if (!testEnv) throw new Error('Test env not initialized');
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    await assertFails(
      setDoc(doc(aliceDb, 'users/alice/bills/bad-amount'), {
        ...validBill('alice', 'bad-amount'),
        totalAmountPaise: -500,
      })
    );

    await assertFails(
      setDoc(doc(aliceDb, 'users/alice/bills/bad-date'), {
        ...validBill('alice', 'bad-date'),
        purchaseDate: '14/12/2026',
      })
    );

    await assertFails(
      setDoc(doc(aliceDb, 'users/alice/bills/bad-owner'), {
        ...validBill('bob', 'bad-owner'),
      })
    );
  });
});
