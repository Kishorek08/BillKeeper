import { File } from 'expo-file-system';
import { inflate } from 'pako';
import {
  parseInvoiceOcrText,
  parseMultiPageInvoiceText,
  parseWarrantyDocumentText,
} from '@/services/ocr/ocrParser';
import {
  isNativePdfRendererAvailable,
  renderPdfPagesToImages,
} from '@/services/pdf/pdfPageRenderer';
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

type UnicodeMap = Map<string, string>;

function bytesToLatin1String(bytes: Uint8Array): string {
  let out = '';
  const chunkSize = 8192;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    out += String.fromCharCode(...slice);
  }
  return out;
}

function decodeHexToUnicodeString(hex: string): string {
  const cleaned = hex.replace(/\s+/g, '');
  if (!cleaned) return '';
  if (cleaned.length <= 2) {
    const code = Number.parseInt(cleaned, 16);
    return Number.isFinite(code) && code >= 9 ? String.fromCharCode(code) : '';
  }
  // Decode 2-byte big-endian UTF-16 code units (standard ToUnicode target encoding)
  const startOffset = /^FEFF/i.test(cleaned) && cleaned.length >= 6 ? 4 : 0;
  let out = '';
  for (let i = startOffset; i + 3 < cleaned.length; i += 4) {
    const code = Number.parseInt(cleaned.slice(i, i + 4), 16);
    if (Number.isFinite(code) && code >= 9) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string, into: UnicodeMap): void {
  if (!cmapText.includes('beginbfchar') && !cmapText.includes('beginbfrange')) return;

  // beginbfchar: <srcHex> <dstHex>
  const bfCharBlocks = cmapText.matchAll(/beginbfchar([\s\S]*?)endbfchar/g);
  for (const blk of bfCharBlocks) {
    const pairs = blk[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g);
    for (const pair of pairs) {
      const src = pair[1]!.toUpperCase();
      const dst = decodeHexToUnicodeString(pair[2]!);
      if (src && dst) into.set(src, dst);
    }
  }

  // beginbfrange: <startHex> <endHex> <dstStartHex>
  const bfRangeBlocks = cmapText.matchAll(/beginbfrange([\s\S]*?)endbfrange/g);
  for (const blk of bfRangeBlocks) {
    const ranges = blk[1]!.matchAll(/<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>\s*<([0-9A-Fa-f]+)>/g);
    for (const r of ranges) {
      const startCode = Number.parseInt(r[1]!, 16);
      const endCode = Number.parseInt(r[2]!, 16);
      const dstStart = Number.parseInt(r[3]!, 16);
      const hexLen = r[1]!.length;
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || endCode < startCode) continue;
      if (endCode - startCode > 512) continue;
      for (let code = startCode; code <= endCode; code += 1) {
        const key = code.toString(16).toUpperCase().padStart(hexLen, '0');
        const mapped = String.fromCharCode(dstStart + (code - startCode));
        into.set(key, mapped);
      }
    }
  }
}

function decodePdfHexString(hex: string, cmap?: UnicodeMap): string {
  const cleaned = hex.replace(/\s+/g, '').toUpperCase();
  if (cleaned.length < 2) return '';

  // Detect explicit UTF-16BE BOM (FEFF)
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

  // Try ToUnicode CMap lookup (2-byte CID glyphs first, then 1-byte)
  if (cmap && cmap.size > 0 && cleaned.length % 4 === 0) {
    let mapped = '';
    let hits = 0;
    const total = cleaned.length / 4;
    for (let i = 0; i + 3 < cleaned.length; i += 4) {
      const key = cleaned.slice(i, i + 4);
      const val = cmap.get(key);
      if (val !== undefined) {
        mapped += val;
        hits += 1;
      }
    }
    if (hits > 0 && hits >= Math.ceil(total * 0.6)) {
      return mapped;
    }
  }

  if (cmap && cmap.size > 0 && cleaned.length % 2 === 0) {
    let mapped = '';
    let hits = 0;
    const total = cleaned.length / 2;
    for (let i = 0; i + 1 < cleaned.length; i += 2) {
      const key = cleaned.slice(i, i + 2);
      const val = cmap.get(key);
      if (val !== undefined) {
        mapped += val;
        hits += 1;
      }
    }
    if (hits > 0 && hits >= Math.ceil(total * 0.6)) {
      return mapped;
    }
  }

  // Standard 1-byte ASCII fallback
  let out = '';
  for (let i = 0; i + 1 < cleaned.length; i += 2) {
    const code = Number.parseInt(cleaned.slice(i, i + 2), 16);
    if (Number.isFinite(code) && (code === 10 || code === 13 || (code >= 32 && code <= 126))) {
      out += String.fromCharCode(code);
    }
  }
  return out;
}

