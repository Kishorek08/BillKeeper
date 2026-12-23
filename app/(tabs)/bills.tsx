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
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Bills Vault</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {filtered.length} {filtered.length === 1 ? 'record' : 'records'}
          </Text>
        </View>
        <View style={styles.headerIcons}>
          <Pressable
            onPress={() => router.push('/bills/search')}
            style={[styles.iconBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
            accessibilityLabel="Advanced search"
          >
            <Ionicons name="search-circle-outline" size={21} color={colors.text} />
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

      {/* Search bar + compact Filter trigger */}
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
      </BottomSheetModal>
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
  subtitle: {
    ...TYPOGRAPHY.caption,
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
