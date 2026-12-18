import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { Button, EmptyState, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import { DEFAULT_BILL_FILTERS, filterAndSortBills } from '@/features/bills/billFilters';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function ArchivedBillsScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const setArchived = useVaultStore((s) => s.setArchived);
  const categories = useVaultStore.getState().getAllCategories();

  const items = useMemo(
    () =>
      filterAndSortBills(bills, products, categories, DEFAULT_BILL_FILTERS, {
        onlyArchived: true,
      }),
    [bills, products, categories]
  );

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Archived Bills</Text>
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
            <Button
              title="Unarchive"
              variant="outline"
              onPress={() => user?.uid && void setArchived(user.uid, item.bill.id, false)}
            />
          </View>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="archive-outline"
            title="No archived bills"
            description="Archive older purchases from a bill's detail screen to declutter your active list."
          />
        }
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
});
