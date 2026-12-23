import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  writeBatch,
  type Unsubscribe,
} from '@react-native-firebase/firestore';
import {
  Bill,
  Category,
  Claim,
  ClaimTimelineEvent,
  Product,
  SyncState,
  UserPreferences,
  UserProfile,
} from '@/types/models';
import { logSafeError, toAppError } from '@/utils/errors';
import { getFirebaseFirestore } from './config';

function userDocRef(uid: string) {
  return doc(getFirebaseFirestore(), 'users', uid);
}

function billsColRef(uid: string) {
  return collection(getFirebaseFirestore(), 'users', uid, 'bills');
}

function productsColRef(uid: string) {
  return collection(getFirebaseFirestore(), 'users', uid, 'products');
}

function claimsColRef(uid: string) {
  return collection(getFirebaseFirestore(), 'users', uid, 'claims');
}

function claimTimelineColRef(uid: string, claimId: string) {
  return collection(getFirebaseFirestore(), 'users', uid, 'claims', claimId, 'timeline');
}

function categoriesColRef(uid: string) {
  return collection(getFirebaseFirestore(), 'users', uid, 'categories');
}

function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      if (value !== null && typeof value === 'object' && !Array.isArray(value)) {
        result[key] = stripUndefined(value as Record<string, unknown>);
      } else {
        result[key] = value;
      }
    }
  }
  return result as T;
}

export async function upsertUserProfile(
  profile: UserProfile,
  preferences?: UserPreferences
): Promise<void> {
  try {
    const payload = stripUndefined({
      ...profile,
      ...(preferences ? { preferences } : {}),
    });
    await setDoc(userDocRef(profile.uid), payload, { merge: true });
  } catch (err) {
    logSafeError('upsertUserProfile', err);
    throw toAppError(err, 'Failed to sync user profile.');
  }
}

export async function saveUserPreferences(uid: string, preferences: UserPreferences): Promise<void> {
  try {
    await setDoc(
      userDocRef(uid),
      stripUndefined({
        preferences,
        updatedAt: new Date().toISOString(),
      }),
      { merge: true }
    );
  } catch (err) {
    logSafeError('saveUserPreferences', err);
  }
}

export function subscribeToUserCollections(
  uid: string,
  callbacks: {
    onBills: (bills: Bill[], syncState: SyncState) => void;
    onProducts: (products: Product[]) => void;
    onClaims: (claims: Claim[]) => void;
    onCategories: (categories: Category[]) => void;
    onPreferences: (prefs: UserPreferences | null) => void;
    onError: (err: Error) => void;
  }
): () => void {
  const unsubscribers: Unsubscribe[] = [];

  try {
    const unsubUser = onSnapshot(
      userDocRef(uid),
      (snap) => {
        const data = snap.data() as { preferences?: UserPreferences } | undefined;
        callbacks.onPreferences(data?.preferences ?? null);
      },
      (err) => callbacks.onError(toAppError(err))
    );
    unsubscribers.push(unsubUser);

    const unsubBills = onSnapshot(
      query(billsColRef(uid), orderBy('purchaseDate', 'desc')),
      { includeMetadataChanges: true },
      (snapshot) => {
        const items = snapshot.docs.map((d) => d.data() as Bill);
        const state: SyncState = snapshot.metadata.hasPendingWrites
          ? 'pending'
          : snapshot.metadata.fromCache
            ? 'offline'
            : 'synced';
        callbacks.onBills(items, state);
      },
      (err) => callbacks.onError(toAppError(err))
    );
    unsubscribers.push(unsubBills);

    const unsubProducts = onSnapshot(
      query(productsColRef(uid), orderBy('purchaseDate', 'desc')),
      (snapshot) => {
        callbacks.onProducts(snapshot.docs.map((d) => d.data() as Product));
      },
      (err) => callbacks.onError(toAppError(err))
    );
    unsubscribers.push(unsubProducts);

    const unsubClaims = onSnapshot(
      query(claimsColRef(uid), orderBy('claimDate', 'desc')),
      (snapshot) => {
        callbacks.onClaims(snapshot.docs.map((d) => d.data() as Claim));
      },
      (err) => callbacks.onError(toAppError(err))
    );
    unsubscribers.push(unsubClaims);

    const unsubCategories = onSnapshot(
      categoriesColRef(uid),
      (snapshot) => {
        callbacks.onCategories(snapshot.docs.map((d) => d.data() as Category));
      },
      (err) => callbacks.onError(toAppError(err))
    );
    unsubscribers.push(unsubCategories);
  } catch (err) {
    callbacks.onError(toAppError(err));
  }

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
}

export async function saveBillWithProductsBatch(
  uid: string,
  bill: Bill,
  products: Product[],
  removedProductIds: string[] = []
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const batch = writeBatch(db);
    batch.set(doc(billsColRef(uid), bill.id), stripUndefined(bill as unknown as Record<string, unknown>));

    for (const product of products) {
      batch.set(
        doc(productsColRef(uid), product.id),
        stripUndefined(product as unknown as Record<string, unknown>)
      );
    }

    const now = new Date().toISOString();
    for (const removedId of removedProductIds) {
      batch.set(
        doc(productsColRef(uid), removedId),
        { isDeleted: true, deletedAt: now, updatedAt: now },
        { merge: true }
      );
    }

    await batch.commit();
  } catch (err) {
    logSafeError('saveBillWithProductsBatch', err);
    throw toAppError(err, 'Failed to save bill.');
  }
}

