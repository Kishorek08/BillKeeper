import React, { useMemo, useState } from 'react';
import { Alert, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { File } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Ionicons } from '@expo/vector-icons';
import { warrantyTone } from '@/components/BillCard';
import { WarrantyProgressBar } from '@/components/WarrantyProgressBar';
import { Badge, BottomSheetModal, Button, Card, ConfirmDialog, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import { PAYMENT_METHOD_LABELS } from '@/constants/config';
import { evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { exportCompleteBillPdf } from '@/services/pdf/exportService';
import { resolveLocalAttachments } from '@/services/storage/attachmentService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { billToDraft, useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatBytes, formatDateIN, formatINR } from '@/utils/formatters';

export default function BillDetailsScreen() {
  const { colors } = useTheme();
  const { billId } = useLocalSearchParams<{ billId: string }>();
  const user = useAuthStore((s) => s.user);
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );

  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();
  const toggleFavourite = useVaultStore((s) => s.toggleFavourite);
  const softDeleteBill = useVaultStore((s) => s.softDeleteBill);
  const setActiveDraft = useVaultStore((s) => s.setActiveDraft);

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmTrash, setConfirmTrash] = useState(false);
  const [busy, setBusy] = useState(false);

  const bill = bills.find((b) => b.id === billId);
  const uid = user?.uid;
  const billProducts = useMemo(
    () => products.filter((p) => p.billId === billId && !p.isDeleted),
    [products, billId]
  );
  const billClaims = useMemo(
    () => claims.filter((c) => c.billId === billId && !c.isDeleted),
    [claims, billId]
  );

  const localAttachments = useMemo(
    () => (uid && bill ? resolveLocalAttachments(uid, bill.attachments) : []),
    [uid, bill]
  );

  if (!bill) {
    return (
      <Screen>
        <View style={styles.missingWrap}>
          <Text style={[styles.missingText, { color: colors.text }]}>Bill not found.</Text>
          <Button title="Go Back" onPress={() => router.back()} fullWidth={false} />
        </View>
      </Screen>
    );
  }

  const category = getCategoryById(categories, bill.primaryCategoryId);

  const handleOpenAttachment = async (localUri: string, mimeType: string) => {
    try {
      suppressAutoLockForExternalFlow();
      const canPreview = await File.canPreview(new File(localUri)).catch(() => false);
      if (canPreview) {
        await File.preview(new File(localUri), { mimeType });
      } else if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(localUri, { mimeType });
      }
    } catch {
      Alert.alert('Preview Unavailable', 'Could not open this attachment on the device.');
    }
  };

  const handleExportPdf = async () => {
    if (!user?.uid) return;
    setBusy(true);
    suppressAutoLockForExternalFlow();
    try {
      await exportCompleteBillPdf({
        uid: user.uid,
        bill,
        products: billProducts,
        claims: billClaims,
        categories,
      });
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to create PDF.');
    } finally {
      setBusy(false);
    }
  };

  const handleTrash = async () => {
    if (!user?.uid) return;
    setBusy(true);
    try {
      await softDeleteBill(user.uid, bill.id);
      setConfirmTrash(false);
      router.back();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Bill Details</Text>
        <View style={styles.headerRight}>
          <Pressable
            onPress={() => user?.uid && void toggleFavourite(user.uid, bill.id)}
            hitSlop={8}
          >
            <Ionicons
              name={bill.isFavourite ? 'heart' : 'heart-outline'}
              size={22}
              color={bill.isFavourite ? colors.danger : colors.text}
            />
          </Pressable>
          <Pressable
            onPress={() => {
              setActiveDraft(billToDraft(bill, billProducts));
              router.push(`/bills/edit/${bill.id}`);
            }}
            hitSlop={8}
            accessibilityLabel="Edit bill"
          >
            <Ionicons name="create-outline" size={22} color={colors.primary} />
          </Pressable>
          <Pressable
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="More bill options"
          >
            <Ionicons name="ellipsis-vertical" size={21} color={colors.text} />
          </Pressable>
        </View>
      </View>

      {/* Summary Card */}
      <Card style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <View style={[styles.catBadge, { backgroundColor: `${category.color}1C` }]}>
            <Ionicons
              name={(category.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
              size={24}
              color={category.color}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.merchantName, { color: colors.text }]}>
              {bill.merchantName}
            </Text>
            <Text style={[styles.purchaseDate, { color: colors.textSecondary }]}>
              Purchased on {formatDateIN(bill.purchaseDate)}
            </Text>
          </View>
          <Text style={[styles.totalAmount, { color: colors.primary }]}>
            {formatINR(bill.totalAmountPaise)}
          </Text>
        </View>

        <View style={[styles.metaGrid, { borderTopColor: colors.border }]}>
          <MetaItem label="Invoice No." value={bill.invoiceNumber || '—'} />
          <MetaItem label="Payment" value={PAYMENT_METHOD_LABELS[bill.paymentMethod]} />
          <MetaItem label="GSTIN" value={bill.gstin || '—'} />
          <MetaItem
            label="Tax / GST"
            value={bill.taxAmountPaise ? formatINR(bill.taxAmountPaise) : '—'}
          />
        </View>

        {bill.merchantContact ? (
          <Text style={[styles.extraLine, { color: colors.textSecondary }]}>
            Contact: {bill.merchantContact}
          </Text>
        ) : null}
        {bill.merchantAddress ? (
          <Text style={[styles.extraLine, { color: colors.textSecondary }]}>
            Address: {bill.merchantAddress}
          </Text>
        ) : null}
        {bill.notes ? (
          <Text style={[styles.notesLine, { color: colors.text }]}>{bill.notes}</Text>
        ) : null}
      </Card>

      {/* Products */}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>
        Products ({billProducts.length})
      </Text>
      {billProducts.map((prod) => {
        const wEval = evaluateWarranty(prod.purchaseDate, prod.warranty, undefined, thresholdDays);
        return (
          <Card
            key={prod.id}
            onPress={() => router.push(`/bills/product/${prod.id}`)}
            style={styles.productCard}
          >
            <View style={styles.prodHeader}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.prodName, { color: colors.text }]}>{prod.name}</Text>
                <Text style={[styles.prodSub, { color: colors.textSecondary }]}>
                  {[prod.brand, prod.modelNumber, `Qty ${prod.quantity}`]
                    .filter(Boolean)
                    .join(' • ')}
                </Text>
              </View>
              <Badge label={wEval.statusLabel} tone={warrantyTone(wEval.status)} />
            </View>
            <View style={styles.progressSpacer}>
              <WarrantyProgressBar
                status={wEval.status}
                progressRatio={wEval.progressRatio}
                remainingLabel={wEval.remainingLabel}
              />
            </View>
          </Card>
        );
      })}

      {/* Local Attachments */}
      <Text style={[styles.sectionTitle, { color: colors.text }]}>
        Attachments ({localAttachments.length})
      </Text>
      {localAttachments.length === 0 ? (
        <Card style={styles.emptyAtt}>
          <Text style={[styles.extraLine, { color: colors.textMuted }]}>
            No receipt image or PDF attached.
          </Text>
        </Card>
      ) : (
        localAttachments.map((att) => (
          <Card
            key={att.attachmentId}
            onPress={
              att.existsLocally
                ? () => void handleOpenAttachment(att.localUri, att.mimeType)
                : undefined
            }
            style={styles.attCard}
          >
            {att.existsLocally && att.kind === 'image' ? (
              <Image
                source={{ uri: att.localUri }}
                style={styles.attImage}
                resizeMode="cover"
              />
            ) : null}
            <View style={styles.attMetaRow}>
              <Ionicons
                name={att.kind === 'pdf' ? 'document-text-outline' : 'image-outline'}
                size={20}
                color={att.existsLocally ? colors.primary : colors.warning}
              />
              <View style={{ flex: 1 }}>
                <Text style={[styles.prodName, { color: colors.text }]} numberOfLines={1}>
                  {att.fileName}
                </Text>
                <Text style={[styles.prodSub, { color: colors.textSecondary }]}>
                  {att.existsLocally
                    ? `${formatBytes(att.sizeBytes)} • Stored on device (Tap to open)`
                    : 'Not found on this device — local files do not sync via cloud'}
                </Text>
              </View>
            </View>
          </Card>
        ))
      )}

      {/* Primary Export Action */}
      <View style={styles.actionsGrid}>
        <Button
          title="Export PDF Pack"
          onPress={() => void handleExportPdf()}
          loading={busy}
          leftIcon={<Ionicons name="share-outline" size={18} color={colors.onPrimary} />}
        />
      </View>

      <BottomSheetModal
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Bill Options"
        subtitle={bill.merchantName}
      >
        <View style={{ gap: SPACING.sm }}>
          <Pressable
            onPress={() => {
              setMenuOpen(false);
              void handleExportPdf();
            }}
            style={[
              styles.menuOptionRow,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}
          >
            <Ionicons name="document-text-outline" size={20} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuOptionTitle, { color: colors.text }]}>
                Export & Share PDF
              </Text>
              <Text style={[styles.menuOptionSub, { color: colors.textSecondary }]}>
                Includes warranty breakdown and attachments
              </Text>
            </View>
          </Pressable>

          <Pressable
            onPress={() => {
              setMenuOpen(false);
              setConfirmTrash(true);
            }}
            style={[
              styles.menuOptionRow,
              { backgroundColor: colors.dangerSoft, borderColor: `${colors.danger}35` },
            ]}
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.menuOptionTitle, { color: colors.danger }]}>
                Move to Trash
              </Text>
              <Text style={[styles.menuOptionSub, { color: colors.textSecondary }]}>
                Moved bills can be restored anytime from Vault Trash
              </Text>
            </View>
          </Pressable>
        </View>
      </BottomSheetModal>

      <ConfirmDialog
        visible={confirmTrash}
        title="Move bill to Trash?"
        message="This removes the bill from your active vault. You can restore it anytime from Vault → Filter → Trash."
        confirmLabel="Move to Trash"
        destructive
        loading={busy}
        onConfirm={() => void handleTrash()}
        onCancel={() => setConfirmTrash(false)}
      />
    </Screen>
  );
}

