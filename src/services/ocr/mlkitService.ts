import TextRecognition from '@react-native-ml-kit/text-recognition';
import { OcrExtractionResult } from '@/types/models';
import { AppError, logSafeError } from '@/utils/errors';
import { parseInvoiceOcrText } from './ocrParser';

export async function runOnDeviceImageOcr(imageUri: string): Promise<OcrExtractionResult> {
  try {
    const result = await TextRecognition.recognize(imageUri);
    const recognizedText = result?.text ?? '';
    return parseInvoiceOcrText(recognizedText, 'image_mlkit');
  } catch (err) {
    logSafeError('runOnDeviceImageOcr', err);
    throw new AppError(
      'OCR_FAILED',
      'On-device text recognition could not read this image. Your bill photo is saved—please enter details manually.'
    );
  }
}
