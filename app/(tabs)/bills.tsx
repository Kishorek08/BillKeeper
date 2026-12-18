import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { BillListSkeleton, EmptyState, Screen } from '@/components/ui';
import { DEFAULT_CATEGORIES, getCategoryById } from '@/constants/categories';
import {
  DEFAULT_BILL_FILTERS,
  filterAndSortBills,
} from '@/features/bills/billFilters';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { BillFilterWarranty, BillSortOption } from '@/types/models';

const WARRANTY_CHIPS: Array<{ key: BillFilterWarranty; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'expiring_soon', label: 'Expiring soon' },
  { key: 'expired', label: 'Expired' },
  { key: 'lifetime', label: 'Lifetime' },
];

const SORT_LABELS: Record<BillSortOption, string> = {
  recent: 'Newest',
  oldest: 'Oldest',
  amount_high: 'Highest ₹',
  amount_low: 'Lowest ₹',
  warranty_nearest: 'Warranty due',
  alphabetical: 'A–Z',
};

export default function AllBillsScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ warranty?: BillFilterWarranty; categoryId?: string }>();
  const user = useAuthStore((s) => s.user);
  const expiringSoonThresholdDays = useSettingsStore(
    (s) => s.preferences.expiringSoonThresholdDays
  );
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const customCategories = useVaultStore((s) => s.customCategories);
  const loading = useVaultStore((s) => s.loading);
  const toggleFavourite = useVaultStore((s) => s.toggleFavourite);

  const [rawQuery, setRawQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [warrantyOverride, setWarrantyOverride] = useState<BillFilterWarranty | null>(null);
  const [categoryOverride, setCategoryOverride] = useState<string | null | undefined>(undefined);
  const [sortBy, setSortBy] = useState<BillSortOption>('recent');

  const warrantyFilter = warrantyOverride ?? params.warranty ?? 'all';
  const categoryId = categoryOverride !== undefined ? categoryOverride : (params.categoryId ?? null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(rawQuery), 180);
    return () => clearTimeout(t);
  }, [rawQuery]);

  const categories = useMemo(
    () => [...DEFAULT_CATEGORIES, ...customCategories],
    [customCategories]
  );

  const filtered = useMemo(
    () =>
      filterAndSortBills(
        bills,
        products,
        categories,
        {
          ...DEFAULT_BILL_FILTERS,
          query: debouncedQuery,
          warrantyStatus: warrantyFilter,
          categoryId,
          sortBy,
        },
        { expiringSoonThresholdDays }
      ),
    [bills, products, categories, debouncedQuery, warrantyFilter, categoryId, sortBy, expiringSoonThresholdDays]
  );

  const cycleSort = () => {
    const order: BillSortOption[] = [
      'recent',
      'oldest',
      'amount_high',
      'amount_low',
      'warranty_nearest',
      'alphabetical',
    ];
    const nextIdx = (order.indexOf(sortBy) + 1) % order.length;
    setSortBy(order[nextIdx]!);
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Bills Vault</Text>
        <View style={styles.headerIcons}>
          <Pressable
            onPress={() => router.push('/bills/search')}
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityLabel="Advanced search and filters"
          >
            <Ionicons name="options-outline" size={20} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/bills/new')}
            style={[styles.iconBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
            accessibilityLabel="Add bill manually"
          >
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      {/* Search bar */}
      <View
        style={[
          styles.searchBar,
          { backgroundColor: colors.surface, borderColor: colors.border },
        ]}
      >
        <Ionicons name="search-outline" size={18} color={colors.textMuted} />
        <TextInput
          placeholder="Search product, merchant, invoice, serial..."
          placeholderTextColor={colors.textMuted}
          value={rawQuery}
          onChangeText={setRawQuery}
          style={[styles.searchInput, { color: colors.text }]}
        />
        {rawQuery.length > 0 ? (
          <Pressable onPress={() => setRawQuery('')} hitSlop={8}>
            <Ionicons name="close-circle" size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Quick folder links */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.folderRow}
      >
        <QuickNavChip
          icon="grid-outline"
          label="Categories"
          onPress={() => router.push('/bills/categories')}
        />
        <QuickNavChip
          icon="heart-outline"
          label="Favourites"
          onPress={() => router.push('/bills/favourites')}
        />
        <QuickNavChip
          icon="archive-outline"
          label="Archived"
          onPress={() => router.push('/bills/archived')}
        />
        <QuickNavChip
          icon="trash-outline"
          label="Trash"
          onPress={() => router.push('/bills/trash')}
        />
      </ScrollView>

      {/* Warranty & Sort Chips */}
      <View style={styles.filterBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipRow}
        >
          {WARRANTY_CHIPS.map((chip) => {
            const selected = warrantyFilter === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setWarrantyOverride(chip.key)}
                style={[
                  styles.chip,
                  {
                    backgroundColor: selected ? colors.primary : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: selected ? '#FFFFFF' : colors.textSecondary },
                  ]}
                >
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable
          onPress={cycleSort}
          style={[styles.sortBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Ionicons name="swap-vertical-outline" size={15} color={colors.primary} />
          <Text style={[styles.sortText, { color: colors.text }]}>{SORT_LABELS[sortBy]}</Text>
        </Pressable>
      </View>

      {categoryId ? (
        <View style={styles.activeCatRow}>
          <Text style={[styles.activeCatText, { color: colors.textSecondary }]}>
            Category: {getCategoryById(categories, categoryId).name}
          </Text>
          <Pressable onPress={() => setCategoryOverride(null)}>
            <Text style={[styles.clearCat, { color: colors.primary }]}>Clear</Text>
          </Pressable>
        </View>
      ) : null}

      {loading && bills.length === 0 ? (
        <BillListSkeleton />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.bill.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.listContent}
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
              icon="search-outline"
              title={rawQuery ? 'No matching bills' : 'Your bills vault is empty'}
              description={
                rawQuery
                  ? 'Try another product, merchant, serial number, or clear active filters.'
                  : 'Tap the Scan tab or + button to add your first purchase receipt.'
              }
              actionLabel={rawQuery ? 'Clear Search' : 'Add a Bill'}
              onAction={() => {
                if (rawQuery || warrantyFilter !== 'all' || categoryId) {
                  setRawQuery('');
                  setWarrantyOverride('all');
                  setCategoryOverride(null);
                } else {
                  router.push('/(tabs)/scan');
                }
              }}
            />
          }
        />
      )}
    </Screen>
  );
}

function QuickNavChip({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.folderChip,
        { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
      ]}
    >
      <Ionicons name={icon} size={14} color={colors.textSecondary} />
      <Text style={[styles.folderChipText, { color: colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.display,
  },
  headerIcons: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 46,
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  searchInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
  },
  folderRow: {
    gap: SPACING.sm,
    paddingVertical: SPACING.xs,
    marginBottom: SPACING.sm,
  },
  folderChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  folderChipText: {
    ...TYPOGRAPHY.small,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  chipRow: {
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
  sortBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: SPACING.sm + 2,
    paddingVertical: 7,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  sortText: {
    ...TYPOGRAPHY.small,
  },
  activeCatRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  activeCatText: {
    ...TYPOGRAPHY.caption,
  },
  clearCat: {
    ...TYPOGRAPHY.captionMedium,
  },
  listContent: {
    paddingBottom: SPACING.xxxl,
  },
});
