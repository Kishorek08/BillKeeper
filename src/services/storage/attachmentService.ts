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

function validateReadableLocalSource(sourceUri: string): void {
  if (!sourceUri || !sourceUri.trim()) {
    throw new AppError('FILE_NOT_FOUND', 'No image path was provided.');
  }
  // Android gallery/document URIs may be content:// which File.exists does not probe reliably;
  // ImageManipulator reads content:// directly, so only enforce File.exists on explicit file:// URIs.
  if (sourceUri.startsWith('file://')) {
    const sourceFile = new File(sourceUri);
    if (!sourceFile.exists) {
      throw new AppError('FILE_NOT_FOUND', 'The selected image file could not be accessed.');
    }
  }
}

/**
 * Generates an upright, high-resolution JPEG temporary copy tailored for ML Kit OCR
 * without aggressively compressing fine receipt typography. Caller should remove tempUri after OCR.
 */
export async function createHighResOcrImage(sourceUri: string): Promise<{
  uri: string;
  width: number;
  height: number;
  isTemporary: boolean;
}> {
  validateReadableLocalSource(sourceUri);
  // Running an empty/resize pass with ImageManipulator normalizes EXIF orientation across
  // Samsung/Xiaomi/Pixel cameras and converts content:// URIs into a clean local file:// URI.
  const probe = await ImageManipulator.manipulateAsync(sourceUri, [], {
    compress: 0.96,
    format: ImageManipulator.SaveFormat.JPEG,
  });

  if (probe.width > 2400) {
    const scaled = await ImageManipulator.manipulateAsync(
      probe.uri,
      [{ resize: { width: 2200 } }],
      { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG }
    );
    deleteTempFileQuietly(probe.uri);
    return { uri: scaled.uri, width: scaled.width, height: scaled.height, isTemporary: true };
  }

  return { uri: probe.uri, width: probe.width, height: probe.height, isTemporary: true };
}

export function deleteTempFileQuietly(uri: string | null | undefined): void {
  if (!uri || !uri.startsWith('file://')) return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore non-fatal cache cleanup failures
  }
}

export async function saveTempJpegFromBytes(bytes: Uint8Array, index = 0): Promise<string> {
  const tempFile = new File(Paths.cache, `bk_pdf_page_${Date.now()}_${index}.jpg`);
  await tempFile.write(bytes);
  return tempFile.uri;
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
    validateReadableLocalSource(sourceUri);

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
      compress: compress ? IMAGE_COMPRESSION_QUALITY : 0.96,
      format: ImageManipulator.SaveFormat.JPEG,
    });

    const attachmentId = generateId();
    const fileName = `bill_${attachmentId}.jpg`;
    const destFile = getLocalAttachmentFile(uid, fileName);

    const tempResultFile = new File(manipulated.uri);
    if (!tempResultFile.exists) {
      throw new AppError('FILE_CORRUPTED', 'Processed image could not be read.');
    }

    await tempResultFile.copy(destFile, { overwrite: true });
    const verifiedDest = new File(destFile.uri);
    let sizeBytes = verifiedDest.size ?? 0;
    if (sizeBytes <= 0 && verifiedDest.exists) {
      sizeBytes = (await verifiedDest.bytes()).byteLength;
    }

    if (sizeBytes <= 0) {
      throw new AppError('FILE_CORRUPTED', 'Saved image appears empty or corrupted.');
    }
    if (sizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
      verifiedDest.delete();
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
      localUri: verifiedDest.uri,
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
    if (!sourceUri || !sourceUri.trim()) {
      throw new AppError('FILE_NOT_FOUND', 'No PDF file was selected.');
    }
    const sourceFile = new File(sourceUri);
    if (sourceUri.startsWith('file://') && !sourceFile.exists) {
      throw new AppError('FILE_NOT_FOUND', 'The selected PDF file could not be found.');
    }

    const attachmentId = generateId();
    const fileName = `invoice_${attachmentId}.pdf`;
    const destFile = getLocalAttachmentFile(uid, fileName);
    try {
      await sourceFile.copy(destFile, { overwrite: true });
    } catch {
      const rawBytes = await sourceFile.bytes();
      await destFile.write(rawBytes);
    }

    const verifiedDest = new File(destFile.uri);
    let sizeBytes = verifiedDest.size ?? 0;
    if (sizeBytes <= 0 && verifiedDest.exists) {
      sizeBytes = (await verifiedDest.bytes()).byteLength;
    }
    if (sizeBytes <= 0) {
      if (verifiedDest.exists) verifiedDest.delete();
      throw new AppError('FILE_CORRUPTED', 'The selected PDF file is empty or unreadable.');
    }
    if (sizeBytes > MAX_ATTACHMENT_SIZE_BYTES) {
      verifiedDest.delete();
      throw new AppError('STORAGE_INSUFFICIENT', 'PDF file exceeds the 20 MB limit.');
    }

    // Quick PDF magic header verification (%PDF-)
    const headerBytes = await verifiedDest.bytes();
    const prefix = String.fromCharCode(
      headerBytes[0] ?? 0,
      headerBytes[1] ?? 0,
      headerBytes[2] ?? 0,
      headerBytes[3] ?? 0
    );
    if (prefix !== '%PDF') {
      verifiedDest.delete();
      throw new AppError(
        'FILE_CORRUPTED',
        'The selected file does not appear to be a valid PDF document.'
      );
    }

    return {
      attachmentId,
      fileName,
      mimeType: 'application/pdf',
      sizeBytes,
      kind: 'pdf',
      createdAt: new Date().toISOString(),
      ownerUid: uid,
      localUri: verifiedDest.uri,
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
