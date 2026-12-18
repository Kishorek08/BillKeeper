import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { EmptyState, Input, Screen } from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import {
  DEFAULT_BILL_FILTERS,
  filterAndSortBills,
} from '@/features/bills/billFilters';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { BillFilterCriteria, BillFilterWarranty, BillSortOption } from '@/types/models';
import { normalizeToCalendarDate, rupeesToPaise } from '@/utils/formatters';

const WARRANTY_OPTIONS: Array<{ key: BillFilterWarranty; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'expiring_soon', label: 'Expiring soon' },
  { key: 'expired', label: 'Expired' },
  { key: 'lifetime', label: 'Lifetime' },
  { key: 'none', label: 'No warranty' },
];

const SORT_OPTIONS: Array<{ key: BillSortOption; label: string }> = [
  { key: 'recent', label: 'Recently added' },
  { key: 'oldest', label: 'Oldest purchase' },
  { key: 'amount_high', label: 'Highest amount' },
  { key: 'amount_low', label: 'Lowest amount' },
  { key: 'warranty_nearest', label: 'Nearest expiry' },
  { key: 'alphabetical', label: 'A–Z' },
];

export default function SearchAndFiltersScreen() {
  const { colors } = useTheme();
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const categories = useVaultStore.getState().getAllCategories();

  const [query, setQuery] = useState('');
  const [warrantyStatus, setWarrantyStatus] = useState<BillFilterWarranty>('all');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<BillSortOption>('recent');
  const [favouriteOnly, setFavouriteOnly] = useState(false);
  const [includeArchived, setIncludeArchived] = useState(false);
  const [dateFromInput, setDateFromInput] = useState('');
  const [dateToInput, setDateToInput] = useState('');
  const [minRupees, setMinRupees] = useState('');
  const [maxRupees, setMaxRupees] = useState('');

  const criteria: BillFilterCriteria = useMemo(
    () => ({
      query,
      warrantyStatus,
      categoryId,
      favouriteOnly,
      includeArchived,
      dateFrom: dateFromInput.trim() ? normalizeToCalendarDate(dateFromInput) : null,
      dateTo: dateToInput.trim() ? normalizeToCalendarDate(dateToInput) : null,
      minAmountPaise: minRupees.trim() ? rupeesToPaise(minRupees) : null,
      maxAmountPaise: maxRupees.trim() ? rupeesToPaise(maxRupees) : null,
      sortBy,
    }),
    [
      query,
      warrantyStatus,
      categoryId,
      favouriteOnly,
      includeArchived,
      dateFromInput,
      dateToInput,
      minRupees,
      maxRupees,
      sortBy,
    ]
  );

  const results = useMemo(
    () =>
      filterAndSortBills(bills, products, categories, criteria, {
        expiringSoonThresholdDays: thresholdDays,
      }),
    [bills, products, categories, criteria, thresholdDays]
  );

  const resetAll = () => {
    setQuery('');
    setWarrantyStatus(DEFAULT_BILL_FILTERS.warrantyStatus);
    setCategoryId(null);
    setSortBy('recent');
    setFavouriteOnly(false);
    setIncludeArchived(false);
    setDateFromInput('');
    setDateToInput('');
    setMinRupees('');
    setMaxRupees('');
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Search & Filters</Text>
        <Pressable onPress={resetAll}>
          <Text style={[styles.resetText, { color: colors.primary }]}>Reset</Text>
        </Pressable>
      </View>

      <FlatList
        data={results}
        keyExtractor={(item) => item.bill.id}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          <View style={styles.filtersWrap}>
            <Input
              label="Search"
              placeholder="Product, merchant, brand, invoice, serial..."
              value={query}
              onChangeText={setQuery}
              leftIcon={<Ionicons name="search-outline" size={18} color={colors.textMuted} />}
            />

            <Text style={[styles.label, { color: colors.text }]}>Warranty Status</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {WARRANTY_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.key}
                  label={opt.label}
                  selected={warrantyStatus === opt.key}
                  onPress={() => setWarrantyStatus(opt.key)}
                />
              ))}
            </ScrollView>

            <Text style={[styles.label, { color: colors.text }]}>Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              <FilterChip
                label="All Categories"
                selected={categoryId === null}
                onPress={() => setCategoryId(null)}
              />
              {categories.map((cat) => (
                <FilterChip
                  key={cat.id}
                  label={cat.name}
                  selected={categoryId === cat.id}
                  onPress={() => setCategoryId(cat.id)}
                />
              ))}
            </ScrollView>

            <Text style={[styles.label, { color: colors.text }]}>Sort By</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {SORT_OPTIONS.map((opt) => (
                <FilterChip
                  key={opt.key}
                  label={opt.label}
                  selected={sortBy === opt.key}
                  onPress={() => setSortBy(opt.key)}
                />
              ))}
            </ScrollView>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Input
                  label="From Date"
                  placeholder="YYYY-MM-DD"
                  value={dateFromInput}
                  onChangeText={setDateFromInput}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="To Date"
                  placeholder="YYYY-MM-DD"
                  value={dateToInput}
                  onChangeText={setDateToInput}
                />
              </View>
            </View>

            <View style={styles.row2}>
              <View style={{ flex: 1 }}>
                <Input
                  label="Min Amount (₹)"
                  placeholder="0"
                  keyboardType="number-pad"
                  value={minRupees}
                  onChangeText={setMinRupees}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Input
                  label="Max Amount (₹)"
                  placeholder="Any"
                  keyboardType="number-pad"
                  value={maxRupees}
                  onChangeText={setMaxRupees}
                />
              </View>
            </View>

            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>Favourites only</Text>
              <Switch
                value={favouriteOnly}
                onValueChange={setFavouriteOnly}
                trackColor={{ true: colors.primary }}
              />
            </View>
            <View style={styles.switchRow}>
              <Text style={[styles.switchLabel, { color: colors.text }]}>
                Include archived bills
              </Text>
              <Switch
                value={includeArchived}
                onValueChange={setIncludeArchived}
                trackColor={{ true: colors.primary }}
              />
            </View>

            <Text style={[styles.resultCount, { color: colors.textSecondary }]}>
              {results.length} matching {results.length === 1 ? 'bill' : 'bills'}
            </Text>
          </View>
        }
        renderItem={({ item }) => (
          <BillCard
            bill={item.bill}
            products={item.products}
            category={getCategoryById(categories, item.bill.primaryCategoryId)}
            warrantySummary={item.warrantySummary}
            onPress={() => router.push(`/bills/${item.bill.id}`)}
          />
        )}
        ListEmptyComponent={
          <EmptyState
            icon="funnel-outline"
            title="No matching bills"
            description="Adjust your search query or clear one of the active filters."
            actionLabel="Reset Filters"
            onAction={resetAll}
          />
        }
        contentContainerStyle={{ paddingBottom: SPACING.xxxl }}
      />
    </Screen>
  );
}

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.chip,
        {
          backgroundColor: selected ? colors.primary : colors.surface,
          borderColor: selected ? colors.primary : colors.border,
        },
      ]}
    >
      <Text style={[styles.chipText, { color: selected ? '#FFFFFF' : colors.textSecondary }]}>
        {label}
      </Text>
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
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  resetText: {
    ...TYPOGRAPHY.captionMedium,
  },
  filtersWrap: {
    marginBottom: SPACING.md,
  },
  label: {
    ...TYPOGRAPHY.captionMedium,
    marginBottom: 6,
  },
  chipsRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.md,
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
  row2: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  switchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  switchLabel: {
    ...TYPOGRAPHY.bodyMedium,
  },
  resultCount: {
    ...TYPOGRAPHY.captionMedium,
    marginTop: SPACING.md,
    marginBottom: SPACING.sm,
  },
});
