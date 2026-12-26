import { requireOptionalNativeModule } from 'expo-modules-core';

interface PdfPageRendererNativeModule {
  renderPagesAsync(pdfUri: string, maxPages: number, targetWidth: number): Promise<string[]>;
}

const nativeRenderer = requireOptionalNativeModule<PdfPageRendererNativeModule>('PdfPageRenderer');

export function isNativePdfRendererAvailable(): boolean {
  return nativeRenderer !== null && typeof nativeRenderer.renderPagesAsync === 'function';
}

export async function renderPdfPagesToImages(
  pdfUri: string,
  maxPages = 5,
  targetWidth = 1800
): Promise<string[]> {
  if (!nativeRenderer) return [];
  try {
    return await nativeRenderer.renderPagesAsync(pdfUri, maxPages, targetWidth);
  } catch {
    return [];
  }
}