export async function updateBillFlagsBatch(
  uid: string,
  billId: string,
  productIds: string[],
  updates: Partial<Pick<Bill, 'isFavourite' | 'isArchived' | 'isDeleted' | 'deletedAt'>>
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const batch = writeBatch(db);
    const now = new Date().toISOString();

    batch.set(
      doc(billsColRef(uid), billId),
      stripUndefined({ ...updates, updatedAt: now }),
      { merge: true }
    );

    if (updates.isArchived !== undefined || updates.isDeleted !== undefined) {
      for (const productId of productIds) {
        batch.set(
          doc(productsColRef(uid), productId),
          stripUndefined({
            ...(updates.isArchived !== undefined ? { isArchived: updates.isArchived } : {}),
            ...(updates.isDeleted !== undefined ? { isDeleted: updates.isDeleted } : {}),
            ...(updates.deletedAt !== undefined ? { deletedAt: updates.deletedAt } : {}),
            updatedAt: now,
          }),
          { merge: true }
        );
      }
    }

    await batch.commit();
  } catch (err) {
    logSafeError('updateBillFlagsBatch', err);
    throw toAppError(err, 'Failed to update bill status.');
  }
}

/**
 * Permanently deletes a bill, its associated products, and its claims + timeline events.
 * Documented deletion cascade:
 * - Deletes the bill document.
 * - Deletes all product documents referencing the bill.
 * - Soft-deletes or deletes claims referencing the bill along with their timeline subcollection.
 */
export async function permanentlyDeleteBillCascade(
  uid: string,
  billId: string,
  productIds: string[],
  claimIds: string[]
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const batch = writeBatch(db);
    batch.delete(doc(billsColRef(uid), billId));

    for (const productId of productIds) {
      batch.delete(doc(productsColRef(uid), productId));
    }

    for (const claimId of claimIds) {
      const timelineSnap = await getDocs(claimTimelineColRef(uid, claimId));
      timelineSnap.docs.forEach((evDoc) => batch.delete(evDoc.ref));
      batch.delete(doc(claimsColRef(uid), claimId));
    }

    await batch.commit();
  } catch (err) {
    logSafeError('permanentlyDeleteBillCascade', err);
    throw toAppError(err, 'Failed to permanently delete bill.');
  }
}

export async function saveClaimWithTimeline(
  uid: string,
  claim: Claim,
  event?: ClaimTimelineEvent
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const batch = writeBatch(db);
    batch.set(
      doc(claimsColRef(uid), claim.id),
      stripUndefined(claim as unknown as Record<string, unknown>),
      { merge: true }
    );
    if (event) {
      batch.set(
        doc(claimTimelineColRef(uid, claim.id), event.id),
        stripUndefined(event as unknown as Record<string, unknown>)
      );
    }
    await batch.commit();
  } catch (err) {
    logSafeError('saveClaimWithTimeline', err);
    throw toAppError(err, 'Failed to save service claim.');
  }
}

export async function permanentlyDeleteClaimCascade(
  uid: string,
  claimId: string
): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const batch = writeBatch(db);
    const timelineSnap = await getDocs(claimTimelineColRef(uid, claimId));
    timelineSnap.docs.forEach((evDoc) => batch.delete(evDoc.ref));
    batch.delete(doc(claimsColRef(uid), claimId));
    await batch.commit();
  } catch (err) {
    logSafeError('permanentlyDeleteClaimCascade', err);
    throw toAppError(err, 'Failed to delete service claim.');
  }
}

export function subscribeToClaimTimeline(
  uid: string,
  claimId: string,
  onEvents: (events: ClaimTimelineEvent[]) => void
): Unsubscribe {
  return onSnapshot(
    query(claimTimelineColRef(uid, claimId), orderBy('eventDate', 'desc')),
    (snapshot) => {
      onEvents(snapshot.docs.map((d) => d.data() as ClaimTimelineEvent));
    },
    (err) => logSafeError('subscribeToClaimTimeline', err)
  );
}

export async function fetchClaimTimelineOnce(
  uid: string,
  claimId: string
): Promise<ClaimTimelineEvent[]> {
  const snapshot = await getDocs(
    query(claimTimelineColRef(uid, claimId), orderBy('eventDate', 'desc'))
  );
  return snapshot.docs.map((d) => d.data() as ClaimTimelineEvent);
}

export async function saveCustomCategory(uid: string, category: Category): Promise<void> {
  try {
    await setDoc(
      doc(categoriesColRef(uid), category.id),
      stripUndefined(category as unknown as Record<string, unknown>)
    );
  } catch (err) {
    logSafeError('saveCustomCategory', err);
    throw toAppError(err, 'Failed to save category.');
  }
}

export async function deleteAllUserFirestoreData(uid: string): Promise<void> {
  try {
    const db = getFirebaseFirestore();
    const claimsSnap = await getDocs(claimsColRef(uid));
    for (const claimDoc of claimsSnap.docs) {
      const timelineSnap = await getDocs(claimTimelineColRef(uid, claimDoc.id));
      const tBatch = writeBatch(db);
      timelineSnap.docs.forEach((d) => tBatch.delete(d.ref));
      tBatch.delete(claimDoc.ref);
      await tBatch.commit();
    }

    for (const colRef of [billsColRef(uid), productsColRef(uid), categoriesColRef(uid)]) {
      const snap = await getDocs(colRef);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    }

    const rootBatch = writeBatch(db);
    rootBatch.delete(userDocRef(uid));
    await rootBatch.commit();
  } catch (err) {
    logSafeError('deleteAllUserFirestoreData', err);
    throw toAppError(err, 'Failed to remove cloud records.');
  }
}
