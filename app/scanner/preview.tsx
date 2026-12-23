import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImageManipulator from 'expo-image-manipulator';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import {
  createHighResOcrImage,
  processAndSaveImageAttachment,
} from '@/services/storage/attachmentService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

interface NormalizedCrop {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const DEFAULT_CROP: NormalizedCrop = {
  left: 0.06,
  top: 0.06,
  right: 0.94,
  bottom: 0.94,
};

const MIN_CROP_SPAN = 0.16;

type CornerKey = 'tl' | 'tr' | 'bl' | 'br';

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function CropCornerHandle({
  corner,
  style,
  onStart,
  onDrag,
  children,
}: {
  corner: CornerKey;
  style: StyleProp<ViewStyle>;
  onStart: () => void;
  onDrag: (corner: CornerKey, dxPx: number, dyPx: number) => void;
  children: React.ReactNode;
}) {
  const gesture = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .onStart(() => onStart())
        .onUpdate((e) => onDrag(corner, e.translationX, e.translationY)),
    [corner, onStart, onDrag]
  );

  return (
    <GestureDetector gesture={gesture}>
      <View style={style}>{children}</View>
    </GestureDetector>
  );
}

export default function AttachmentPreviewScreen() {
  const { colors } = useTheme();
  const { imageUri, appendToBillDraft, docType } = useLocalSearchParams<{
    imageUri: string;
    appendToBillDraft?: string;
    docType?: 'invoice' | 'warranty_card';
  }>();
  const user = useAuthStore((s) => s.user);
  const activeDraft = useVaultStore((s) => s.activeDraft);
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);

  const [currentUri, setCurrentUri] = useState(imageUri ?? '');
  const [imageDims, setImageDims] = useState<{ width: number; height: number } | null>(null);
  const [rotationDeg, setRotationDeg] = useState(0);
  const [cropMode, setCropMode] = useState(false);
  const [cropBox, setCropBox] = useState<NormalizedCrop>(DEFAULT_CROP);
  const [frameSize, setFrameSize] = useState({ width: 0, height: 0 });
  const [imageError, setImageError] = useState(false);
  const [busy, setBusy] = useState(false);

  const animatedRotation = useSharedValue(0);
  const cropStartRef = useRef<NormalizedCrop>(DEFAULT_CROP);
  const cropBoxRef = useRef<NormalizedCrop>(DEFAULT_CROP);
  const displayedRectRef = useRef({ x: 0, y: 0, width: 1, height: 1 });

  useEffect(() => {
    cropBoxRef.current = cropBox;
  }, [cropBox]);

  // Normalize incoming content:// or rotated camera URIs once so Image preview & dimensions are rock-solid
  useEffect(() => {
    let active = true;
    async function init() {
      if (!imageUri) return;
      try {
        const prepared = await createHighResOcrImage(imageUri);
        if (!active) return;
        setCurrentUri(prepared.uri);
        setImageDims({ width: prepared.width, height: prepared.height });
        setImageError(false);
      } catch {
        if (!active) return;
        setCurrentUri(imageUri);
        Image.getSize(
          imageUri,
          (width, height) => {
            if (active) setImageDims({ width, height });
          },
          () => undefined
        );
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [imageUri]);

  const rotationStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${animatedRotation.value}deg` }],
  }));

  // Compute displayed image bounds inside previewCard for resizeMode="contain"
  const displayedRect = useMemo(() => {
    const fw = frameSize.width;
    const fh = frameSize.height;
    const iw = imageDims?.width ?? fw;
    const ih = imageDims?.height ?? fh;
    if (fw <= 0 || fh <= 0 || iw <= 0 || ih <= 0) {
      return { x: 0, y: 0, width: fw, height: fh };
    }
    const scale = Math.min(fw / iw, fh / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    return {
      x: (fw - dw) / 2,
      y: (fh - dh) / 2,
      width: dw,
      height: dh,
    };
  }, [frameSize, imageDims]);

  useEffect(() => {
    displayedRectRef.current = displayedRect;
  }, [displayedRect]);

  const commitPendingRotationIfNeeded = async (): Promise<{
    uri: string;
    dims: { width: number; height: number } | null;
  }> => {
    const mod = ((rotationDeg % 360) + 360) % 360;
    if (mod === 0 || !currentUri) {
      return { uri: currentUri, dims: imageDims };
    }
    const res = await ImageManipulator.manipulateAsync(currentUri, [{ rotate: mod }], {
      compress: 0.96,
      format: ImageManipulator.SaveFormat.JPEG,
    });
    const nextDims = { width: res.width, height: res.height };
    setCurrentUri(res.uri);
    setImageDims(nextDims);
    setRotationDeg(0);
    animatedRotation.value = 0;
    return { uri: res.uri, dims: nextDims };
  };

  const handleRotateSmooth = () => {
    if (!currentUri || busy) return;
    if (cropMode) {
      setCropMode(false);
    }
    const next = rotationDeg + 90;
    setRotationDeg(next);
    animatedRotation.value = withTiming(next, {
      duration: 220,
      easing: Easing.out(Easing.cubic),
    });
  };

  const handleToggleCropMode = async () => {
    if (!currentUri || busy) return;
    if (cropMode) {
      setCropMode(false);
      return;
    }
    setBusy(true);
    try {
      await commitPendingRotationIfNeeded();
      setCropBox(DEFAULT_CROP);
      setCropMode(true);
    } catch {
      Alert.alert('Preview Error', 'Could not prepare image for edge trimming.');
    } finally {
      setBusy(false);
    }
  };

  const applyCropBoxToUri = async (
    targetUri: string,
    dims: { width: number; height: number } | null
  ): Promise<string> => {
    const resolvedDims =
      dims ??
      (await new Promise<{ width: number; height: number }>((resolve, reject) => {
        Image.getSize(
          targetUri,
          (width, height) => resolve({ width, height }),
          reject
        );
      }));

    const originX = Math.max(0, Math.round(cropBox.left * resolvedDims.width));
    const originY = Math.max(0, Math.round(cropBox.top * resolvedDims.height));
    const cropW = Math.min(
      resolvedDims.width - originX,
      Math.max(80, Math.round((cropBox.right - cropBox.left) * resolvedDims.width))
    );
    const cropH = Math.min(
      resolvedDims.height - originY,
      Math.max(80, Math.round((cropBox.bottom - cropBox.top) * resolvedDims.height))
    );

    const cropped = await ImageManipulator.manipulateAsync(
      targetUri,
      [{ crop: { originX, originY, width: cropW, height: cropH } }],
      { compress: 0.96, format: ImageManipulator.SaveFormat.JPEG }
    );
    setCurrentUri(cropped.uri);
    setImageDims({ width: cropped.width, height: cropped.height });
    return cropped.uri;
  };

  const handleApplyCrop = async () => {
    if (!currentUri || busy) return;
    setBusy(true);
    try {
      await applyCropBoxToUri(currentUri, imageDims);
      setCropMode(false);
      setCropBox(DEFAULT_CROP);
    } catch {
      Alert.alert('Crop Failed', 'Could not trim the selected edges.');
    } finally {
      setBusy(false);
    }
  };

  const handleCropDragStart = useCallback(() => {
    cropStartRef.current = cropBoxRef.current;
  }, []);

  const handleCropDrag = useCallback((corner: CornerKey, dxPx: number, dyPx: number) => {
    const rect = displayedRectRef.current;
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    const dx = dxPx / w;
    const dy = dyPx / h;
    const start = cropStartRef.current;

    setCropBox({
      left:
        corner === 'tl' || corner === 'bl'
          ? clamp(start.left + dx, 0, start.right - MIN_CROP_SPAN)
          : start.left,
      right:
        corner === 'tr' || corner === 'br'
          ? clamp(start.right + dx, start.left + MIN_CROP_SPAN, 1)
          : start.right,
      top:
        corner === 'tl' || corner === 'tr'
          ? clamp(start.top + dy, 0, start.bottom - MIN_CROP_SPAN)
          : start.top,
      bottom:
        corner === 'bl' || corner === 'br'
          ? clamp(start.bottom + dy, start.top + MIN_CROP_SPAN, 1)
          : start.bottom,
    });
  }, []);

  const handleProceed = async () => {
    if (!user?.uid || !currentUri) return;
    setBusy(true);
    try {
      let sourceForSave = currentUri;
      let dimsForSave = imageDims;
      if (cropMode) {
        sourceForSave = await applyCropBoxToUri(currentUri, imageDims);
        dimsForSave = null;
        setCropMode(false);
      }

      const modRot = ((rotationDeg % 360) + 360) % 360;
      const saved = await processAndSaveImageAttachment({
        uid: user.uid,
        sourceUri: sourceForSave,
        rotationDegrees: modRot,
        compress: true,
      });
      void dimsForSave;

      const meta = {
        attachmentId: saved.attachmentId,
        fileName: saved.fileName,
        mimeType: saved.mimeType,
        sizeBytes: saved.sizeBytes,
        kind: saved.kind,
        createdAt: saved.createdAt,
      };

      if (appendToBillDraft === 'true' && activeDraft) {
        setActiveDraft({
          ...activeDraft,
          attachments: [...activeDraft.attachments, meta],
        });
        router.back();
        return;
      }

      router.replace({
        pathname: '/scanner/processing',
        params: {
          mode: 'image',
          localUri: saved.localUri,
          attachmentJson: JSON.stringify(meta),
          ...(docType ? { docType } : {}),
        },
      });
    } catch (err) {
      Alert.alert(
        'Save Failed',
        err instanceof Error ? err.message : 'Unable to save bill image locally.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleFrameLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width !== frameSize.width || height !== frameSize.height) {
      setFrameSize({ width, height });
    }
  };

  const cropPx = {
    left: displayedRect.x + cropBox.left * displayedRect.width,
    top: displayedRect.y + cropBox.top * displayedRect.height,
    width: (cropBox.right - cropBox.left) * displayedRect.width,
    height: (cropBox.bottom - cropBox.top) * displayedRect.height,
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>
          {cropMode ? 'Drag Corners to Trim' : 'Review Document'}
        </Text>
        <View style={{ width: 24 }} />
      </View>

      <Card
        style={[
          styles.previewCard,
          { backgroundColor: '#0A0A0A', borderColor: colors.border },
        ]}
        padded={false}
      >
        <View style={styles.previewInner} onLayout={handleFrameLayout}>
          {currentUri && !imageError ? (
            <Animated.View style={[styles.animatedImgWrap, rotationStyle]}>
              <Image
                key={currentUri}
                source={{ uri: currentUri }}
                style={styles.previewImage}
                resizeMode="contain"
                onError={() => setImageError(true)}
              />
            </Animated.View>
          ) : (
            <View style={styles.missing}>
              <Ionicons name="image-outline" size={40} color="#71717A" />
              <Text style={{ color: '#A1A1AA', marginTop: 8 }}>
                {imageError ? 'Could not display image preview' : 'Image unavailable'}
              </Text>
            </View>
          )}

          {/* Camera-Style Interactive Crop Overlay */}
          {cropMode && frameSize.width > 0 ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
              <View
                style={[styles.dimMask, { top: 0, left: 0, right: 0, height: cropPx.top }]}
                pointerEvents="none"
              />
              <View
                style={[
                  styles.dimMask,
                  { top: cropPx.top + cropPx.height, left: 0, right: 0, bottom: 0 },
                ]}
                pointerEvents="none"
              />
              <View
                style={[
                  styles.dimMask,
                  { top: cropPx.top, left: 0, width: cropPx.left, height: cropPx.height },
                ]}
                pointerEvents="none"
              />
              <View
                style={[
                  styles.dimMask,
                  {
                    top: cropPx.top,
                    left: cropPx.left + cropPx.width,
                    right: 0,
                    height: cropPx.height,
                  },
                ]}
                pointerEvents="none"
              />

              <View
                style={[
                  styles.cropRect,
                  {
                    left: cropPx.left,
                    top: cropPx.top,
                    width: cropPx.width,
                    height: cropPx.height,
                    borderColor: colors.primary,
                  },
                ]}
                pointerEvents="none"
              >
                <View style={[styles.gridLineH, { top: '33.3%' }]} />
                <View style={[styles.gridLineH, { top: '66.6%' }]} />
                <View style={[styles.gridLineV, { left: '33.3%' }]} />
                <View style={[styles.gridLineV, { left: '66.6%' }]} />
              </View>

              <CropCornerHandle
                corner="tl"
                onStart={handleCropDragStart}
                onDrag={handleCropDrag}
                style={[
                  styles.handleTouch,
                  { left: cropPx.left - 18, top: cropPx.top - 18 },
                ]}
              >
                <View style={[styles.cornerVisual, styles.cTL, { borderColor: '#FFFFFF' }]} />
              </CropCornerHandle>
              <CropCornerHandle
                corner="tr"
                onStart={handleCropDragStart}
                onDrag={handleCropDrag}
                style={[
                  styles.handleTouch,
                  { left: cropPx.left + cropPx.width - 26, top: cropPx.top - 18 },
                ]}
              >
                <View style={[styles.cornerVisual, styles.cTR, { borderColor: '#FFFFFF' }]} />
              </CropCornerHandle>
              <CropCornerHandle
                corner="bl"
                onStart={handleCropDragStart}
                onDrag={handleCropDrag}
                style={[
                  styles.handleTouch,
                  { left: cropPx.left - 18, top: cropPx.top + cropPx.height - 26 },
                ]}
              >
                <View style={[styles.cornerVisual, styles.cBL, { borderColor: '#FFFFFF' }]} />
              </CropCornerHandle>
              <CropCornerHandle
                corner="br"
                onStart={handleCropDragStart}
                onDrag={handleCropDrag}
                style={[
                  styles.handleTouch,
                  {
                    left: cropPx.left + cropPx.width - 26,
                    top: cropPx.top + cropPx.height - 26,
                  },
                ]}
              >
                <View style={[styles.cornerVisual, styles.cBR, { borderColor: '#FFFFFF' }]} />
              </CropCornerHandle>
            </View>
          ) : null}
        </View>
      </Card>

      {cropMode ? (
        <View style={styles.toolsRow}>
          <Pressable
            onPress={() => {
              setCropBox(DEFAULT_CROP);
              setCropMode(false);
            }}
            disabled={busy}
            style={[styles.toolBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Ionicons name="close-outline" size={20} color={colors.textSecondary} />
            <Text style={[styles.toolText, { color: colors.text }]}>Cancel Crop</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleApplyCrop()}
            disabled={busy}
            style={[
              styles.toolBtn,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}
          >
            <Ionicons name="checkmark-outline" size={20} color={colors.primary} />
            <Text style={[styles.toolText, { color: colors.primary }]}>Apply Trim</Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.toolsRow}>
          <Pressable
            onPress={handleRotateSmooth}
            disabled={busy}
            style={[styles.toolBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Ionicons name="refresh-outline" size={20} color={colors.primary} />
            <Text style={[styles.toolText, { color: colors.text }]}>Rotate 90°</Text>
          </Pressable>

          <Pressable
            onPress={() => void handleToggleCropMode()}
            disabled={busy}
            style={[styles.toolBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Ionicons name="crop-outline" size={20} color={colors.primary} />
            <Text style={[styles.toolText, { color: colors.text }]}>Trim Edges</Text>
          </Pressable>
        </View>
      )}

      <View style={styles.footer}>
        <Button
          title="Retake"
          variant="outline"
          onPress={() =>
            router.replace({
              pathname: '/scanner/camera',
              params: {
                initialMode: 'photo',
                ...(appendToBillDraft ? { appendToBillDraft } : {}),
                ...(docType ? { docType } : {}),
              },
            })
          }
          disabled={busy}
          style={styles.halfBtn}
        />
        <Button
          title={appendToBillDraft === 'true' ? 'Attach Photo' : 'Scan & Extract'}
          onPress={() => void handleProceed()}
          loading={busy}
          style={styles.halfBtn}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
    paddingBottom: SPACING.xl,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  previewCard: {
    flex: 1,
    overflow: 'hidden',
    marginBottom: SPACING.md,
  },
  previewInner: {
    flex: 1,
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  animatedImgWrap: {
    width: '100%',
    height: '100%',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  missing: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dimMask: {
    position: 'absolute',
    backgroundColor: 'rgba(0,0,0,0.56)',
  },
  cropRect: {
    position: 'absolute',
    borderWidth: 1.5,
  },
  gridLineH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  gridLineV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.45)',
  },
  handleTouch: {
    position: 'absolute',
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cornerVisual: {
    width: 20,
    height: 20,
  },
  cTL: {
    borderTopWidth: 3.5,
    borderLeftWidth: 3.5,
    borderTopLeftRadius: 3,
  },
  cTR: {
    borderTopWidth: 3.5,
    borderRightWidth: 3.5,
    borderTopRightRadius: 3,
  },
  cBL: {
    borderBottomWidth: 3.5,
    borderLeftWidth: 3.5,
    borderBottomLeftRadius: 3,
  },
  cBR: {
    borderBottomWidth: 3.5,
    borderRightWidth: 3.5,
    borderBottomRightRadius: 3,
  },
  toolsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  toolBtn: {
    flex: 1,
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: SPACING.md,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
  },
  toolText: {
    ...TYPOGRAPHY.captionMedium,
  },
  footer: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  halfBtn: {
    flex: 1,
  },
});
