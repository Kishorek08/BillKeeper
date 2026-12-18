import { Directory, File, Paths } from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import {
  IMAGE_COMPRESSION_QUALITY,
  MAX_ATTACHMENT_SIZE_BYTES,
  MAX_IMAGE_WIDTH,
} from '@/constants/config';
import { AttachmentMetadata, LocalAttachment } from '@/types/models';
import { AppError, logSafeError } from '@/utils/errors';
import { generateId } from '@/utils/formatters';

function sanitizeSegment(segment: string): string {
  return segment.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function getUserAttachmentDirectory(uid: string): Directory {
  const rootDir = new Directory(Paths.document, 'billkeeper_attachments');
  if (!rootDir.exists) {
    rootDir.create({ intermediates: true, idempotent: true });
  }
  const userDir = new Directory(rootDir, sanitizeSegment(uid));
  if (!userDir.exists) {
    userDir.create({ intermediates: true, idempotent: true });
  }
  return userDir;
}

export function getLocalAttachmentFile(uid: string, fileName: string): File {
  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_');
  return new File(getUserAttachmentDirectory(uid), safeName);
}

export function resolveLocalAttachments(
  uid: string,
  attachments: AttachmentMetadata[]
): LocalAttachment[] {
  return attachments.map((meta) => {
    const file = getLocalAttachmentFile(uid, meta.fileName);
    return {
      ...meta,
      ownerUid: uid,
      localUri: file.uri,
      existsLocally: file.exists,
    };
  });
}

export async function processAndSaveImageAttachment(params: {
  uid: string;
  sourceUri: string;
  rotationDegrees?: number;
  crop?: { originX: number; originY: number; width: number; height: number };
  compress?: boolean;
}): Promise<LocalAttachment> {
  const { uid, sourceUri, rotationDegrees = 0, crop, compress = true } = params;

  try {
    const sourceFile = new File(sourceUri);
    if (!sourceFile.exists) {
      throw new AppError('FILE_NOT_FOUND', 'The selected image file could not be accessed.');
    }

    const availableBytes = Paths.availableDiskSpace;
    if (availableBytes > 0 && availableBytes < 5 * 1024 * 1024) {
      throw new AppError(
        'STORAGE_INSUFFICIENT',
        'Low device storage. Free up space before saving bill attachments.'
      );
    }

    const actions: ImageManipulator.Action[] = [];
    if (crop && crop.width > 10 && crop.height > 10) {
      actions.push({ crop });
    }
    if (rotationDegrees % 360 !== 0) {
      actions.push({ rotate: rotationDegrees });
    }
    if (compress) {
      actions.push({ resize: { width: MAX_IMAGE_WIDTH } });
    }

    const manipulated = await ImageManipulator.manipulateAsync(sourceUri, actions, {
      compress: compress ? IMAGE_COMPRESSION_QUALITY : 0.95,
      format: ImageManipulator.SaveFormat.JPEG,
    });

    const attachmentId = generateId();
    const fileName = `bill_${attachmentId}.jpg`;
    const destFile = getLocalAttachmentFile(uid, fileName);

    const tempResultFile = new File(manipulated.uri);
    if (!tempResultFile.exists) {
      throw new AppError('FILE_CORRUPTED', 'Processed image could not be read.');
    }

    tempResultFile.copy(destFile);
    const sizeBytes = destFile.size ?? 0;

    if (sizeBytes <= 0) {
      throw new AppError('FILE_CORRUPTED', 'Saved image appears empty or corrupted.');
    }
    if (sizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
      destFile.delete();
      throw new AppError('STORAGE_INSUFFICIENT', 'Image exceeds 20 MB attachment limit.');
    }

    return {
      attachmentId,
      fileName,
      mimeType: 'image/jpeg',
      sizeBytes,
      kind: 'image',
      createdAt: new Date().toISOString(),
      ownerUid: uid,
      localUri: destFile.uri,
      existsLocally: true,
    };
  } catch (err) {
    logSafeError('processAndSaveImageAttachment', err);
    if (err instanceof AppError) throw err;
    throw new AppError('FILE_CORRUPTED', 'Failed to process or store the bill image.');
  }
}

export async function savePdfAttachment(params: {
  uid: string;
  sourceUri: string;
  originalName?: string;
}): Promise<LocalAttachment> {
  const { uid, sourceUri } = params;
  try {
    const sourceFile = new File(sourceUri);
    if (!sourceFile.exists) {
      throw new AppError('FILE_NOT_FOUND', 'The selected PDF file could not be found.');
    }
    const sourceSize = sourceFile.size ?? 0;
    if (sourceSize <= 0) {
      throw new AppError('FILE_CORRUPTED', 'The selected PDF file is empty or unreadable.');
    }
    if (sourceSize > MAX_ATTACHMENT_SIZE_BYTES) {
      throw new AppError('STORAGE_INSUFFICIENT', 'PDF file exceeds the 20 MB limit.');
    }

    const attachmentId = generateId();
    const fileName = `invoice_${attachmentId}.pdf`;
    const destFile = getLocalAttachmentFile(uid, fileName);
    sourceFile.copy(destFile);

    // Quick PDF magic header verification (%PDF-)
    const headerBytes = await destFile.bytes();
    const prefix = String.fromCharCode(
      headerBytes[0] ?? 0,
      headerBytes[1] ?? 0,
      headerBytes[2] ?? 0,
      headerBytes[3] ?? 0
    );
    if (prefix !== '%PDF') {
      destFile.delete();
      throw new AppError(
        'FILE_CORRUPTED',
        'The selected file does not appear to be a valid PDF document.'
      );
    }

    return {
      attachmentId,
      fileName,
      mimeType: 'application/pdf',
      sizeBytes: destFile.size ?? sourceSize,
      kind: 'pdf',
      createdAt: new Date().toISOString(),
      ownerUid: uid,
      localUri: destFile.uri,
      existsLocally: true,
    };
  } catch (err) {
    logSafeError('savePdfAttachment', err);
    if (err instanceof AppError) throw err;
    throw new AppError('FILE_CORRUPTED', 'Could not import PDF invoice.');
  }
}

export function deleteLocalAttachment(uid: string, fileName: string): void {
  try {
    const file = getLocalAttachmentFile(uid, fileName);
    if (file.exists) {
      file.delete();
    }
  } catch (err) {
    logSafeError('deleteLocalAttachment', err);
  }
}

export function deleteAllUserAttachments(uid: string): void {
  try {
    const dir = getUserAttachmentDirectory(uid);
    if (dir.exists) {
      dir.delete();
    }
  } catch (err) {
    logSafeError('deleteAllUserAttachments', err);
  }
}

export function pruneOrphanedAttachments(
  uid: string,
  referencedFileNames: Set<string>
): number {
  let removedCount = 0;
  try {
    const dir = getUserAttachmentDirectory(uid);
    if (!dir.exists) return 0;
    const entries = dir.list();
    for (const entry of entries) {
      if (entry instanceof File && !referencedFileNames.has(entry.name)) {
        entry.delete();
        removedCount += 1;
      }
    }
  } catch (err) {
    logSafeError('pruneOrphanedAttachments', err);
  }
  return removedCount;
}

export async function readAttachmentAsBase64(uid: string, fileName: string): Promise<string | null> {
  try {
    const file = getLocalAttachmentFile(uid, fileName);
    if (!file.exists) return null;
    return await file.base64();
  } catch {
    return null;
  }
}
