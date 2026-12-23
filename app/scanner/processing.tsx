import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Screen } from '@/components/ui';
import { runOnDeviceImageOcr } from '@/services/ocr/mlkitService';
import { parseInvoiceOcrText } from '@/services/ocr/ocrParser';
import { extractPdfInvoiceDetails } from '@/services/pdf/pdfTextExtractor';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function OcrProcessingScreen() {
  const { colors } = useTheme();
  const { mode, localUri, attachmentJson, docType } = useLocalSearchParams<{
    mode: 'image' | 'pdf';
    localUri: string;
    attachmentJson: string;
    docType?: 'invoice' | 'warranty_card';
  }>();
  const [statusText, setStatusText] = useState(
    mode === 'pdf'
      ? 'Extracting text from PDF invoice offline...'
      : 'Running on-device ML Kit OCR...'
  );
  const [failedMessage, setFailedMessage] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function process() {
      try {
        if (!localUri) {
          throw new Error('Attachment path missing.');
        }
        const ocrResult =
          mode === 'pdf'
            ? (
                await extractPdfInvoiceDetails(localUri, {
                  docType,
                  onProgress: (msg) => {
                    if (active) setStatusText(msg);
                  },
                  runImageOcr: (uri) => runOnDeviceImageOcr(uri, { docType }),
                })
              ).ocrResult
            : await runOnDeviceImageOcr(localUri, { docType });

        if (!active) return;
        setStatusText('Parsing Indian invoice fields...');
        router.replace({
          pathname: '/scanner/confirm',
          params: {
            ocrJson: JSON.stringify(ocrResult),
            attachmentJson: attachmentJson ?? '',
          },
        });
      } catch (err) {
        if (!active) return;
        setFailedMessage(
          err instanceof Error
            ? err.message
            : 'Automatic extraction could not read this document. Your attachment is preserved.'
        );
      }
    }

    void process();
    return () => {
      active = false;
    };
  }, [mode, localUri, attachmentJson, docType]);

  const handleFallbackManual = () => {
    const emptyResult = parseInvoiceOcrText('', 'manual_fallback');
    emptyResult.documentKind = docType ?? 'invoice';
    if (failedMessage) {
      emptyResult.warnings = [failedMessage];
    }
    router.replace({
      pathname: '/scanner/confirm',
      params: {
        ocrJson: JSON.stringify(emptyResult),
        attachmentJson: attachmentJson ?? '',
      },
    });
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={[styles.badgeCircle, { backgroundColor: colors.primarySoft }]}>
        {failedMessage ? (
          <Ionicons name="alert-circle-outline" size={44} color={colors.warning} />
        ) : (
          <Ionicons name="scan-outline" size={44} color={colors.primary} />
        )}
      </View>

      <Text style={[styles.title, { color: colors.text }]}>
        {failedMessage ? 'Manual Entry Ready' : 'Scanning Bill Offline'}
      </Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        {failedMessage ?? statusText}
      </Text>

      {failedMessage ? (
        <View style={styles.actions}>
          <Button title="Continue with Attachment" onPress={handleFallbackManual} />
          <Button title="Cancel" variant="outline" onPress={() => router.back()} />
        </View>
      ) : (
        <ActivityIndicator size="large" color={colors.primary} style={styles.spinner} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xxl,
  },
  badgeCircle: {
    width: 96,
    height: 96,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.xl,
  },
  title: {
    ...TYPOGRAPHY.h1,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    maxWidth: 320,
  },
  spinner: {
    marginTop: SPACING.xxl,
  },
  actions: {
    width: '100%',
    gap: SPACING.md,
    marginTop: SPACING.xl,
  },
});
