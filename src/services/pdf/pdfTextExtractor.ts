import { File } from 'expo-file-system';
import { inflate } from 'pako';
import { parseInvoiceOcrText, parseWarrantyDocumentText } from '@/services/ocr/ocrParser';
import {
  deleteTempFileQuietly,
  saveTempJpegFromBytes,
} from '@/services/storage/attachmentService';
import { OcrExtractionResult } from '@/types/models';
import { logSafeError } from '@/utils/errors';

export interface PdfExtractionOutcome {
  extractedText: string;
  pageCount: number;
  embeddedJpegCount: number;
  isScannedOrUnsupported: boolean;
  reason?: string;
  ocrResult: OcrExtractionResult;
}

function decodePdfHexString(hex: string): string {
  const cleaned = hex.replace(/\s+/g, '');
  if (cleaned.length < 2) return '';

  // Detect UTF-16BE BOM (FEFF)
  if (/^FEFF/i.test(cleaned) && cleaned.length >= 6) {
    let out = '';
    for (let i = 4; i + 3 < cleaned.length; i += 4) {
      const code = Number.parseInt(cleaned.slice(i, i + 4), 16);
      if (Number.isFinite(code) && code >= 9) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }

  let out = '';
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    const code = Number.parseInt(cleaned.slice(i, i + 2), 16);
    if (Number.isFinite(code) && (code === 10 || code === 13 || (code >= 32 && code <= 126))) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function decodePdfLiteralStrings(content: string): string {
  const chunks: string[] = [];
  const blockRegex =
    /\((?:\\.|[^\\()])*\)\s*Tj|<[0-9A-Fa-f\s]+>\s*Tj|\[(?:[^\[\]]*)\]\s*TJ/g;
  let match: RegExpExecArray | null;

  while ((match = blockRegex.exec(content)) !== null) {
    const segment = match[0];
    const tokenRegex = /\(((?:\\.|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>/g;
    let tok: RegExpExecArray | null;
    const lineParts: string[] = [];
    while ((tok = tokenRegex.exec(segment)) !== null) {
      if (tok[1] !== undefined) {
        const unescaped = tok[1]
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        lineParts.push(unescaped);
      } else if (tok[2] !== undefined) {
        const hexText = decodePdfHexString(tok[2]);
        if (hexText) lineParts.push(hexText);
      }
    }
    const joined = lineParts.join('').trim();
    if (joined.length > 0) {
      chunks.push(joined);
    }
  }
  return chunks.join('\n');
}

function bytesToLatin1String(bytes: Uint8Array): string {
  let out = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    out += String.fromCharCode(...slice);
  }
  return out;
}

/**
 * Extracts raw JPEG streams (/DCTDecode) from scanned image-based PDFs so they can be
 * passed safely through our image OCR pipeline without ever passing a raw .pdf to ML Kit.
 */
export function extractEmbeddedPdfJpegs(bytes: Uint8Array, maxPages = 4): Uint8Array[] {
  const raw = bytesToLatin1String(bytes);
  if (!raw.startsWith('%PDF') || /\/Encrypt\b/.test(raw)) return [];

  const images: Uint8Array[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null && images.length < maxPages) {
    const headerSlice = raw.slice(Math.max(0, match.index - 260), match.index);
    if (!/\/DCTDecode\b/.test(headerSlice)) continue;
    const startOffset = match.index + match[0].indexOf(match[1]!);
    const length = match[1]!.length;
    if (length > 500) {
      const jpegBytes = bytes.slice(startOffset, startOffset + length);
      // Verify JPEG SOI marker (0xFF 0xD8)
      if (jpegBytes[0] === 0xff && jpegBytes[1] === 0xd8) {
        images.push(jpegBytes);
      }
    }
  }
  return images;
}

export function extractTextFromPdfBytes(bytes: Uint8Array): {
  text: string;
  pageCount: number;
  isScannedOrUnsupported: boolean;
  reason?: string;
} {
  const raw = bytesToLatin1String(bytes);
  if (!raw.startsWith('%PDF')) {
    return {
      text: '',
      pageCount: 0,
      isScannedOrUnsupported: true,
      reason: 'File does not contain a valid PDF header.',
    };
  }
  if (/\/Encrypt\b/.test(raw)) {
    return {
      text: '',
      pageCount: 0,
      isScannedOrUnsupported: true,
      reason: 'Password-protected or encrypted PDFs cannot be auto-parsed. Your PDF is preserved.',
    };
  }

  const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);

  const collected: string[] = [];
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const startOffset = match.index + match[0].indexOf(match[1]!);
    const length = match[1]!.length;
    const headerSlice = raw.slice(Math.max(0, match.index - 260), match.index);
    const isFlate = /\/FlateDecode\b/.test(headerSlice);
    const isImage = /\/DCTDecode\b|\/JPXDecode\b|\/Subtype\s*\/Image\b/.test(headerSlice);
    if (isImage) continue;

    try {
      let decodedStream = '';
      if (isFlate) {
        const compressedBytes = bytes.subarray(startOffset, startOffset + length);
        const inflated = inflate(compressedBytes);
        decodedStream = bytesToLatin1String(inflated);
      } else {
        decodedStream = match[1]!;
      }

      if (
        decodedStream.includes('BT') &&
        (decodedStream.includes('Tj') || decodedStream.includes('TJ'))
      ) {
        const text = decodePdfLiteralStrings(decodedStream);
        if (text.trim().length > 0) {
          collected.push(text);
        }
      }
    } catch {
      // Skip compressed object streams or non-text streams safely
    }
  }

  const combined = collected.join('\n').trim();
  if (combined.length < 15) {
    return {
      text: '',
      pageCount,
      isScannedOrUnsupported: true,
      reason:
        'This PDF appears to be scanned or uses custom font encoding. Your PDF is safely attached—please verify or enter bill details manually.',
    };
  }

  return { text: combined, pageCount, isScannedOrUnsupported: false };
}

export async function extractPdfInvoiceDetails(
  localPdfUri: string,
  options?: {
    docType?: 'invoice' | 'warranty_card';
    onProgress?: (status: string) => void;
    runImageOcr?: (imageUri: string) => Promise<OcrExtractionResult>;
  }
): Promise<PdfExtractionOutcome> {
  try {
    const file = new File(localPdfUri);
    if (!file.exists) {
      const ocrResult = parseInvoiceOcrText('', 'manual_fallback');
      return {
        extractedText: '',
        pageCount: 0,
        embeddedJpegCount: 0,
        isScannedOrUnsupported: true,
        reason: 'PDF file could not be read from local storage.',
        ocrResult,
      };
    }

    const bytes = await file.bytes();
    const { text, pageCount, isScannedOrUnsupported, reason } = extractTextFromPdfBytes(bytes);

    if (!isScannedOrUnsupported && text.trim().length >= 15) {
      const ocrResult =
        options?.docType === 'warranty_card'
          ? parseWarrantyDocumentText(text, 'pdf_text')
          : parseInvoiceOcrText(text, 'pdf_text');
      return {
        extractedText: text,
        pageCount,
        embeddedJpegCount: 0,
        isScannedOrUnsupported: false,
        ocrResult,
      };
    }

    // Attempt OCR on embedded JPEG pages inside scanned image-based PDFs (never passing PDF directly to ML Kit)
    const jpegs = extractEmbeddedPdfJpegs(bytes, 4);
    if (jpegs.length > 0 && options?.runImageOcr) {
      const pageTexts: string[] = [];
      for (let i = 0; i < jpegs.length; i += 1) {
        options.onProgress?.(`Running OCR on scanned PDF page ${i + 1} of ${jpegs.length}...`);
        let tempUri: string | null = null;
        try {
          tempUri = await saveTempJpegFromBytes(jpegs[i]!, i);
          const pageOcr = await options.runImageOcr(tempUri);
          if (pageOcr.rawText.trim()) {
            pageTexts.push(pageOcr.rawText.trim());
          }
        } catch {
          // Continue scanning remaining pages if one page fails
        } finally {
          deleteTempFileQuietly(tempUri);
        }
      }

      const merged = pageTexts.join('\n').trim();
      if (merged.length >= 10) {
        const ocrResult =
          options?.docType === 'warranty_card'
            ? parseWarrantyDocumentText(merged, 'pdf_ocr')
            : parseInvoiceOcrText(merged, 'pdf_ocr');
        return {
          extractedText: merged,
          pageCount,
          embeddedJpegCount: jpegs.length,
          isScannedOrUnsupported: false,
          ocrResult,
        };
      }
    }

    const ocrResult =
      options?.docType === 'warranty_card'
        ? parseWarrantyDocumentText('', 'manual_fallback')
        : parseInvoiceOcrText('', 'manual_fallback');
    if (reason) {
      ocrResult.warnings = [reason, ...ocrResult.warnings];
    }

    return {
      extractedText: '',
      pageCount,
      embeddedJpegCount: jpegs.length,
      isScannedOrUnsupported: true,
      reason,
      ocrResult,
    };
  } catch (err) {
    logSafeError('extractPdfInvoiceDetails', err);
    const ocrResult = parseInvoiceOcrText('', 'manual_fallback');
    return {
      extractedText: '',
      pageCount: 0,
      embeddedJpegCount: 0,
      isScannedOrUnsupported: true,
      reason: 'Could not extract text from this PDF. Your file is preserved—please enter details manually.',
      ocrResult,
    };
  }
}
