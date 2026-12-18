import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { Button, ConfirmDialog, EmptyState, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import { DEFAULT_BILL_FILTERS, filterAndSortBills } from '@/features/bills/billFilters';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function TrashScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const restoreBill = useVaultStore((s) => s.restoreBill);
  const permanentlyDeleteBill = useVaultStore((s) => s.permanentlyDeleteBill);
  const categories = useVaultStore.getState().getAllCategories();

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const items = useMemo(
    () =>
      filterAndSortBills(bills, products, categories, DEFAULT_BILL_FILTERS, {
        onlyTrash: true,
      }),
    [bills, products, categories]
  );

  const confirmPermanentDelete = async () => {
    if (!user?.uid || !pendingDeleteId) return;
    setDeleting(true);
    try {
      await permanentlyDeleteBill(user.uid, pendingDeleteId);
      setPendingDeleteId(null);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Trash</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.bill.id}
        renderItem={({ item }) => (
          <View style={styles.itemWrap}>
            <BillCard
              bill={item.bill}
              products={item.products}
              category={getCategoryById(categories, item.bill.primaryCategoryId)}
              warrantySummary={item.warrantySummary}
              onPress={() => router.push(`/bills/${item.bill.id}`)}
            />
            <View style={styles.actions}>
              <Button
                title="Restore"
                variant="outline"
                onPress={() => user?.uid && void restoreBill(user.uid, item.bill.id)}
                style={{ flex: 1 }}
              />
              <Button
                title="Delete Forever"
                variant="danger"
                onPress={() => setPendingDeleteId(item.bill.id)}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="trash-outline"
            title="Trash is empty"
            description="Deleted bills stay here until you restore them or permanently delete them."
          />
        }
      />

      <ConfirmDialog
        visible={pendingDeleteId !== null}
        title="Permanently delete this bill?"
        message="This removes the bill, its products, linked claims, and local attachment files permanently. This action cannot be undone."
        confirmLabel="Delete Forever"
        destructive
        loading={deleting}
        onConfirm={() => void confirmPermanentDelete()}
        onCancel={() => setPendingDeleteId(null)}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  itemWrap: {
    marginBottom: SPACING.lg,
  },
  actions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
});
