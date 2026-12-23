import React, { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import { savePdfAttachment } from '@/services/storage/attachmentService';
import {
  clearBillDraft,
  createEmptyBillDraft,
  loadBillDraft,
} from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { BillDraft } from '@/types/models';

export default function ScanTabScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const uid = user?.uid;
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);
  const [savedDraft, setSavedDraft] = useState<BillDraft | null>(null);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!uid) return;
      void loadBillDraft(uid).then(setSavedDraft);
    }, [uid])
  );

  const handleCameraQrScan = () => {
    router.push({ pathname: '/scanner/camera', params: { initialMode: 'qr' } });
  };

  const handleCameraPhotoScan = () => {
    router.push({ pathname: '/scanner/camera', params: { initialMode: 'photo' } });
  };

  const handleGalleryPick = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Gallery Access Needed',
          'BillKeeper needs access to your photos only to import the receipt image you choose.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: false,
      });

      if (result.canceled || !result.assets[0]?.uri) return;
      router.push({
        pathname: '/scanner/preview',
        params: { imageUri: result.assets[0].uri },
      });
    } catch {
      Alert.alert('Import Failed', 'Could not open your photo gallery.');
    }
  };

  const handlePdfImport = async () => {
    if (!user?.uid) return;
    setBusy(true);
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets[0]?.uri) {
        setBusy(false);
        return;
      }
      const asset = picked.assets[0];
      const stored = await savePdfAttachment({
        uid: user.uid,
        sourceUri: asset.uri,
        originalName: asset.name,
      });
      router.push({
        pathname: '/scanner/processing',
        params: {
          mode: 'pdf',
          localUri: stored.localUri,
          attachmentJson: JSON.stringify({
            attachmentId: stored.attachmentId,
            fileName: stored.fileName,
            mimeType: stored.mimeType,
            sizeBytes: stored.sizeBytes,
            kind: stored.kind,
            createdAt: stored.createdAt,
          }),
        },
      });
    } catch (err) {
      Alert.alert(
        'PDF Import Failed',
        err instanceof Error ? err.message : 'Unable to import this PDF file.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleManualEntry = () => {
    setActiveDraft(createEmptyBillDraft());
    router.push('/bills/new');
  };

  const handleResumeDraft = () => {
    if (!savedDraft) return;
    setActiveDraft(savedDraft);
    router.push('/bills/new');
  };

  const handleDiscardDraft = async () => {
    if (!user?.uid) return;
    await clearBillDraft(user.uid);
    setSavedDraft(null);
  };

  return (
    <Screen scroll>
      <Text style={[styles.title, { color: colors.text }]}>Add a Bill</Text>
      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Choose how you want to capture your purchase invoice and warranty details.
      </Text>

      {savedDraft ? (
        <Card
          style={[
            styles.draftCard,
            { backgroundColor: colors.warningSoft, borderColor: colors.warning },
          ]}
        >
          <View style={styles.draftHeader}>
            <Ionicons name="document-outline" size={20} color={colors.warning} />
            <Text style={[styles.draftTitle, { color: colors.text }]}>
              Unsaved bill draft found
            </Text>
          </View>
          <Text style={[styles.draftSub, { color: colors.textSecondary }]}>
            {savedDraft.merchantName || 'Untitled merchant'} • Resume where you left off.
          </Text>
          <View style={styles.draftActions}>
            <Button title="Resume Draft" onPress={handleResumeDraft} fullWidth={false} />
            <Button
              title="Discard"
              variant="ghost"
              onPress={() => void handleDiscardDraft()}
              fullWidth={false}
            />
          </View>
        </Card>
      ) : null}

      <View style={styles.optionsList}>
        <CaptureOptionCard
          icon="qr-code-outline"
          accent={colors.primary}
          surfaceTint={colors.primarySoft}
          title="Scan QR or Barcode"
          description="Instant GPay-style scanner for UPI merchant QRs, GST e-invoice QRs, or product barcodes."
          badge="Fastest"
          onPress={handleCameraQrScan}
        />

        <CaptureOptionCard
          icon="camera-outline"
          accent={colors.info}
          surfaceTint={colors.infoSoft}
          title="Scan Receipt with Camera"
          description="Photograph a paper receipt with crop/rotate and offline ML Kit OCR."
          onPress={handleCameraPhotoScan}
        />

        <CaptureOptionCard
          icon="images-outline"
          accent={colors.secondary}
          surfaceTint={colors.secondarySoft}
          title="Select from Gallery"
          description="Pick an existing receipt photo or screenshot from your phone and run on-device OCR."
          onPress={() => void handleGalleryPick()}
        />

        <CaptureOptionCard
          icon="document-text-outline"
          accent={colors.warning}
          surfaceTint={colors.warningSoft}
          title="Import PDF Invoice"
          description="Attach e-commerce or GST tax invoice PDFs. Extracts text locally where supported."
          onPress={() => void handlePdfImport()}
          disabled={busy}
        />

        <CaptureOptionCard
          icon="create-outline"
          accent={colors.primary}
          surfaceTint={colors.primarySoft}
          title="Enter Details Manually"
          description="Type merchant, product, warranty duration, and return period directly."
          onPress={handleManualEntry}
        />
      </View>

      <Card variant="muted" style={styles.privacyCard}>
        <View style={styles.privacyRow}>
          <Ionicons name="shield-checkmark-outline" size={20} color={colors.primary} />
          <Text style={[styles.privacyText, { color: colors.textSecondary }]}>
            On-device privacy: Bill photos and PDFs stay on your phone and are never uploaded to cloud storage. Only structured text syncs to Firestore.
          </Text>
        </View>
      </Card>
    </Screen>
  );
}

