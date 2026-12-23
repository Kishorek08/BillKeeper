import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { Card, Screen } from '@/components/ui';
import { savePdfAttachment } from '@/services/storage/attachmentService';
import { clearBillDraft, createEmptyBillDraft } from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function ScanTabScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);
  const [busy, setBusy] = useState(false);

  const resetAndLaunch = async (fn: () => void | Promise<void>) => {
    if (user?.uid) {
      await clearBillDraft(user.uid);
    }
    setActiveDraft(null);
    await fn();
  };

  const handleCameraPhotoScan = (docType: 'invoice' | 'warranty_card' = 'invoice') => {
    void resetAndLaunch(() => {
      router.push({
        pathname: '/scanner/camera',
        params: { initialMode: 'photo', docType },
      });
    });
  };

  const handleCameraQrScan = () => {
    void resetAndLaunch(() => {
      router.push({ pathname: '/scanner/camera', params: { initialMode: 'qr' } });
    });
  };

  const handleGalleryPick = async (docType: 'invoice' | 'warranty_card' = 'invoice') => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(
          'Gallery Access Needed',
          'BillKeeper accesses only the receipt or warranty photo you select.'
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
      await resetAndLaunch(() => {
        router.push({
          pathname: '/scanner/preview',
          params: { imageUri: result.assets[0]!.uri, docType },
        });
      });
    } catch {
      Alert.alert('Import Failed', 'Could not open your photo gallery.');
    }
  };

  const handlePdfImport = async (docType: 'invoice' | 'warranty_card' = 'invoice') => {
    if (!user?.uid) return;
    setBusy(true);
    try {
      suppressAutoLockForExternalFlow();
      const picked = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (picked.canceled || !picked.assets[0]?.uri) return;

      const asset = picked.assets[0];
      const stored = await savePdfAttachment({
        uid: user.uid,
        sourceUri: asset.uri,
        originalName: asset.name,
      });

      await resetAndLaunch(() => {
        router.push({
          pathname: '/scanner/processing',
          params: {
            mode: 'pdf',
            docType,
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

  const handleWarrantyImport = () => {
    Alert.alert('Import Warranty Document', 'Choose how you want to add your warranty card or certificate:', [
      { text: 'Scan with Camera', onPress: () => handleCameraPhotoScan('warranty_card') },
      { text: 'Pick Image from Gallery', onPress: () => void handleGalleryPick('warranty_card') },
      { text: 'Import Warranty PDF', onPress: () => void handlePdfImport('warranty_card') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const handleManualEntry = () => {
    void resetAndLaunch(() => {
      setActiveDraft(createEmptyBillDraft());
      router.push('/bills/new');
    });
  };

  return (
    <Screen scroll>
      <View style={styles.headerBlock}>
        <Text style={[styles.title, { color: colors.text }]}>Add a Bill</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Scan receipts, invoices, QRs, or warranty cards offline.
        </Text>
      </View>

      {/* Primary Intelligent Scanner Hero */}
      <Pressable
        onPress={() => handleCameraPhotoScan('invoice')}
        disabled={busy}
        style={({ pressed }) => [
          styles.heroScanner,
          {
            backgroundColor: colors.heroCard,
            opacity: pressed ? 0.92 : 1,
          },
        ]}
        accessibilityRole="button"
        accessibilityLabel="Scan receipt with camera"
      >
        <View style={styles.heroTopRow}>
          <View style={styles.heroIconWrap}>
            <Ionicons name="scan" size={26} color="#FFFFFF" />
          </View>
          <View style={styles.offlineBadge}>
            <Ionicons name="flash-outline" size={13} color="#34D399" />
            <Text style={styles.offlineBadgeText}>On-Device OCR</Text>
          </View>
        </View>

        <Text style={styles.heroTitle}>Scan Receipt with Camera</Text>
        <Text style={styles.heroSub}>
          Auto-extracts merchant, invoice no., GSTIN, totals & warranty details
        </Text>

        <View style={[styles.heroCta, { backgroundColor: colors.primary }]}>
          <Ionicons name="camera-outline" size={18} color="#FFFFFF" />
          <Text style={styles.heroCtaText}>Open Smart Scanner</Text>
          <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
        </View>
      </Pressable>

      {/* Compact Secondary Import Methods */}
      <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>OTHER IMPORT METHODS</Text>
      <View style={styles.grid}>
        <CompactImportTile
          icon="images-outline"
          title="Gallery Photo"
          subtitle="Receipt image"
          accent={colors.secondary}
          tint={colors.secondarySoft}
          onPress={() => void handleGalleryPick('invoice')}
          disabled={busy}
        />
        <CompactImportTile
          icon="document-text-outline"
          title="PDF Invoice"
          subtitle="GST & e-bills"
          accent={colors.warning}
          tint={colors.warningSoft}
          onPress={() => void handlePdfImport('invoice')}
          disabled={busy}
        />
        <CompactImportTile
          icon="qr-code-outline"
          title="QR & Barcode"
          subtitle="Product & GST"
          accent={colors.primary}
          tint={colors.primarySoft}
          onPress={handleCameraQrScan}
          disabled={busy}
        />
        <CompactImportTile
          icon="shield-checkmark-outline"
          title="Warranty Doc"
          subtitle="Card or PDF"
          accent={colors.info}
          tint={colors.infoSoft}
          onPress={handleWarrantyImport}
          disabled={busy}
        />
      </View>

      {/* Streamlined Manual Entry Row */}
      <Card onPress={handleManualEntry} style={styles.manualRow}>
        <View style={styles.manualInner}>
          <View style={[styles.manualIcon, { backgroundColor: colors.surfaceMuted }]}>
            <Ionicons name="create-outline" size={19} color={colors.text} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.manualTitle, { color: colors.text }]}>Enter Details Manually</Text>
            <Text style={[styles.manualSub, { color: colors.textSecondary }]}>
              Type merchant, items, warranty & return period
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </View>
      </Card>

      <View style={styles.privacyFooter}>
        <Ionicons name="lock-closed-outline" size={14} color={colors.textMuted} />
        <Text style={[styles.privacyText, { color: colors.textMuted }]}>
          Original receipt photos & PDFs stay strictly on this device.
        </Text>
      </View>
    </Screen>
  );
}

function CompactImportTile({
  icon,
  title,
  subtitle,
  accent,
  tint,
  onPress,
  disabled,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle: string;
  accent: string;
  tint: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Card onPress={disabled ? undefined : onPress} style={styles.gridTile}>
      <View style={[styles.tileIcon, { backgroundColor: tint }]}>
        <Ionicons name={icon} size={20} color={accent} />
      </View>
      <Text style={[styles.tileTitle, { color: colors.text }]} numberOfLines={1}>
        {title}
      </Text>
      <Text style={[styles.tileSub, { color: colors.textSecondary }]} numberOfLines={1}>
        {subtitle}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  headerBlock: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.display,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 3,
  },
  heroScanner: {
    borderRadius: RADII.xl,
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
    gap: SPACING.sm,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.xs,
  },
  heroIconWrap: {
    width: 46,
    height: 46,
    borderRadius: RADII.md,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  offlineBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  offlineBadgeText: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
  },
  heroTitle: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.h1,
  },
  heroSub: {
    color: '#CBD5E1',
    ...TYPOGRAPHY.caption,
    lineHeight: 19,
  },
  heroCta: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SPACING.sm,
    height: 48,
    borderRadius: RADII.md,
    marginTop: SPACING.sm,
  },
  heroCtaText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.bodyMedium,
    fontWeight: '700',
  },
  sectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: SPACING.sm,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm + 2,
    marginBottom: SPACING.md,
  },
  gridTile: {
    width: '48.2%',
    padding: SPACING.md,
    gap: 4,
  },
  tileIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  tileTitle: {
    ...TYPOGRAPHY.h3,
  },
  tileSub: {
    ...TYPOGRAPHY.small,
  },
  manualRow: {
    padding: SPACING.md,
    marginBottom: SPACING.lg,
  },
  manualInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  manualIcon: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  manualTitle: {
    ...TYPOGRAPHY.bodyMedium,
    fontWeight: '600',
  },
  manualSub: {
    ...TYPOGRAPHY.small,
  },
  privacyFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: SPACING.xl,
  },
  privacyText: {
    ...TYPOGRAPHY.small,
  },
});
