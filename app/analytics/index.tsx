import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  CategoryBreakdownBars,
  MonthlySpendingChart,
} from '@/components/AnalyticsCharts';
import { Card, EmptyState, Input, Screen } from '@/components/ui';
import {
  AnalyticsRangeKey,
  computeAnalyticsSnapshot,
  resolveRangeBounds,
} from '@/features/analytics/analyticsEngine';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatINR, normalizeToCalendarDate } from '@/utils/formatters';

const RANGES: Array<{ key: AnalyticsRangeKey; label: string }> = [
  { key: 'this_month', label: 'This month' },
  { key: 'last_month', label: 'Last month' },
  { key: 'last_3_months', label: '3 months' },
  { key: 'last_6_months', label: '6 months' },
  { key: 'this_year', label: 'This year' },
  { key: 'all_time', label: 'All time' },
  { key: 'custom', label: 'Custom' },
];

export default function AnalyticsScreen() {
  const { colors } = useTheme();
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const categories = useVaultStore.getState().getAllCategories();

  const [range, setRange] = useState<AnalyticsRangeKey>('this_year');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');

  const snapshot = useMemo(() => {
    const bounds = resolveRangeBounds(
      range,
      undefined,
      customStart.trim() ? normalizeToCalendarDate(customStart) : null,
      customEnd.trim() ? normalizeToCalendarDate(customEnd) : null
    );
    return computeAnalyticsSnapshot({
      bills,
      products,
      claims,
      categories,
      bounds,
      expiringSoonThresholdDays: thresholdDays,
    });
  }, [bills, products, claims, categories, range, customStart, customEnd, thresholdDays]);

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Purchase Analytics</Text>
        <Pressable onPress={() => router.push('/export')} hitSlop={10}>
          <Ionicons name="download-outline" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.chipsRow}
      >
        {RANGES.map((r) => {
          const active = range === r.key;
          return (
            <Pressable
              key={r.key}
              onPress={() => setRange(r.key)}
              style={[
                styles.chip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text style={[styles.chipText, { color: active ? '#FFFFFF' : colors.textSecondary }]}>
                {r.label}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {range === 'custom' ? (
        <View style={styles.customRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Start (YYYY-MM-DD)"
              placeholder="2026-01-01"
              value={customStart}
              onChangeText={setCustomStart}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Input
              label="End (YYYY-MM-DD)"
              placeholder="2026-12-31"
              value={customEnd}
              onChangeText={setCustomEnd}
            />
          </View>
        </View>
      ) : null}

      {snapshot.billCount === 0 && products.filter((p) => !p.isDeleted).length === 0 ? (
        <EmptyState
          icon="bar-chart-outline"
          title="No analytics data yet"
          description="Save bills and products to visualize your spending trends, categories, and warranty coverage."
          actionLabel="Add a Bill"
          onAction={() => router.push('/(tabs)/scan')}
        />
      ) : (
        <View style={styles.sections}>
          <View style={styles.kpiRow}>
            <Card style={styles.kpiCard}>
              <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>Total Spending</Text>
              <Text style={[styles.kpiValue, { color: colors.primary }]}>
                {formatINR(snapshot.totalSpendingPaise)}
              </Text>
              <Text style={[styles.kpiSub, { color: colors.textMuted }]}>
                {snapshot.billCount} {snapshot.billCount === 1 ? 'bill' : 'bills'}
              </Text>
            </Card>
            <Card style={styles.kpiCard}>
              <Text style={[styles.kpiLabel, { color: colors.textSecondary }]}>
                Avg. Purchase Value
              </Text>
              <Text style={[styles.kpiValue, { color: colors.text }]}>
                {formatINR(snapshot.averagePurchasePaise)}
              </Text>
              <Text style={[styles.kpiSub, { color: colors.textMuted }]}>Per invoice</Text>
            </Card>
          </View>

          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Monthly Spending</Text>
            <MonthlySpendingChart series={snapshot.monthlySeries} />
          </Card>

          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Category Breakdown</Text>
            <CategoryBreakdownBars items={snapshot.categoryBreakdown} />
          </Card>

          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>Top Merchants</Text>
            {snapshot.merchantBreakdown.length === 0 ? (
              <Text style={[styles.emptyLine, { color: colors.textMuted }]}>
                No merchant data in this date range.
              </Text>
            ) : (
              snapshot.merchantBreakdown.map((m) => (
                <View
                  key={m.merchantName}
                  style={[styles.merchantRow, { borderBottomColor: colors.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.mName, { color: colors.text }]}>{m.merchantName}</Text>
                    <Text style={[styles.mCount, { color: colors.textMuted }]}>
                      {m.count} {m.count === 1 ? 'purchase' : 'purchases'}
                    </Text>
                  </View>
                  <Text style={[styles.mAmount, { color: colors.text }]}>
                    {formatINR(m.amountPaise)}
                  </Text>
                </View>
              ))
            )}
          </Card>

          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Warranty Coverage Overview
            </Text>
            <View style={styles.covGrid}>
              <CovStat label="Active" val={snapshot.warrantyBreakdown.active} color={colors.secondary} />
              <CovStat
                label="Expiring"
                val={snapshot.warrantyBreakdown.expiringSoon}
                color={colors.warning}
              />
              <CovStat label="Expired" val={snapshot.warrantyBreakdown.expired} color={colors.danger} />
              <CovStat
                label="Lifetime"
                val={snapshot.warrantyBreakdown.lifetime}
                color={colors.primary}
              />
            </View>
            <Text style={[styles.subHeading, { color: colors.textSecondary }]}>
              Upcoming Expirations
            </Text>
            <View style={styles.covGrid}>
              {snapshot.upcomingExpirations.map((b) => (
                <View key={b.bucketLabel} style={styles.bucketPill}>
                  <Text style={[styles.bucketVal, { color: colors.text }]}>{b.count}</Text>
                  <Text style={[styles.bucketLbl, { color: colors.textMuted }]}>
                    {b.bucketLabel}
                  </Text>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <Text style={[styles.cardTitle, { color: colors.text }]}>
              Claim Resolution Statistics
            </Text>
            <View style={styles.covGrid}>
              <CovStat label="Total" val={snapshot.claimStats.total} color={colors.primary} />
              <CovStat label="Open" val={snapshot.claimStats.open} color={colors.warning} />
              <CovStat label="Resolved" val={snapshot.claimStats.resolved} color={colors.secondary} />
              <CovStat label="Rejected" val={snapshot.claimStats.rejected} color={colors.danger} />
            </View>
          </Card>
        </View>
      )}
    </Screen>
  );
}

function CovStat({ label, val, color }: { label: string; val: number; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.covItem}>
      <Text style={[styles.covVal, { color }]}>{val}</Text>
      <Text style={[styles.covLbl, { color: colors.textSecondary }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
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
  customRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  sections: {
    gap: SPACING.md,
  },
  kpiRow: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  kpiCard: {
    flex: 1,
  },
  kpiLabel: {
    ...TYPOGRAPHY.small,
  },
  kpiValue: {
    ...TYPOGRAPHY.h1,
    marginTop: 4,
  },
  kpiSub: {
    ...TYPOGRAPHY.small,
    marginTop: 2,
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.md,
  },
  emptyLine: {
    ...TYPOGRAPHY.caption,
  },
  merchantRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  mName: {
    ...TYPOGRAPHY.bodyMedium,
  },
  mCount: {
    ...TYPOGRAPHY.small,
  },
  mAmount: {
    ...TYPOGRAPHY.bodyMedium,
  },
  covGrid: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SPACING.md,
  },
  covItem: {
    alignItems: 'center',
    flex: 1,
  },
  covVal: {
    ...TYPOGRAPHY.h2,
  },
  covLbl: {
    ...TYPOGRAPHY.small,
  },
  subHeading: {
    ...TYPOGRAPHY.captionMedium,
    marginBottom: SPACING.sm,
  },
  bucketPill: {
    flex: 1,
    alignItems: 'center',
  },
  bucketVal: {
    ...TYPOGRAPHY.h3,
  },
  bucketLbl: {
    ...TYPOGRAPHY.small,
    textAlign: 'center',
  },
});
