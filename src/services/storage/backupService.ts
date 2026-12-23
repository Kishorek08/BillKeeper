import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import JSZip from 'jszip';
import {
  fetchClaimTimelineOnce,
  saveBillWithProductsBatch,
  saveClaimWithTimeline,
  saveCustomCategory,
} from '@/services/firebase/firestoreService';
import {
  getLocalAttachmentFile,
  readAttachmentAsBase64,
} from '@/services/storage/attachmentService';
import {
  BackupManifest,
  Bill,
  Category,
  Claim,
  ClaimTimelineEvent,
  Product,
  SCHEMA_VERSION,
} from '@/types/models';
import { AppError, logSafeError } from '@/utils/errors';

export interface BackupPayload {
  manifest: BackupManifest;
  bills: Bill[];
  products: Product[];
  claims: Claim[];
  timelineEvents: ClaimTimelineEvent[];
  customCategories: Category[];
}

const SAFE_ATTACHMENT_FILENAME_RE = /^[a-zA-Z0-9._-]+$/;

export function isSafeBackupAttachmentName(name: string): boolean {
  if (!name || name.length > 120) return false;
  if (name.includes('..') || name.includes('/') || name.includes('\\')) return false;
  return SAFE_ATTACHMENT_FILENAME_RE.test(name);
}

export function validateBackupManifestAndData(rawManifest: unknown, rawData: unknown): {
  manifest: BackupManifest;
  data: Omit<BackupPayload, 'manifest'>;
} {
  if (!rawManifest || typeof rawManifest !== 'object') {
    throw new AppError('BACKUP_INVALID', 'Backup manifest is missing or malformed.');
  }
  const m = rawManifest as Partial<BackupManifest>;
  if (m.app !== 'BillKeeper' || typeof m.formatVersion !== 'number' || m.formatVersion > 1) {
    throw new AppError('BACKUP_INVALID', 'Unsupported or unrecognized backup file format.');
  }
  if (typeof m.schemaVersion !== 'number' || m.schemaVersion < 1) {
    throw new AppError('BACKUP_INVALID', 'Backup schema version is invalid.');
  }

  if (!rawData || typeof rawData !== 'object') {
    throw new AppError('BACKUP_INVALID', 'Backup data payload is missing.');
  }
  const d = rawData as Partial<Omit<BackupPayload, 'manifest'>>;
  if (!Array.isArray(d.bills) || !Array.isArray(d.products) || !Array.isArray(d.claims)) {
    throw new AppError('BACKUP_INVALID', 'Backup records are incomplete or corrupted.');
  }

  for (const att of m.attachmentFiles ?? []) {
    if (!isSafeBackupAttachmentName(att.fileName) || att.archivePath.includes('..')) {
      throw new AppError('BACKUP_INVALID', 'Backup contains unsafe file path entries.');
    }
  }

  return {
    manifest: m as BackupManifest,
    data: {
      bills: d.bills,
      products: d.products,
      claims: d.claims,
      timelineEvents: Array.isArray(d.timelineEvents) ? d.timelineEvents : [],
      customCategories: Array.isArray(d.customCategories) ? d.customCategories : [],
    },
  };
}

export async function createLocalBackupArchive(params: {
  uid: string;
  bills: Bill[];
  products: Product[];
  claims: Claim[];
  customCategories: Category[];
}): Promise<string> {
  const { uid, bills, products, claims, customCategories } = params;

  try {
    const zip = new JSZip();
    const timelineEvents: ClaimTimelineEvent[] = [];
    for (const claim of claims) {
      const events = await fetchClaimTimelineOnce(uid, claim.id).catch(() => []);
      timelineEvents.push(...events);
    }

    const attachmentFiles: BackupManifest['attachmentFiles'] = [];
    const seenFiles = new Set<string>();

    for (const bill of bills) {
      for (const att of bill.attachments) {
        if (seenFiles.has(att.fileName) || !isSafeBackupAttachmentName(att.fileName)) {
          continue;
        }
        const b64 = await readAttachmentAsBase64(uid, att.fileName);
        if (b64) {
          seenFiles.add(att.fileName);
          const archivePath = `attachments/${att.fileName}`;
          zip.file(archivePath, b64, { base64: true });
          attachmentFiles.push({
            attachmentId: att.attachmentId,
            archivePath,
            fileName: att.fileName,
            mimeType: att.mimeType,
            sizeBytes: att.sizeBytes,
          });
        }
      }
    }

    const manifest: BackupManifest = {
      app: 'BillKeeper',
      formatVersion: 1,
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      ownerUid: uid,
      counts: {
        bills: bills.length,
        products: products.length,
        claims: claims.length,
        timelineEvents: timelineEvents.length,
        categories: customCategories.length,
        attachments: attachmentFiles.length,
      },
      attachmentFiles,
    };

    zip.file('manifest.json', JSON.stringify(manifest, null, 2));
    zip.file(
      'data.json',
      JSON.stringify({
        bills,
        products,
        claims,
        timelineEvents,
        customCategories,
      })
    );

    const zipBase64 = await zip.generateAsync({ type: 'base64' });
    const outFile = new File(Paths.cache, `billkeeper_backup_${Date.now()}.zip`);
    await outFile.write(zipBase64, { encoding: 'base64' });

    if (await Sharing.isAvailableAsync()) {
      await Sharing.shareAsync(outFile.uri, {
        mimeType: 'application/zip',
        dialogTitle: 'Save BillKeeper Local Backup',
      });
    }

    return outFile.uri;
  } catch (err) {
    logSafeError('createLocalBackupArchive', err);
    if (err instanceof AppError) throw err;
    throw new AppError('BACKUP_INVALID', 'Failed to create local backup archive.');
  }
}