function CaptureOptionCard({
  icon,
  accent,
  surfaceTint,
  title,
  description,
  badge,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  surfaceTint: string;
  title: string;
  description: string;
  badge?: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Card onPress={disabled ? undefined : onPress} style={styles.optionCard}>
      <View style={styles.optionRow}>
        <View style={[styles.optionIcon, { backgroundColor: surfaceTint }]}>
          <Ionicons name={icon} size={23} color={accent} />
        </View>
        <View style={styles.optionText}>
          <View style={styles.optionTitleRow}>
            <Text style={[styles.optionTitle, { color: colors.text }]} numberOfLines={1}>
              {title}
            </Text>
            {badge ? (
              <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
                <Text style={[styles.badgeText, { color: colors.primary }]}>{badge}</Text>
              </View>
            ) : null}
          </View>
          <Text style={[styles.optionDesc, { color: colors.textSecondary }]}>
            {description}
          </Text>
        </View>
        <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  title: {
    ...TYPOGRAPHY.display,
    marginTop: SPACING.sm,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    marginTop: SPACING.xs,
    marginBottom: SPACING.xl,
  },
  draftCard: {
    marginBottom: SPACING.lg,
    gap: SPACING.sm,
  },
  draftHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  draftTitle: {
    ...TYPOGRAPHY.h3,
  },
  draftSub: {
    ...TYPOGRAPHY.caption,
  },
  draftActions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  optionsList: {
    gap: SPACING.md,
    marginBottom: SPACING.xl,
  },
  optionCard: {
    padding: SPACING.md + 2,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  optionIcon: {
    width: 46,
    height: 46,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: {
    flex: 1,
    gap: 4,
  },
  optionTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  optionTitle: {
    ...TYPOGRAPHY.h3,
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.full,
  },
  badgeText: {
    ...TYPOGRAPHY.small,
  },
  optionDesc: {
    ...TYPOGRAPHY.caption,
  },
  privacyCard: {
    padding: SPACING.md,
  },
  privacyRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  privacyText: {
    ...TYPOGRAPHY.caption,
    flex: 1,
  },
});
