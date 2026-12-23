import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Dimensions,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  Vibration,
  View,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import {
  CameraView,
  scanFromURLAsync,
  useCameraPermissions,
  type BarcodeScanningResult,
  type BarcodeType,
  type FlashMode,
} from 'expo-camera';
import * as ImagePicker from 'expo-image-picker';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Screen } from '@/components/ui';
import {
  buildDraftFromQr,
  parseScannedCode,
  type ParsedQrPayload,
} from '@/services/ocr/qrParser';
import {
  createHighResOcrImage,
  deleteTempFileQuietly,
} from '@/services/storage/attachmentService';
import { saveBillDraft } from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

type ScannerMode = 'qr' | 'photo';

const SCAN_BARCODE_TYPES: BarcodeType[] = [
  'qr',
  'ean13',
  'ean8',
  'code128',
  'code39',
  'upc_a',
  'upc_e',
  'pdf417',
];

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const QR_BOX_SIZE = Math.min(264, Math.round(SCREEN_WIDTH * 0.68));
const PHOTO_BOX_WIDTH = Math.min(320, Math.round(SCREEN_WIDTH * 0.84));
const PHOTO_BOX_HEIGHT = Math.round(PHOTO_BOX_WIDTH * 1.24);

export default function CameraScannerScreen() {
  const { colors } = useTheme();
  const { appendToBillDraft, initialMode, docType } = useLocalSearchParams<{
    appendToBillDraft?: string;
    initialMode?: ScannerMode;
    docType?: 'invoice' | 'warranty_card';
  }>();
  const user = useAuthStore((s) => s.user);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);

  const [permission, requestPermission] = useCameraPermissions();
  const [scanMode, setScanMode] = useState<ScannerMode>(
    initialMode === 'photo' || appendToBillDraft === 'true' ? 'photo' : 'qr'
  );
  const [torchOn, setTorchOn] = useState(false);
  const [flash, setFlash] = useState<FlashMode>('off');
  const [zoomed, setZoomed] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [busyGallery, setBusyGallery] = useState(false);
  const [detectedQr, setDetectedQr] = useState<ParsedQrPayload | null>(null);

  const cameraRef = useRef<CameraView>(null);
  const scanLockRef = useRef(false);

  const boxWidth = scanMode === 'qr' ? QR_BOX_SIZE : PHOTO_BOX_WIDTH;
  const boxHeight = scanMode === 'qr' ? QR_BOX_SIZE : PHOTO_BOX_HEIGHT;

  // Smooth GPay-style scan beam inside the QR viewfinder
  const beamProgress = useSharedValue(0);
  useEffect(() => {
    if (scanMode === 'qr' && !detectedQr) {
      beamProgress.value = 0;
      beamProgress.value = withRepeat(withTiming(1, { duration: 1700 }), -1, true);
    }
  }, [scanMode, detectedQr, beamProgress]);

  const beamStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: beamProgress.value * (QR_BOX_SIZE - 20) }],
  }));

  const handleBarcodeScanned = (result: BarcodeScanningResult) => {
    if (scanMode !== 'qr' || scanLockRef.current || !result?.data) return;
    scanLockRef.current = true;
    try {
      Vibration.vibrate(45);
    } catch {
      // Ignore vibration errors on devices without vibrator
    }
    const parsed = parseScannedCode(result.data, result.type);
    setDetectedQr(parsed);
  };

  const handleResetScan = () => {
    setDetectedQr(null);
    scanLockRef.current = false;
  };

  const handleUseQrResult = async () => {
    if (!detectedQr) return;
    const draft = buildDraftFromQr(detectedQr);
    setActiveDraft(draft);
    if (user?.uid) {
      await saveBillDraft(user.uid, draft);
    }
    router.replace('/bills/new');
  };

  const handleSwitchMode = (nextMode: ScannerMode) => {
    setScanMode(nextMode);
    if (nextMode === 'photo') {
      setDetectedQr(null);
      scanLockRef.current = false;
    } else {
      handleResetScan();
    }
  };

  const handleCapturePhoto = async () => {
    if (!cameraRef.current || capturing) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync({
        quality: 0.9,
        skipProcessing: false,
      });
      if (photo?.uri) {
        router.replace({
          pathname: '/scanner/preview',
          params: {
            imageUri: photo.uri,
            ...(appendToBillDraft ? { appendToBillDraft } : {}),
            ...(docType ? { docType } : {}),
          },
        });
      }
    } catch {
      Alert.alert('Capture Failed', 'Could not capture photo from camera. Please try again.');
    } finally {
      setCapturing(false);
    }
  };

  const handleUploadFromGallery = async () => {
    if (busyGallery) return;
    setBusyGallery(true);
    let tempNormalizedUri: string | null = null;
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Gallery Access Needed',
          'Allow photo access to scan a QR code or receipt from your gallery.'
        );
        return;
      }

      suppressAutoLockForExternalFlow();
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: false,
      });
      if (result.canceled || !result.assets[0]?.uri) return;
      const uri = result.assets[0].uri;

      if (scanMode === 'qr') {
        let targetScanUri = uri;
        try {
          const normalized = await createHighResOcrImage(uri);
          tempNormalizedUri = normalized.isTemporary ? normalized.uri : null;
          targetScanUri = normalized.uri;
        } catch {
          targetScanUri = uri;
        }
        const codes = await scanFromURLAsync(targetScanUri, SCAN_BARCODE_TYPES);
        const first = codes[0];
        if (first?.data) {
          scanLockRef.current = true;
          setDetectedQr(parseScannedCode(first.data, first.type));
          return;
        }
        Alert.alert(
          'No QR Code Found',
          'No QR or barcode was detected in that image. Would you like to scan it as a bill photo with OCR instead?',
          [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Use Bill OCR',
              onPress: () =>
                router.replace({
                  pathname: '/scanner/preview',
                  params: {
                    imageUri: uri,
                    ...(appendToBillDraft ? { appendToBillDraft } : {}),
                    ...(docType ? { docType } : {}),
                  },
                }),
            },
          ]
        );
        return;
      }

      router.replace({
        pathname: '/scanner/preview',
        params: {
          imageUri: uri,
          ...(appendToBillDraft ? { appendToBillDraft } : {}),
          ...(docType ? { docType } : {}),
        },
      });
    } catch {
      Alert.alert('Import Failed', 'Could not scan or open the selected image.');
    } finally {
      deleteTempFileQuietly(tempNormalizedUri);
      setBusyGallery(false);
    }
  };

  if (!permission) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text style={[styles.permText, { color: colors.textSecondary }]}>
            Checking camera permission...
          </Text>
        </View>
      </Screen>
    );
  }

  if (!permission.granted) {
    return (
      <Screen>
        <View style={styles.center}>
          <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
            <Ionicons name="qr-code-outline" size={44} color={colors.primary} />
          </View>
          <Text style={[styles.permTitle, { color: colors.text }]}>
            Camera Permission Required
          </Text>
          <Text style={[styles.permText, { color: colors.textSecondary }]}>
            BillKeeper uses your camera only to scan QR codes, barcodes, or paper receipts. Images stay on your device.
          </Text>
          <View style={styles.permActions}>
            {permission.canAskAgain ? (
              <Button title="Allow Camera" onPress={() => void requestPermission()} />
            ) : (
              <Button
                title="Open Android Settings"
                onPress={() => void Linking.openSettings()}
              />
            )}
            <Button title="Go Back" variant="outline" onPress={() => router.back()} />
          </View>
        </View>
      </Screen>
    );
  }

  const bracketColor = detectedQr ? colors.secondary : colors.primary;

  return (
    <View style={styles.root}>
      <CameraView
        ref={cameraRef}
        style={StyleSheet.absoluteFill}
        facing="back"
        autofocus="on"
        enableTorch={torchOn}
        flash={scanMode === 'photo' ? flash : 'off'}
        zoom={zoomed ? 0.22 : 0}
        barcodeScannerSettings={
          scanMode === 'qr' ? { barcodeTypes: SCAN_BARCODE_TYPES } : undefined
        }
        onBarcodeScanned={
          scanMode === 'qr' && !detectedQr ? handleBarcodeScanned : undefined
        }
      />

      {/* GPay-style Dark Cutout Scrim */}
      <View style={[StyleSheet.absoluteFill, styles.overlayWrap]} pointerEvents="box-none">
        <View style={styles.scrimTop} pointerEvents="box-none">
          <View style={styles.topBar}>
            <Pressable
              onPress={() => router.back()}
              style={styles.circleBtn}
              accessibilityLabel="Close scanner"
            >
              <Ionicons name="close" size={23} color="#FFFFFF" />
            </Pressable>

            <View style={styles.topPill}>
              <Ionicons
                name={scanMode === 'qr' ? 'qr-code-outline' : 'document-text-outline'}
                size={14}
                color="#FFFFFF"
              />
              <Text style={styles.topPillText}>
                {scanMode === 'qr' ? 'Scan any QR or barcode' : 'Align receipt inside frame'}
              </Text>
            </View>

            <Pressable
              onPress={() => setZoomed((z) => !z)}
              style={[
                styles.circleBtn,
                zoomed && { backgroundColor: colors.primary },
              ]}
              accessibilityLabel={zoomed ? 'Reset zoom to 1x' : 'Zoom in 2x'}
            >
              <Text style={styles.zoomText}>{zoomed ? '2x' : '1x'}</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.middleRow, { height: boxHeight }]} pointerEvents="none">
          <View style={styles.scrimSide} />
          <View style={[styles.viewfinder, { width: boxWidth, height: boxHeight }]}>
            <View style={[styles.corner, styles.cornerTL, { borderColor: bracketColor }]} />
            <View style={[styles.corner, styles.cornerTR, { borderColor: bracketColor }]} />
            <View style={[styles.corner, styles.cornerBL, { borderColor: bracketColor }]} />
            <View style={[styles.corner, styles.cornerBR, { borderColor: bracketColor }]} />

            {scanMode === 'qr' && !detectedQr ? (
              <Animated.View
                style={[
                  styles.scanBeam,
                  { backgroundColor: colors.primary },
                  beamStyle,
                ]}
              />
            ) : null}
          </View>
          <View style={styles.scrimSide} />
        </View>

        <View style={styles.scrimBottom} pointerEvents="box-none">
          {/* GPay-style Upload from Gallery Pill */}
          {!detectedQr ? (
            <Pressable
              onPress={() => void handleUploadFromGallery()}
              disabled={busyGallery}
              style={styles.galleryPill}
              accessibilityRole="button"
              accessibilityLabel="Upload from gallery"
            >
              <Ionicons name="images-outline" size={17} color="#FFFFFF" />
              <Text style={styles.galleryPillText}>
                {busyGallery ? 'Scanning image...' : 'Upload from gallery'}
              </Text>
            </Pressable>
          ) : null}

          {detectedQr ? (
            <Card style={styles.resultCard}>
              <View style={styles.resultHeader}>
                <Badge
                  label={detectedQr.badgeLabel}
                  tone={
                    detectedQr.kind === 'gst_invoice' || detectedQr.kind === 'warranty_qr'
                      ? 'success'
                      : detectedQr.kind === 'unsupported' || detectedQr.isPaymentOnly
                        ? 'warning'
                        : 'primary'
                  }
                />
                <Pressable onPress={handleResetScan} hitSlop={8}>
                  <Ionicons name="close-circle-outline" size={22} color={colors.textMuted} />
                </Pressable>
              </View>
              <Text style={[styles.resultTitle, { color: colors.text }]} numberOfLines={1}>
                {detectedQr.summaryTitle}
              </Text>
              <Text style={[styles.resultSub, { color: colors.textSecondary }]} numberOfLines={2}>
                {detectedQr.isPaymentOnly
                  ? `${detectedQr.summarySubtitle} • Payment QR only — add invoice & product details next`
                  : detectedQr.summarySubtitle}
              </Text>
              <View style={styles.resultActions}>
                <Button
                  title={
                    detectedQr.kind === 'unsupported'
                      ? 'Enter Manually'
                      : detectedQr.isPaymentOnly
                        ? 'Continue to Add Details'
                        : 'Review & Save Bill'
                  }
                  onPress={() => void handleUseQrResult()}
                  style={styles.resultPrimaryBtn}
                />
                <Button
                  title="Scan Again"
                  variant="outline"
                  onPress={handleResetScan}
                  fullWidth={false}
                />
              </View>
            </Card>
          ) : (
            <View style={styles.dockWrap}>
              {/* Mode Switcher */}
              <View style={styles.modeSwitch}>
                <Pressable
                  onPress={() => handleSwitchMode('qr')}
                  style={[
                    styles.modeTab,
                    scanMode === 'qr' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Ionicons
                    name="qr-code-outline"
                    size={15}
                    color={scanMode === 'qr' ? '#FFFFFF' : 'rgba(255,255,255,0.75)'}
                  />
                  <Text
                    style={[
                      styles.modeText,
                      { color: scanMode === 'qr' ? '#FFFFFF' : 'rgba(255,255,255,0.75)' },
                    ]}
                  >
                    QR & Barcode
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => handleSwitchMode('photo')}
                  style={[
                    styles.modeTab,
                    scanMode === 'photo' && { backgroundColor: colors.primary },
                  ]}
                >
                  <Ionicons
                    name="camera-outline"
                    size={15}
                    color={scanMode === 'photo' ? '#FFFFFF' : 'rgba(255,255,255,0.75)'}
                  />
                  <Text
                    style={[
                      styles.modeText,
                      { color: scanMode === 'photo' ? '#FFFFFF' : 'rgba(255,255,255,0.75)' },
                    ]}
                  >
                    Bill Photo
                  </Text>
                </Pressable>
              </View>

              <View style={styles.controlsRow}>
                <Pressable
                  onPress={() => setTorchOn((prev) => !prev)}
                  style={[
                    styles.sideActionBtn,
                    torchOn && { backgroundColor: colors.primary },
                  ]}
                  accessibilityLabel={torchOn ? 'Turn torch off' : 'Turn torch on'}
                >
                  <Ionicons
                    name={torchOn ? 'flashlight' : 'flashlight-outline'}
                    size={22}
                    color="#FFFFFF"
                  />
                </Pressable>

                {scanMode === 'photo' ? (
                  <Pressable
                    onPress={() => void handleCapturePhoto()}
                    disabled={capturing}
                    style={({ pressed }) => [
                      styles.shutterOuter,
                      pressed && { transform: [{ scale: 0.94 }] },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel="Capture bill photo"
                  >
                    <View style={styles.shutterInner} />
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => handleSwitchMode('photo')}
                    style={styles.qrPhotoBtn}
                    accessibilityRole="button"
                    accessibilityLabel="Switch to photo receipt capture"
                  >
                    <Ionicons name="camera" size={22} color="#FFFFFF" />
                    <Text style={styles.qrPhotoText}>Photo OCR</Text>
                  </Pressable>
                )}

                {scanMode === 'photo' ? (
                  <Pressable
                    onPress={() =>
                      setFlash((prev) =>
                        prev === 'off' ? 'on' : prev === 'on' ? 'auto' : 'off'
                      )
                    }
                    style={styles.sideActionBtn}
                    accessibilityLabel={`Capture flash ${flash}`}
                  >
                    <Ionicons
                      name={
                        flash === 'on'
                          ? 'flash'
                          : flash === 'auto'
                            ? 'flash-outline'
                            : 'flash-off'
                      }
                      size={20}
                      color="#FFFFFF"
                    />
                  </Pressable>
                ) : (
                  <View style={styles.sideSpacer} />
                )}
              </View>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

const SCRIM_COLOR = 'rgba(15, 14, 12, 0.62)';

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#000000',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.xl,
  },
  iconBox: {
    width: 88,
    height: 88,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: SPACING.lg,
  },
  permTitle: {
    ...TYPOGRAPHY.h1,
    textAlign: 'center',
    marginBottom: SPACING.sm,
  },
  permText: {
    ...TYPOGRAPHY.body,
    textAlign: 'center',
    marginBottom: SPACING.xl,
  },
  permActions: {
    width: '100%',
    gap: SPACING.md,
  },
  overlayWrap: {
    justifyContent: 'space-between',
  },
  scrimTop: {
    flex: 1,
    backgroundColor: SCRIM_COLOR,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 52,
    paddingHorizontal: SPACING.lg,
  },
  circleBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(29, 27, 24, 0.68)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  zoomText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  topPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(29, 27, 24, 0.72)',
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  topPillText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.small,
  },
  middleRow: {
    flexDirection: 'row',
  },
  scrimSide: {
    flex: 1,
    backgroundColor: SCRIM_COLOR,
  },
  viewfinder: {
    position: 'relative',
    overflow: 'hidden',
  },
  corner: {
    position: 'absolute',
    width: 28,
    height: 28,
    borderWidth: 4,
  },
  cornerTL: {
    top: 0,
    left: 0,
    borderRightWidth: 0,
    borderBottomWidth: 0,
    borderTopLeftRadius: 16,
  },
  cornerTR: {
    top: 0,
    right: 0,
    borderLeftWidth: 0,
    borderBottomWidth: 0,
    borderTopRightRadius: 16,
  },
  cornerBL: {
    bottom: 0,
    left: 0,
    borderRightWidth: 0,
    borderTopWidth: 0,
    borderBottomLeftRadius: 16,
  },
  cornerBR: {
    bottom: 0,
    right: 0,
    borderLeftWidth: 0,
    borderTopWidth: 0,
    borderBottomRightRadius: 16,
  },
  scanBeam: {
    position: 'absolute',
    left: 12,
    right: 12,
    top: 10,
    height: 2.5,
    borderRadius: 2,
    opacity: 0.9,
  },
  scrimBottom: {
    flex: 1.25,
    backgroundColor: SCRIM_COLOR,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: SPACING.xl,
    paddingBottom: 34,
    paddingHorizontal: SPACING.lg,
  },
  galleryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    paddingHorizontal: SPACING.lg,
    paddingVertical: 10,
    borderRadius: RADII.full,
  },
  galleryPillText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.captionMedium,
  },
  dockWrap: {
    width: '100%',
    alignItems: 'center',
    gap: SPACING.lg,
  },
  modeSwitch: {
    flexDirection: 'row',
    backgroundColor: 'rgba(29, 27, 24, 0.78)',
    borderRadius: RADII.full,
    padding: 4,
    gap: 4,
  },
  modeTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md + 2,
    paddingVertical: 7,
    borderRadius: RADII.full,
  },
  modeText: {
    ...TYPOGRAPHY.small,
  },
  controlsRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
  },
  sideActionBtn: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sideSpacer: {
    width: 48,
    height: 48,
  },
  shutterOuter: {
    width: 74,
    height: 74,
    borderRadius: 37,
    borderWidth: 4,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInner: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: '#FFFFFF',
  },
  qrPhotoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: RADII.full,
    paddingHorizontal: SPACING.lg,
    height: 48,
  },
  qrPhotoText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.captionMedium,
  },
  resultCard: {
    width: '100%',
    padding: SPACING.lg,
  },
  resultHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  resultTitle: {
    ...TYPOGRAPHY.h2,
  },
  resultSub: {
    ...TYPOGRAPHY.caption,
    marginTop: 4,
    marginBottom: SPACING.md,
  },
  resultActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  resultPrimaryBtn: {
    flex: 1,
  },
});