function isReadableExtractedText(text: string): boolean {
  const trimmed = text.trim();
  if (trimmed.length < 15) return false;
  let alphaNumCount = 0;
  let controlOrGarbage = 0;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if ((code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      alphaNumCount += 1;
    } else if (code < 9 || (code > 13 && code < 32) || code === 0xfffd) {
      controlOrGarbage += 1;
    }
  }
  return alphaNumCount >= 8 && controlOrGarbage / trimmed.length < 0.08;
}

function decodePdfLiteralStrings(content: string, cmap?: UnicodeMap): string {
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
        const hexText = decodePdfHexString(tok[2], cmap);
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

/**
 * Extracts raw JPEG streams (/DCTDecode) from scanned image-based PDFs.
 * Ignores small embedded signatures, QR tiles, and logos (< 22 KB) so signature
 * graphics inside digital invoices are never mistaken for full scanned pages.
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
    if (length > 22000) {
      const jpegBytes = bytes.slice(startOffset, startOffset + length);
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
  pageTexts: string[];
  isScannedOrUnsupported: boolean;
  reason?: string;
} {
  const raw = bytesToLatin1String(bytes);
  if (!raw.startsWith('%PDF')) {
    return {
      text: '',
      pageCount: 0,
      pageTexts: [],
      isScannedOrUnsupported: true,
      reason: 'File does not contain a valid PDF header.',
    };
  }
  if (/\/Encrypt\b/.test(raw)) {
    return {
      text: '',
      pageCount: 0,
      pageTexts: [],
      isScannedOrUnsupported: true,
      reason:
        'Password-protected or encrypted PDFs cannot be auto-parsed. Your PDF is preserved.',
    };
  }

  const pageMatches = raw.match(/\/Type\s*\/Page\b/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);

  // Pass 1: Inflate streams once, harvest ToUnicode CMaps & text content streams
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const cmap: UnicodeMap = new Map();
  const textStreams: string[] = [];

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

      if (decodedStream.includes('beginbfchar') || decodedStream.includes('beginbfrange')) {
        parseToUnicodeCMap(decodedStream, cmap);
      }

      if (
        decodedStream.includes('BT') &&
        (decodedStream.includes('Tj') || decodedStream.includes('TJ'))
      ) {
        textStreams.push(decodedStream);
      }
    } catch {
      // Skip compressed non-text streams safely
    }
  }

  const pageTexts: string[] = [];
  for (const s of textStreams) {
    const text = decodePdfLiteralStrings(s, cmap);
    if (isReadableExtractedText(text)) {
      pageTexts.push(text);
    }
  }

  const combined = pageTexts.join('\n').trim();
  if (!isReadableExtractedText(combined)) {
    return {
      text: '',
      pageCount,
      pageTexts: [],
      isScannedOrUnsupported: true,
      reason:
        'This PDF appears to be scanned or uses custom font encoding. Rendering pages with on-device OCR or manual entry is available.',
    };
  }

  return { text: combined, pageCount, pageTexts, isScannedOrUnsupported: false };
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
    const { text, pageCount, pageTexts, isScannedOrUnsupported, reason } =
      extractTextFromPdfBytes(bytes);

    // Assess whether extracted JS text actually contains meaningful structured invoice info;
    // real e-commerce PDFs with custom font glyphs or vector text benefit from native rendering + ML Kit
    const jsCandidate =
      !isScannedOrUnsupported && text.trim().length >= 25
        ? options?.docType === 'warranty_card'
          ? parseWarrantyDocumentText(text, 'pdf_text')
          : parseMultiPageInvoiceText(pageTexts.length > 0 ? pageTexts : [text], 'pdf_text')
        : null;

    const jsLooksComplete = Boolean(
      jsCandidate &&
        (jsCandidate.totalAmountPaise.value ||
          jsCandidate.invoiceNumber.value ||
          jsCandidate.merchantName.value)
    );

    if (jsCandidate && jsLooksComplete) {
      return {
        extractedText: text,
        pageCount,
        embeddedJpegCount: 0,
        isScannedOrUnsupported: false,
        ocrResult: jsCandidate,
      };
    }

    // Layer 2: Native OS PDF Page Renderer (Android PdfRenderer / iOS PDFKit) -> ML Kit OCR per page
    if (options?.runImageOcr && isNativePdfRendererAvailable()) {
      options.onProgress?.('Rendering PDF pages for on-device OCR...');
      const renderedUris = await renderPdfPagesToImages(localPdfUri, 5, 1800);
      if (renderedUris.length > 0) {
        const renderedPageTexts: string[] = [];
        try {
          for (let i = 0; i < renderedUris.length; i += 1) {
            options.onProgress?.(
              `Scanning PDF page ${i + 1} of ${renderedUris.length} offline...`
            );
            try {
              const pageOcr = await options.runImageOcr(renderedUris[i]!);
              if (pageOcr.rawText.trim()) {
                renderedPageTexts.push(pageOcr.rawText.trim());
              }
            } catch {
              // Continue remaining pages if a single page lacks readable text (e.g., signature-only page 4)
            }
          }
        } finally {
          for (const uri of renderedUris) {
            deleteTempFileQuietly(uri);
          }
        }

        const mergedRendered = renderedPageTexts.join('\n').trim();
        if (mergedRendered.length >= 15) {
          const ocrResult =
            options.docType === 'warranty_card'
              ? parseWarrantyDocumentText(mergedRendered, 'pdf_ocr')
              : parseMultiPageInvoiceText(renderedPageTexts, 'pdf_ocr');
          return {
            extractedText: mergedRendered,
            pageCount: Math.max(pageCount, renderedUris.length),
            embeddedJpegCount: renderedUris.length,
            isScannedOrUnsupported: false,
            ocrResult,
          };
        }
      }
    }

    // If JS text existed (even partial) and native renderer wasn't available/productive, return JS parse
    if (jsCandidate) {
      return {
        extractedText: text,
        pageCount,
        embeddedJpegCount: 0,
        isScannedOrUnsupported: false,
        ocrResult: jsCandidate,
      };
    }

    // Layer 3: Full-page scanned JPEG stream extraction fallback (ignores small signatures/QR images)
    const jpegs = extractEmbeddedPdfJpegs(bytes, 4);
    if (jpegs.length > 0 && options?.runImageOcr) {
      const jpegPageTexts: string[] = [];
      for (let i = 0; i < jpegs.length; i += 1) {
        options.onProgress?.(`Running OCR on scanned PDF page ${i + 1} of ${jpegs.length}...`);
        let tempUri: string | null = null;
        try {
          tempUri = await saveTempJpegFromBytes(jpegs[i]!, i);
          const pageOcr = await options.runImageOcr(tempUri);
          if (pageOcr.rawText.trim()) {
            jpegPageTexts.push(pageOcr.rawText.trim());
          }
        } catch {
          // Continue scanning remaining pages if one page fails
        } finally {
          deleteTempFileQuietly(tempUri);
        }
      }

      const merged = jpegPageTexts.join('\n').trim();
      if (merged.length >= 10) {
        const ocrResult =
          options?.docType === 'warranty_card'
            ? parseWarrantyDocumentText(merged, 'pdf_ocr')
            : parseMultiPageInvoiceText(jpegPageTexts, 'pdf_ocr');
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
      reason:
        'Could not extract text from this PDF. Your file is preserved—please enter details manually.',
      ocrResult,
    };
  }
}
