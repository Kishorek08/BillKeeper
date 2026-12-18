import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { EmptyState, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import { DEFAULT_BILL_FILTERS, filterAndSortBills } from '@/features/bills/billFilters';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function FavouritesScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const toggleFavourite = useVaultStore((s) => s.toggleFavourite);
  const categories = useVaultStore.getState().getAllCategories();

  const items = useMemo(
    () =>
      filterAndSortBills(
        bills,
        products,
        categories,
        { ...DEFAULT_BILL_FILTERS, favouriteOnly: true, includeArchived: true },
        { expiringSoonThresholdDays: thresholdDays }
      ),
    [bills, products, categories, thresholdDays]
  );

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Favourites</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.bill.id}
        renderItem={({ item }) => (
          <BillCard
            bill={item.bill}
            products={item.products}
            category={getCategoryById(categories, item.bill.primaryCategoryId)}
            warrantySummary={item.warrantySummary}
            onPress={() => router.push(`/bills/${item.bill.id}`)}
            onToggleFavourite={
              user?.uid ? () => void toggleFavourite(user.uid, item.bill.id) : undefined
            }
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="heart-outline"
            title="No favourite bills"
            description="Tap the heart icon on important high-value invoices to keep them pinned here."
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
});