export async function restoreFromBackupArchive(params: {
  uid: string;
  archiveUri: string;
}): Promise<{ restoredBills: number; restoredAttachments: number }> {
  const { uid, archiveUri } = params;

  try {
    const file = new File(archiveUri);
    if (archiveUri.startsWith('file://') && !file.exists) {
      throw new AppError('FILE_NOT_FOUND', 'Backup file could not be read.');
    }

    const bytes = await file.bytes();
    const zip = await JSZip.loadAsync(bytes);

    const manifestEntry = zip.file('manifest.json');
    const dataEntry = zip.file('data.json');
    if (!manifestEntry || !dataEntry) {
      throw new AppError('BACKUP_INVALID', 'Archive is missing required BillKeeper backup files.');
    }

    const rawManifest = JSON.parse(await manifestEntry.async('text'));
    const rawData = JSON.parse(await dataEntry.async('text'));
    const { manifest, data } = validateBackupManifestAndData(rawManifest, rawData);

    // Restore attachments safely into user-scoped folder
    let restoredAttachments = 0;
    for (const attMeta of manifest.attachmentFiles) {
      if (!isSafeBackupAttachmentName(attMeta.fileName)) continue;
      const entry = zip.file(`attachments/${attMeta.fileName}`);
      if (!entry) continue;
      const b64 = await entry.async('base64');
      const destFile = getLocalAttachmentFile(uid, attMeta.fileName);
      await destFile.write(b64, { encoding: 'base64' });
      restoredAttachments += 1;
    }

    for (const cat of data.customCategories) {
      await saveCustomCategory(uid, { ...cat, ownerUid: uid });
    }

    // Re-scope ownerUid to currently signed-in account and persist in batches
    const productsByBill = new Map<string, Product[]>();
    for (const p of data.products) {
      const scoped: Product = { ...p, ownerUid: uid };
      const arr = productsByBill.get(scoped.billId) ?? [];
      arr.push(scoped);
      productsByBill.set(scoped.billId, arr);
    }

    for (const bill of data.bills) {
      const scopedBill: Bill = { ...bill, ownerUid: uid };
      const prods = productsByBill.get(scopedBill.id) ?? [];
      await saveBillWithProductsBatch(uid, scopedBill, prods);
    }

    const timelineByClaim = new Map<string, ClaimTimelineEvent[]>();
    for (const ev of data.timelineEvents) {
      const arr = timelineByClaim.get(ev.claimId) ?? [];
      arr.push({ ...ev, ownerUid: uid });
      timelineByClaim.set(ev.claimId, arr);
    }

    for (const claim of data.claims) {
      const scopedClaim: Claim = { ...claim, ownerUid: uid };
      const events = timelineByClaim.get(scopedClaim.id) ?? [];
      if (events.length === 0) {
        await saveClaimWithTimeline(uid, scopedClaim);
      } else {
        for (const ev of events) {
          await saveClaimWithTimeline(uid, scopedClaim, ev);
        }
      }
    }

    return {
      restoredBills: data.bills.length,
      restoredAttachments,
    };
  } catch (err) {
    logSafeError('restoreFromBackupArchive', err);
    if (err instanceof AppError) throw err;
    throw new AppError(
      'BACKUP_INVALID',
      'Could not restore backup. Ensure you selected a valid BillKeeper .zip backup.'
    );
  }
}
