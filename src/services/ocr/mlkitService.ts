import TextRecognition, { type TextBlock } from '@react-native-ml-kit/text-recognition';
import {
  createHighResOcrImage,
  deleteTempFileQuietly,
} from '@/services/storage/attachmentService';
import { OcrExtractionResult } from '@/types/models';
import { AppError, logSafeError } from '@/utils/errors';
import { parseInvoiceOcrText, parseWarrantyDocumentText } from './ocrParser';

interface BlockLineBox {
  text: string;
  top: number;
  left: number;
  height: number;
}

/**
 * Reconstructs visual horizontal lines from ML Kit block geometry so two-column Indian
 * invoices (description/label on the left, price/amount on the right) remain aligned.
 */
export function reconstructLayoutTextFromBlocks(blocks: TextBlock[] | undefined): string {
  if (!blocks || blocks.length === 0) return '';

  const lineBoxes: BlockLineBox[] = [];
  for (const block of blocks) {
    if (block.lines && block.lines.length > 0) {
      for (const line of block.lines) {
        const text = line.text?.trim();
        if (!text) continue;
        const frame = line.frame ?? block.frame;
        lineBoxes.push({
          text,
          top: frame?.top ?? 0,
          left: frame?.left ?? 0,
          height: Math.max(12, frame?.height ?? 20),
        });
      }
    } else if (block.text?.trim()) {
      const frame = block.frame;
      lineBoxes.push({
        text: block.text.trim(),
        top: frame?.top ?? 0,
        left: frame?.left ?? 0,
        height: Math.max(12, frame?.height ?? 20),
      });
    }
  }

  if (lineBoxes.length === 0) return '';

  // Sort top-to-bottom, then cluster lines that fall on roughly the same Y baseline
  lineBoxes.sort((a, b) => a.top - b.top || a.left - b.left);
  const rows: BlockLineBox[][] = [];

  for (const box of lineBoxes) {
    const tolerance = Math.max(10, box.height * 0.55);
    const matchingRow = rows.find((row) => {
      const anchor = row[0]!;
      return Math.abs(anchor.top - box.top) <= Math.max(tolerance, anchor.height * 0.55);
    });
    if (matchingRow) {
      matchingRow.push(box);
    } else {
      rows.push([box]);
    }
  }

  return rows
    .map((row) =>
      row
        .sort((a, b) => a.left - b.left)
        .map((cell) => cell.text)
        .join('  ')
    )
    .join('\n');
}

export async function runOnDeviceImageOcr(
  imageUri: string,
  options?: { docType?: 'invoice' | 'warranty_card' }
): Promise<OcrExtractionResult> {
  let tempUri: string | null = null;
  try {
    const prepared = await createHighResOcrImage(imageUri);
    tempUri = prepared.isTemporary ? prepared.uri : null;

    if (prepared.width < 120 || prepared.height < 120) {
      throw new AppError(
        'OCR_FAILED',
        'Image resolution is too low to read text reliably. Please capture a clearer, closer photo.'
      );
    }

    const result = await TextRecognition.recognize(prepared.uri);
    const spatialText = reconstructLayoutTextFromBlocks(result?.blocks);
    const rawText = (spatialText || result?.text || '').trim();

    if (options?.docType === 'warranty_card') {
      return parseWarrantyDocumentText(rawText, 'image_mlkit');
    }
    return parseInvoiceOcrText(rawText, 'image_mlkit');
  } catch (err) {
    logSafeError('runOnDeviceImageOcr', err);
    if (err instanceof AppError) throw err;
    throw new AppError(
      'OCR_FAILED',
      'On-device text recognition could not read this image. Your bill photo is saved—please enter details manually.'
    );
  } finally {
    deleteTempFileQuietly(tempUri);
  }
}
