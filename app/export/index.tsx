import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import {
  exportClaimPdf,
  exportCompleteBillPdf,
  exportProductPdf,
  exportPurchaseHistoryPdf,
  exportPurchasesCsv,
  exportWarrantySummaryPdf,
} from '@/services/pdf/exportService';
import { resolveLocalAttachments } from '@/services/storage/attachmentService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatINR } from '@/utils/formatters';

export default function PdfExportScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();

  const activeBills = useMemo(() => bills.filter((b) => !b.isDeleted), [bills]);
  const activeProducts = useMemo(() => products.filter((p) => !p.isDeleted), [products]);
  const activeClaims = useMemo(() => claims.filter((c) => !c.isDeleted), [claims]);

  const [selectedBillId, setSelectedBillId] = useState(activeBills[0]?.id ?? '');
  const [selectedProductId, setSelectedProductId] = useState(activeProducts[0]?.id ?? '');
  const [selectedClaimId, setSelectedClaimId] = useState(activeClaims[0]?.id ?? '');
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const selectedBill = activeBills.find((b) => b.id === selectedBillId);
  const uid = user?.uid;
  const missingLocalAttachments = useMemo(() => {
    if (!uid || !selectedBill) return 0;
    return resolveLocalAttachments(uid, selectedBill.attachments).filter(
      (a) => !a.existsLocally
    ).length;
  }, [uid, selectedBill]);

  const runExport = async (key: string, fn: () => Promise<string>) => {
    setBusyKey(key);
    try {
      await fn();
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to export file.');
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Export Reports</Text>
        <View style={{ width: 24 }} />
      </View>

      <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
        Generate offline PDF reports (with ₹ formatting & local bill scans) or export structured CSV spreadsheets.
      </Text>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Vault-Wide Reports</Text>
        <View style={styles.btnStack}>
          <Button
            title="Purchase History Report (PDF)"
            onPress={() =>
              void runExport('history_pdf', () =>
                exportPurchaseHistoryPdf({ bills: activeBills, categories })
              )
            }
            loading={busyKey === 'history_pdf'}
            disabled={activeBills.length === 0}
          />
          <Button
            title="Warranty Summary Report (PDF)"
            variant="outline"
            onPress={() =>
              void runExport('warranty_pdf', () =>
                exportWarrantySummaryPdf({ products: activeProducts, bills: activeBills })
              )
            }
            loading={busyKey === 'warranty_pdf'}
            disabled={activeProducts.length === 0}
          />
          <Button
            title="Structured Purchase Data (CSV)"
            variant="secondary"
            onPress={() =>
              void runExport('csv', () =>
                exportPurchasesCsv({
                  bills: activeBills,
                  products: activeProducts,
                  categories,
                })
              )
            }
            loading={busyKey === 'csv'}
            disabled={activeBills.length === 0}
          />
        </View>
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Complete Bill Report (PDF)</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {activeBills.map((b) => (
            <Pressable
              key={b.id}
              onPress={() => setSelectedBillId(b.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: b.id === selectedBillId ? colors.primary : colors.surfaceMuted,
                  borderColor: b.id === selectedBillId ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: b.id === selectedBillId ? '#FFFFFF' : colors.text },
                ]}
              >
                {b.merchantName} ({formatINR(b.totalAmountPaise)})
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        {missingLocalAttachments > 0 ? (
          <Text style={[styles.warnText, { color: colors.warning }]}>
            {missingLocalAttachments} attachment(s) are missing on this device and will be noted as unavailable in the PDF.
          </Text>
        ) : null}
        <Button
          title="Export Selected Bill PDF"
          onPress={() =>
            user?.uid &&
            selectedBill &&
            void runExport('bill_pdf', () =>
              exportCompleteBillPdf({
                uid: user.uid,
                bill: selectedBill,
                products: activeProducts.filter((p) => p.billId === selectedBill.id),
                claims: activeClaims.filter((c) => c.billId === selectedBill.id),
                categories,
              })
            )
          }
          loading={busyKey === 'bill_pdf'}
          disabled={!selectedBill}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>
          Individual Product Warranty (PDF)
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          {activeProducts.map((p) => (
            <Pressable
              key={p.id}
              onPress={() => setSelectedProductId(p.id)}
              style={[
                styles.chip,
                {
                  backgroundColor: p.id === selectedProductId ? colors.primary : colors.surfaceMuted,
                  borderColor: p.id === selectedProductId ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.chipText,
                  { color: p.id === selectedProductId ? '#FFFFFF' : colors.text },
                ]}
              >
                {p.name}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
        <Button
          title="Export Product Certificate"
          variant="outline"
          onPress={() => {
            const prod = activeProducts.find((p) => p.id === selectedProductId);
            if (!user?.uid || !prod) return;
            void runExport('prod_pdf', () =>
              exportProductPdf({
                uid: user.uid,
                bill: activeBills.find((b) => b.id === prod.billId),
                product: prod,
                categories,
              })
            );
          }}
          loading={busyKey === 'prod_pdf'}
          disabled={activeProducts.length === 0}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Claim Report (PDF)</Text>
        {activeClaims.length === 0 ? (
          <Text style={[styles.empty, { color: colors.textMuted }]}>
            No claims recorded yet.
          </Text>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chips}
            >
              {activeClaims.map((c) => (
                <Pressable
                  key={c.id}
                  onPress={() => setSelectedClaimId(c.id)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor:
                        c.id === selectedClaimId ? colors.primary : colors.surfaceMuted,
                      borderColor:
                        c.id === selectedClaimId ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: c.id === selectedClaimId ? '#FFFFFF' : colors.text },
                    ]}
                  >
                    {c.problemTitle}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Button
              title="Export Claim PDF"
              variant="outline"
              onPress={() => {
                const claim = activeClaims.find((c) => c.id === selectedClaimId);
                if (!claim) return;
                void runExport('claim_pdf', () => exportClaimPdf({ claim, timeline: [] }));
              }}
              loading={busyKey === 'claim_pdf'}
            />
          </>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  subtitle: {
    ...TYPOGRAPHY.body,
    marginBottom: SPACING.lg,
  },
  card: {
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
  },
  btnStack: {
    gap: SPACING.sm,
  },
  chips: {
    gap: SPACING.sm,
  },
  chip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  chipText: {
    ...TYPOGRAPHY.small,
  },
  warnText: {
    ...TYPOGRAPHY.small,
  },
  empty: {
    ...TYPOGRAPHY.caption,
  },
});
