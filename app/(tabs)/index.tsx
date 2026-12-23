import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { BillCard } from '@/components/BillCard';
import { MonthlySpendingChart } from '@/components/AnalyticsCharts';
import {
  Card,
  EmptyState,
  Screen,
  SectionHeader,
} from '@/components/ui';
import { getCategoryById } from '@/constants/categories';
import {
  computeAnalyticsSnapshot,
  resolveRangeBounds,
} from '@/features/analytics/analyticsEngine';
import {
  evaluateReturnWindow,
  evaluateWarranty,
  getBestProductWarrantyStatus,
} from '@/features/warranties/warrantyEngine';
import { planRemindersForProducts } from '@/services/notifications/reminderService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN, formatINR, getTodayCalendarDate } from '@/utils/formatters';

function getGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export default function HomeDashboardScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const preferences = useSettingsStore((s) => s.preferences);
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const customCategories = useVaultStore((s) => s.customCategories);
  const toggleFavourite = useVaultStore((s) => s.toggleFavourite);

  const categories = useMemo(
    () => [...customCategories, ...useVaultStore.getState().getAllCategories()],
    [customCategories]
  );

  const stats = useMemo(() => {
    const today = getTodayCalendarDate();
    const activeBills = bills.filter((b) => !b.isDeleted && !b.isArchived);
    const allNonDeletedBills = bills.filter((b) => !b.isDeleted);
    const activeProducts = products.filter((p) => !p.isDeleted && !p.isArchived);
    const totalValuePaise = allNonDeletedBills.reduce((s, b) => s + b.totalAmountPaise, 0);

    let activeWarranties = 0;
    let expiringSoon = 0;
    let expiredWarranties = 0;
    let upcomingReturns = 0;

    for (const p of activeProducts) {
      const wEval = evaluateWarranty(
        p.purchaseDate,
        p.warranty,
        today,
        preferences.expiringSoonThresholdDays
      );
      if (wEval.status === 'active' || wEval.status === 'lifetime') activeWarranties += 1;
      else if (wEval.status === 'expiring_soon') expiringSoon += 1;
      else if (wEval.status === 'expired') expiredWarranties += 1;

      const rEval = evaluateReturnWindow(p.purchaseDate, p.returnWindowDays, today);
      if (rEval.hasReturnWindow && !rEval.isExpired) {
        upcomingReturns += 1;
      }
    }

    const activeClaims = claims.filter(
      (c) => !c.isDeleted && c.status !== 'resolved' && c.status !== 'rejected'
    ).length;

    const upcomingReminders = planRemindersForProducts({
      products,
      bills,
      preferences,
    }).slice(0, 3);

    const analytics = computeAnalyticsSnapshot({
      bills,
      products,
      claims,
      categories,
      bounds: resolveRangeBounds('last_6_months', today),
      referenceDate: today,
      expiringSoonThresholdDays: preferences.expiringSoonThresholdDays,
    });

    const recentBills = activeBills.slice(0, 4).map((bill) => {
      const billProds = activeProducts.filter((p) => p.billId === bill.id);
      return {
        bill,
        products: billProds,
        warrantySummary: getBestProductWarrantyStatus(
          billProds,
          today,
          preferences.expiringSoonThresholdDays
        ),
      };
    });

    return {
      totalBills: allNonDeletedBills.length,
      totalValuePaise,
      activeWarranties,
      expiringSoon,
      expiredWarranties,
      upcomingReturns,
      activeClaims,
      upcomingReminders,
      monthlySeries: analytics.monthlySeries,
      recentBills,
    };
  }, [bills, products, claims, categories, preferences]);

  const firstName = user?.displayName?.split(' ')[0] ?? 'there';

  return (
    <Screen scroll>
      <View style={styles.topHeader}>
        <View style={styles.greetingCol}>
          <Text style={[styles.greeting, { color: colors.textSecondary }]}>
            {getGreeting()},
          </Text>
          <Text style={[styles.userName, { color: colors.text }]} numberOfLines={1}>
            {firstName}
          </Text>
        </View>
        <View style={[styles.dateChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <Ionicons name="calendar-outline" size={14} color={colors.primary} />
          <Text style={[styles.dateChipText, { color: colors.textSecondary }]}>
            {formatDateIN(getTodayCalendarDate())}
          </Text>
        </View>
      </View>

      {/* Hero Portfolio Card */}
      <Card
        style={[
          styles.heroCard,
          { backgroundColor: colors.heroCard, borderColor: colors.heroCardBorder },
        ]}
      >
        <View style={styles.heroTop}>
          <View style={styles.heroLeft}>
            <View style={styles.heroEyebrowRow}>
              <View style={[styles.heroDot, { backgroundColor: colors.primary }]} />
              <Text style={[styles.heroLabel, { color: colors.heroSubtext }]}>
                Total Protected Spend
              </Text>
            </View>
            <Text style={[styles.heroValue, { color: colors.heroText }]}>
              {formatINR(stats.totalValuePaise)}
            </Text>
          </View>
          <View style={[styles.heroBadge, { backgroundColor: 'rgba(217, 119, 87, 0.18)' }]}>
            <Text style={[styles.heroBadgeText, { color: colors.primary }]}>
              {stats.totalBills} {stats.totalBills === 1 ? 'Bill' : 'Bills'}
            </Text>
          </View>
        </View>

        <View style={styles.heroActions}>
          <Pressable
            onPress={() => router.push('/(tabs)/scan')}
            style={[styles.heroPrimaryBtn, { backgroundColor: colors.primary }]}
            accessibilityRole="button"
          >
            <Ionicons name="add-circle" size={18} color="#FFFFFF" />
            <Text style={styles.heroPrimaryText}>Quick Add Bill</Text>
          </Pressable>
          <Pressable
            onPress={() => router.push('/analytics')}
            style={styles.heroSecondaryBtn}
            accessibilityRole="button"
          >
            <Ionicons name="bar-chart-outline" size={17} color={colors.heroText} />
            <Text style={[styles.heroSecondaryText, { color: colors.heroText }]}>Analytics</Text>
          </Pressable>
        </View>
      </Card>

      {/* Stat Grid */}
      <View style={styles.grid}>
        <StatTile
          label="Active Warranties"
          subtitle="Protected"
          value={String(stats.activeWarranties)}
          icon="shield-checkmark"
          color={colors.secondary}
          surfaceTint={colors.secondarySoft}
          onPress={() => router.push({ pathname: '/(tabs)/bills', params: { warranty: 'active' } })}
        />
        <StatTile
          label="Expiring Soon"
          subtitle="Renew or claim"
          value={String(stats.expiringSoon)}
          icon="time"
          color={colors.warning}
          surfaceTint={colors.warningSoft}
          onPress={() => router.push('/warranties/expiring')}
        />
        <StatTile
          label="Expired"
          subtitle="Out of cover"
          value={String(stats.expiredWarranties)}
          icon="alert-circle"
          color={colors.danger}
          surfaceTint={colors.dangerSoft}
          onPress={() => router.push('/warranties/expired')}
        />
        <StatTile
          label="Return Deadlines"
          subtitle="Open window"
          value={String(stats.upcomingReturns)}
          icon="return-down-back"
          color={colors.primary}
          surfaceTint={colors.primarySoft}
          onPress={() => router.push('/warranties/returns')}
        />
      </View>

      {/* Monthly Spending Overview */}
      <SectionHeader
        title="Monthly Spending"
        actionLabel="Full analytics"
        onAction={() => router.push('/analytics')}
      />
      <Card>
        <MonthlySpendingChart series={stats.monthlySeries} />
      </Card>

      {/* Upcoming Reminders */}
      <SectionHeader
        title="Upcoming Reminders"
        actionLabel="Notification centre"
        onAction={() => router.push('/notifications')}
      />
      {stats.upcomingReminders.length === 0 ? (
        <Card>
          <Text style={[styles.emptyInline, { color: colors.textSecondary }]}>
            No upcoming warranty or return reminders scheduled yet.
          </Text>
        </Card>
      ) : (
        <View style={styles.reminderList}>
          {stats.upcomingReminders.map((rem) => (
            <Card
              key={rem.dedupeKey}
              onPress={() => router.push(`/bills/product/${rem.productId}`)}
              style={styles.reminderCard}
            >
              <View style={styles.reminderRow}>
                <Ionicons
                  name={rem.kind === 'warranty' ? 'shield-outline' : 'swap-horizontal-outline'}
                  size={20}
                  color={rem.kind === 'warranty' ? colors.warning : colors.info}
                />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.remTitle, { color: colors.text }]} numberOfLines={1}>
                    {rem.title}
                  </Text>
                  <Text style={[styles.remSub, { color: colors.textSecondary }]} numberOfLines={1}>
                    {rem.merchantName} • Target: {formatDateIN(rem.targetDate)}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textMuted} />
              </View>
            </Card>
          ))}
        </View>
      )}

      {/* Recent Purchases */}
      <SectionHeader
        title="Recent Purchases"
        actionLabel="See all"
        onAction={() => router.push('/(tabs)/bills')}
      />
      {stats.recentBills.length === 0 ? (
        <EmptyState
          icon="receipt-outline"
          title="No bills saved yet"
          description="Scan a receipt, import a PDF invoice, or enter a purchase manually to start protecting your warranties."
          actionLabel="Add Your First Bill"
          onAction={() => router.push('/(tabs)/scan')}
        />
      ) : (
        <View>
          {stats.recentBills.map((item) => (
            <BillCard
              key={item.bill.id}
              bill={item.bill}
              products={item.products}
              category={getCategoryById(categories, item.bill.primaryCategoryId)}
              warrantySummary={item.warrantySummary}
              onPress={() => router.push(`/bills/${item.bill.id}`)}
              onToggleFavourite={
                user?.uid ? () => void toggleFavourite(user.uid, item.bill.id) : undefined
              }
            />
          ))}
        </View>
      )}
    </Screen>
  );
}

