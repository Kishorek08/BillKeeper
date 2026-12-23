import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import {
  BillListSkeleton,
  BottomSheetModal,
  Button,
  EmptyState,
  Screen,
} from '@/components/ui';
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
  { key: 'all', label: 'All Warranties' },
  { key: 'active', label: 'Active' },
  { key: 'expiring_soon', label: 'Expiring soon' },
  { key: 'expired', label: 'Expired' },
  { key: 'lifetime', label: 'Lifetime' },
  { key: 'none', label: 'No warranty' },
];

const SORT_LABELS: Record<BillSortOption, string> = {
  recent: 'Newest first',
  oldest: 'Oldest first',
  amount_high: 'Highest amount (₹)',
  amount_low: 'Lowest amount (₹)',
  warranty_nearest: 'Nearest warranty expiry',
  alphabetical: 'Merchant A–Z',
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
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [draftWarranty, setDraftWarranty] = useState<BillFilterWarranty>('all');
  const [draftCategoryId, setDraftCategoryId] = useState<string | null>(null);
  const [draftSortBy, setDraftSortBy] = useState<BillSortOption>('recent');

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

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (warrantyFilter !== 'all') count += 1;
    if (categoryId) count += 1;
    if (sortBy !== 'recent') count += 1;
    return count;
  }, [warrantyFilter, categoryId, sortBy]);

  const openFilterSheet = () => {
    setDraftWarranty(warrantyFilter);
    setDraftCategoryId(categoryId);
    setDraftSortBy(sortBy);
    setFilterSheetOpen(true);
  };

  const applyFilterSheet = () => {
    setWarrantyOverride(draftWarranty);
    setCategoryOverride(draftCategoryId);
    setSortBy(draftSortBy);
    setFilterSheetOpen(false);
  };

  const resetFilters = () => {
    setDraftWarranty('all');
    setDraftCategoryId(null);
    setDraftSortBy('recent');
    setWarrantyOverride('all');
    setCategoryOverride(null);
    setSortBy('recent');
    setFilterSheetOpen(false);
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Bills Vault</Text>
      </View>

      {/* Single compact search + filter bar */}
      <View style={styles.searchRow}>
        <View
          style={[
            styles.searchBar,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="search-outline" size={18} color={colors.textMuted} />
          <TextInput
            placeholder="Search product, merchant, invoice..."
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

        <Pressable
          onPress={openFilterSheet}
          style={[
            styles.filterTrigger,
            {
              backgroundColor: activeFilterCount > 0 ? colors.primarySoft : colors.surface,
              borderColor: activeFilterCount > 0 ? colors.primary : colors.border,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open filter and sort options"
        >
          <Ionicons
            name="options-outline"
            size={19}
            color={activeFilterCount > 0 ? colors.primary : colors.text}
          />
          {activeFilterCount > 0 ? (
            <View style={[styles.filterBadge, { backgroundColor: colors.primary }]}>
              <Text style={styles.filterBadgeText}>{activeFilterCount}</Text>
            </View>
          ) : null}
        </Pressable>
      </View>

      {/* Compact scrollable category chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.catScroll}
        contentContainerStyle={styles.catChipRow}
      >
        <Pressable
          onPress={() => setCategoryOverride(null)}
          style={[
            styles.catChip,
            {
              backgroundColor: !categoryId ? colors.primary : colors.surface,
              borderColor: !categoryId ? colors.primary : colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.catChipText,
              { color: !categoryId ? '#FFFFFF' : colors.textSecondary },
            ]}
          >
            All
          </Text>
        </Pressable>
        {categories.map((cat) => {
          const selected = categoryId === cat.id;
          return (
            <Pressable
              key={cat.id}
              onPress={() => setCategoryOverride(selected ? null : cat.id)}
              style={[
                styles.catChip,
                {
                  backgroundColor: selected ? colors.primary : colors.surface,
                  borderColor: selected ? colors.primary : colors.border,
                },
              ]}
            >
              <Ionicons
                name={(cat.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
                size={14}
                color={selected ? '#FFFFFF' : cat.color}
              />
              <Text
                style={[
                  styles.catChipText,
                  { color: selected ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {cat.name}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {activeFilterCount > 0 ? (
        <View style={styles.activeCatRow}>
          <Text style={[styles.activeCatText, { color: colors.textSecondary }]} numberOfLines={1}>
            {[
              warrantyFilter !== 'all'
                ? WARRANTY_CHIPS.find((c) => c.key === warrantyFilter)?.label
                : null,
              categoryId ? getCategoryById(categories, categoryId).name : null,
              sortBy !== 'recent' ? SORT_LABELS[sortBy] : null,
            ]
              .filter(Boolean)
              .join(' • ')}
          </Text>
          <Pressable onPress={resetFilters} hitSlop={8}>
            <Text style={[styles.clearCat, { color: colors.primary }]}>Reset</Text>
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
                  : 'Use the Scan tab below to add your first purchase receipt.'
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

      <BottomSheetModal
        visible={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        title="Filter & Sort Vault"
        subtitle="Narrow down saved bills, warranties, and categories"
        footer={
          <View style={styles.sheetFooter}>
            <View style={{ flex: 1 }}>
              <Button title="Reset" variant="outline" onPress={resetFilters} />
            </View>
            <View style={{ flex: 2 }}>
              <Button title="Apply Filters" onPress={applyFilterSheet} />
            </View>
          </View>
        }
      >
        <Text style={[styles.sheetSectionLabel, { color: colors.textSecondary }]}>
          WARRANTY STATUS
        </Text>
        <View style={styles.sheetChipWrap}>
          {WARRANTY_CHIPS.map((chip) => {
            const selected = draftWarranty === chip.key;
            return (
              <Pressable
                key={chip.key}
                onPress={() => setDraftWarranty(chip.key)}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: selected ? colors.primary : colors.surfaceMuted,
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
        </View>

        <Text style={[styles.sheetSectionLabel, { color: colors.textSecondary }]}>
          CATEGORY
        </Text>
        <View style={styles.sheetChipWrap}>
          <Pressable
            onPress={() => setDraftCategoryId(null)}
            style={[
              styles.sheetChip,
              {
                backgroundColor: draftCategoryId === null ? colors.primary : colors.surfaceMuted,
                borderColor: draftCategoryId === null ? colors.primary : colors.border,
              },
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: draftCategoryId === null ? '#FFFFFF' : colors.textSecondary },
              ]}
            >
              All Categories
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const selected = draftCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setDraftCategoryId(cat.id)}
                style={[
                  styles.sheetChip,
                  {
                    backgroundColor: selected ? colors.primary : colors.surfaceMuted,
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
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={[styles.sheetSectionLabel, { color: colors.textSecondary }]}>
          SORT ORDER
        </Text>
        <View style={styles.sortList}>
          {(Object.keys(SORT_LABELS) as BillSortOption[]).map((key) => {
            const selected = draftSortBy === key;
            return (
              <Pressable
                key={key}
                onPress={() => setDraftSortBy(key)}
                style={[
                  styles.sortOptionRow,
                  {
                    backgroundColor: selected ? colors.primarySoft : colors.surface,
                    borderColor: selected ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.sortOptionText,
                    { color: selected ? colors.primary : colors.text },
                  ]}
                >
                  {SORT_LABELS[key]}
                </Text>
                {selected ? (
                  <Ionicons name="checkmark-circle" size={18} color={colors.primary} />
                ) : null}
              </Pressable>
            );
          })}
        </View>
        <Text style={[styles.sheetSectionLabel, { color: colors.textSecondary }]}>
          VAULT FOLDERS
        </Text>
        <View style={styles.sheetChipWrap}>
          {[
            { label: 'Favourites', icon: 'heart-outline' as const, route: '/bills/favourites' as const },
            { label: 'Archived', icon: 'archive-outline' as const, route: '/bills/archived' as const },
            { label: 'Trash', icon: 'trash-outline' as const, route: '/bills/trash' as const },
            { label: 'All Categories', icon: 'grid-outline' as const, route: '/bills/categories' as const },
          ].map((folder) => (
            <Pressable
              key={folder.route}
              onPress={() => {
                setFilterSheetOpen(false);
                router.push(folder.route);
              }}
              style={[
                styles.sheetChip,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            >
              <Ionicons name={folder.icon} size={14} color={colors.primary} />
              <Text style={[styles.chipText, { color: colors.text }]}>{folder.label}</Text>
            </Pressable>
          ))}
        </View>
      </BottomSheetModal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  header: {
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.display,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    marginBottom: SPACING.sm,
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    height: 46,
    gap: SPACING.sm,
  },
  filterTrigger: {
    width: 46,
    height: 46,
    borderRadius: RADII.md,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  filterBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  filterBadgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },
  searchInput: {
    flex: 1,
    ...TYPOGRAPHY.body,
  },
  catScroll: {
    flexGrow: 0,
    maxHeight: 44,
    marginBottom: SPACING.md,
  },
  catChipRow: {
    alignItems: 'center',
    gap: SPACING.xs + 2,
    paddingVertical: 2,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 34,
    gap: 5,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  catChipText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  chipText: {
    ...TYPOGRAPHY.small,
  },
  sheetSectionLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
  sheetChipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  sheetChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  sortList: {
    gap: SPACING.xs,
  },
  sortOptionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: 11,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  sortOptionText: {
    ...TYPOGRAPHY.bodyMedium,
  },
  sheetFooter: {
    flexDirection: 'row',
    gap: SPACING.md,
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
