import React, { useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import * as ImageManipulator from 'expo-image-manipulator';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import { processAndSaveImageAttachment } from '@/services/storage/attachmentService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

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
  const [compress, setCompress] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleRotate = async () => {
    if (!currentUri) return;
    setBusy(true);
    try {
      const res = await ImageManipulator.manipulateAsync(
        currentUri,
        [{ rotate: 90 }],
        { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG }
      );
      setCurrentUri(res.uri);
      setImageDims({ width: res.width, height: res.height });
    } catch {
      Alert.alert('Rotate Failed', 'Could not rotate image.');
    } finally {
      setBusy(false);
    }
  };

  const handleTrimMargins = async () => {
    if (!currentUri) return;
    setBusy(true);
    try {
      const dims =
        imageDims ??
        (await new Promise<{ width: number; height: number }>((resolve, reject) => {
          Image.getSize(
            currentUri,
            (width, height) => resolve({ width, height }),
            reject
          );
        }));
      const marginX = Math.round(dims.width * 0.07);
      const marginY = Math.round(dims.height * 0.07);
      const res = await ImageManipulator.manipulateAsync(
        currentUri,
        [
          {
            crop: {
              originX: marginX,
              originY: marginY,
              width: Math.max(100, dims.width - marginX * 2),
              height: Math.max(100, dims.height - marginY * 2),
            },
          },
        ],
        { compress: 0.95, format: ImageManipulator.SaveFormat.JPEG }
      );
      setCurrentUri(res.uri);
      setImageDims({ width: res.width, height: res.height });
    } catch {
      Alert.alert('Crop Failed', 'Could not crop image margins.');
    } finally {
      setBusy(false);
    }
  };

  const handleProceed = async () => {
    if (!user?.uid || !currentUri) return;
    setBusy(true);
    try {
      const saved = await processAndSaveImageAttachment({
        uid: user.uid,
        sourceUri: currentUri,
        compress,
      });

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

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Review Receipt Image</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.previewCard} padded={false}>
        {currentUri ? (
          <Image
            source={{ uri: currentUri }}
            style={styles.previewImage}
            resizeMode="contain"
          />
        ) : (
          <View style={styles.missing}>
            <Text style={{ color: colors.textSecondary }}>Image unavailable</Text>
          </View>
        )}
      </Card>

      <View style={styles.toolsRow}>
        <Pressable
          onPress={() => void handleRotate()}
          disabled={busy}
          style={[styles.toolBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="refresh-outline" size={20} color={colors.primary} />
          <Text style={[styles.toolText, { color: colors.text }]}>Rotate 90°</Text>
        </Pressable>

        <Pressable
          onPress={() => void handleTrimMargins()}
          disabled={busy}
          style={[styles.toolBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="crop-outline" size={20} color={colors.primary} />
          <Text style={[styles.toolText, { color: colors.text }]}>Trim Edges</Text>
        </Pressable>

        <Pressable
          onPress={() => setCompress((prev) => !prev)}
          style={[
            styles.toolBtn,
            {
              backgroundColor: compress ? colors.primarySoft : colors.surface,
              borderColor: compress ? colors.primary : colors.border,
            },
          ]}
        >
          <Ionicons
            name="resize-outline"
            size={20}
            color={compress ? colors.primary : colors.textSecondary}
          />
          <Text style={[styles.toolText, { color: colors.text }]}>
            {compress ? 'Compact' : 'Original'}
          </Text>
        </Pressable>
      </View>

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
  previewImage: {
    width: '100%',
    height: '100%',
  },
  missing: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  toolsRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  toolBtn: {
    flex: 1,
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingVertical: SPACING.sm + 2,
    alignItems: 'center',
    gap: 4,
  },
  toolText: {
    ...TYPOGRAPHY.small,
  },
  footer: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  halfBtn: {
    flex: 1,
  },
});