function StatTile({
  label,
  subtitle,
  value,
  icon,
  color,
  surfaceTint,
  onPress,
}: {
  label: string;
  subtitle: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  surfaceTint: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Card
      onPress={onPress}
      style={[
        styles.statTile,
        { backgroundColor: surfaceTint, borderColor: `${color}28` },
      ]}
      accessibilityLabel={`${label}: ${value}`}
    >
      <View style={styles.statTopRow}>
        <View style={[styles.statIconWrap, { backgroundColor: colors.surface }]}>
          <Ionicons name={icon} size={18} color={color} />
        </View>
        <Ionicons name="chevron-forward" size={15} color={colors.textMuted} />
      </View>
      <Text style={[styles.statValue, { color: colors.text }]}>{value}</Text>
      <Text style={[styles.statLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[styles.statSub, { color: colors.textSecondary }]} numberOfLines={1}>
        {subtitle}
      </Text>
    </Card>
  );
}

const styles = StyleSheet.create({
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  greetingCol: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  greeting: {
    ...TYPOGRAPHY.caption,
  },
  userName: {
    ...TYPOGRAPHY.h1,
  },
  dateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  dateChipText: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
  },
  heroCard: {
    marginBottom: SPACING.lg,
    padding: SPACING.xl,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: SPACING.xl,
  },
  heroLeft: {
    flex: 1,
    paddingRight: SPACING.sm,
  },
  heroEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  heroDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  heroLabel: {
    ...TYPOGRAPHY.captionMedium,
  },
  heroValue: {
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.7,
    fontVariant: ['tabular-nums'],
    marginTop: 6,
  },
  heroBadge: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  heroBadgeText: {
    ...TYPOGRAPHY.captionMedium,
  },
  heroActions: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  heroPrimaryBtn: {
    flex: 1,
    borderRadius: RADII.md,
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroPrimaryText: {
    color: '#FFFFFF',
    ...TYPOGRAPHY.captionMedium,
  },
  heroSecondaryBtn: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderRadius: RADII.md,
    minHeight: 44,
    paddingHorizontal: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  heroSecondaryText: {
    ...TYPOGRAPHY.captionMedium,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  statTile: {
    width: '47.8%',
    padding: SPACING.md,
    minHeight: 122,
    justifyContent: 'space-between',
  },
  statTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  statIconWrap: {
    width: 34,
    height: 34,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statValue: {
    ...TYPOGRAPHY.display,
    fontSize: 24,
    fontVariant: ['tabular-nums'],
  },
  statLabel: {
    ...TYPOGRAPHY.captionMedium,
    marginTop: 2,
  },
  statSub: {
    ...TYPOGRAPHY.small,
    marginTop: 1,
  },
  emptyInline: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
  },
  reminderList: {
    gap: SPACING.sm,
  },
  reminderCard: {
    padding: SPACING.md,
  },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  remTitle: {
    ...TYPOGRAPHY.bodyMedium,
  },
  remSub: {
    ...TYPOGRAPHY.small,
  },
});
