import { File } from 'expo-file-system';
import { inflate } from 'pako';
import { OcrExtractionResult } from '@/types/models';
import { logSafeError } from '@/utils/errors';
import { parseInvoiceOcrText } from '@/services/ocr/ocrParser';

export interface PdfExtractionOutcome {
  extractedText: string;
  isScannedOrUnsupported: boolean;
  reason?: string;
  ocrResult: OcrExtractionResult;
}

function decodePdfLiteralStrings(content: string): string {
  const chunks: string[] = [];
  // Extract text inside Tj / TJ operators: (Hello) Tj or [(He) -20 (llo)] TJ
  const tjBlockRegex = /\((?:\\.|[^\\()])*\)\s*Tj|\[(?:[^\[\]]*)\]\s*TJ/g;
  let match: RegExpExecArray | null;
  while ((match = tjBlockRegex.exec(content)) !== null) {
    const segment = match[0];
    const stringRegex = /\(((?:\\.|[^\\()])*)\)/g;
    let strMatch: RegExpExecArray | null;
    const lineParts: string[] = [];
    while ((strMatch = stringRegex.exec(segment)) !== null) {
      if (strMatch[1]) {
        const unescaped = strMatch[1]
          .replace(/\\n/g, '\n')
          .replace(/\\r/g, '')
          .replace(/\\t/g, ' ')
          .replace(/\\\(/g, '(')
          .replace(/\\\)/g, ')')
          .replace(/\\\\/g, '\\');
        lineParts.push(unescaped);
      }
    }
    if (lineParts.length > 0) {
      chunks.push(lineParts.join(''));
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
 * Pure on-device PDF text stream extractor.
 * Explicitly does NOT claim to OCR scanned image-only PDFs via ML Kit image recognition:
 * if no embedded text stream is found, marks `isScannedOrUnsupported = true` so the user retains
 * the PDF and completes details manually.
 */
export function extractTextFromPdfBytes(bytes: Uint8Array): {
  text: string;
  isScannedOrUnsupported: boolean;
  reason?: string;
} {
  const raw = bytesToLatin1String(bytes);
  if (!raw.startsWith('%PDF')) {
    return {
      text: '',
      isScannedOrUnsupported: true,
      reason: 'File does not contain a valid PDF header.',
    };
  }
  if (/\/Encrypt\b/.test(raw)) {
    return {
      text: '',
      isScannedOrUnsupported: true,
      reason: 'Password-protected or encrypted PDFs cannot be auto-parsed.',
    };
  }

  const collected: string[] = [];
  // Scan stream ... endstream blocks
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let match: RegExpExecArray | null;
  while ((match = streamRegex.exec(raw)) !== null) {
    const startOffset = match.index + match[0].indexOf(match[1]!);
    const length = match[1]!.length;
    const headerSlice = raw.slice(Math.max(0, match.index - 220), match.index);
    const isFlate = /\/FlateDecode\b/.test(headerSlice);

    try {
      let decodedStream = '';
      if (isFlate) {
        const compressedBytes = bytes.subarray(startOffset, startOffset + length);
        const inflated = inflate(compressedBytes);
        decodedStream = bytesToLatin1String(inflated);
      } else {
        decodedStream = match[1]!;
      }

      if (decodedStream.includes('BT') && (decodedStream.includes('Tj') || decodedStream.includes('TJ'))) {
        const text = decodePdfLiteralStrings(decodedStream);
        if (text.trim().length > 0) {
          collected.push(text);
        }
      }
    } catch {
      // Skip non-text or custom-encoded streams safely
    }
  }

  const combined = collected.join('\n').trim();
  if (combined.length < 15) {
    return {
      text: '',
      isScannedOrUnsupported: true,
      reason:
        'This PDF appears to be scanned or uses custom glyph encoding. Your PDF is safely attached—please enter bill details manually.',
    };
  }

  return { text: combined, isScannedOrUnsupported: false };
}

export async function extractPdfInvoiceDetails(localPdfUri: string): Promise<PdfExtractionOutcome> {
  try {
    const file = new File(localPdfUri);
    if (!file.exists) {
      const ocrResult = parseInvoiceOcrText('', 'manual_fallback');
      return {
        extractedText: '',
        isScannedOrUnsupported: true,
        reason: 'PDF file could not be read from local storage.',
        ocrResult,
      };
    }

    const bytes = await file.bytes();
    const { text, isScannedOrUnsupported, reason } = extractTextFromPdfBytes(bytes);
    const ocrResult = parseInvoiceOcrText(
      text,
      isScannedOrUnsupported ? 'manual_fallback' : 'pdf_text'
    );
    if (reason) {
      ocrResult.warnings = [reason, ...ocrResult.warnings];
    }

    return {
      extractedText: text,
      isScannedOrUnsupported,
      reason,
      ocrResult,
    };
  } catch (err) {
    logSafeError('extractPdfInvoiceDetails', err);
    const ocrResult = parseInvoiceOcrText('', 'manual_fallback');
    return {
      extractedText: '',
      isScannedOrUnsupported: true,
      reason: 'Could not extract text from this PDF. Please enter details manually.',
      ocrResult,
    };
  }
}