function MetaItem({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.metaCell}>
      <Text style={[styles.metaLabel, { color: colors.textMuted }]}>{label}</Text>
      <Text style={[styles.metaValue, { color: colors.text }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  headerTitle: {
    ...TYPOGRAPHY.h2,
  },
  headerRight: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  missingWrap: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  missingText: {
    ...TYPOGRAPHY.h3,
  },
  summaryCard: {
    marginBottom: SPACING.lg,
  },
  summaryTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  catBadge: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  merchantName: {
    ...TYPOGRAPHY.h2,
  },
  purchaseDate: {
    ...TYPOGRAPHY.caption,
  },
  totalAmount: {
    ...TYPOGRAPHY.h2,
  },
  metaGrid: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  metaCell: {
    width: '46%',
  },
  metaLabel: {
    ...TYPOGRAPHY.small,
  },
  metaValue: {
    ...TYPOGRAPHY.bodyMedium,
  },
  extraLine: {
    ...TYPOGRAPHY.caption,
    marginTop: SPACING.sm,
  },
  notesLine: {
    ...TYPOGRAPHY.body,
    marginTop: SPACING.md,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.sm,
    marginTop: SPACING.sm,
  },
  productCard: {
    marginBottom: SPACING.md,
  },
  prodHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  prodName: {
    ...TYPOGRAPHY.h3,
  },
  prodSub: {
    ...TYPOGRAPHY.caption,
  },
  progressSpacer: {
    marginTop: SPACING.md,
  },
  emptyAtt: {
    marginBottom: SPACING.lg,
  },
  attCard: {
    marginBottom: SPACING.md,
    gap: SPACING.sm,
  },
  attImage: {
    width: '100%',
    height: 180,
    borderRadius: RADII.md,
  },
  attMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  actionsGrid: {
    gap: SPACING.md,
    marginTop: SPACING.md,
    marginBottom: SPACING.xxl,
  },
  menuOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  menuOptionTitle: {
    ...TYPOGRAPHY.bodyMedium,
    fontWeight: '600',
  },
  menuOptionSub: {
    ...TYPOGRAPHY.small,
    marginTop: 1,
  },
});
