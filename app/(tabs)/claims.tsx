import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, EmptyState, Screen, SegmentedControl } from '@/components/ui';
import { CLAIM_STATUS_LABELS } from '@/constants/config';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ClaimStatus } from '@/types/models';
import { formatDateIN, formatINR } from '@/utils/formatters';

function claimTone(status: ClaimStatus) {
  switch (status) {
    case 'resolved':
    case 'approved':
      return 'success' as const;
    case 'rejected':
      return 'danger' as const;
    case 'in_progress':
    case 'under_inspection':
    case 'sent':
      return 'primary' as const;
    case 'awaiting_response':
      return 'warning' as const;
    default:
      return 'neutral' as const;
  }
}

export default function ClaimsDashboardScreen() {
  const { colors } = useTheme();
  const claims = useVaultStore((s) => s.claims);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');

  const activeClaims = useMemo(() => claims.filter((c) => !c.isDeleted), [claims]);

  const counts = useMemo(() => {
    const open = activeClaims.filter(
      (c) => c.status !== 'resolved' && c.status !== 'rejected'
    ).length;
    const resolved = activeClaims.filter((c) => c.status === 'resolved').length;
    return { total: activeClaims.length, open, resolved };
  }, [activeClaims]);

  const visibleClaims = useMemo(() => {
    if (filter === 'open') {
      return activeClaims.filter((c) => c.status !== 'resolved' && c.status !== 'rejected');
    }
    if (filter === 'closed') {
      return activeClaims.filter((c) => c.status === 'resolved' || c.status === 'rejected');
    }
    return activeClaims;
  }, [activeClaims, filter]);

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <View>
          <Text style={[styles.title, { color: colors.text }]}>Service Claims</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Track warranty repairs, replacements & service centre visits
          </Text>
        </View>
        <Pressable
          onPress={() => router.push('/claims/new')}
          style={[styles.iconBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
          accessibilityLabel="Create new claim"
        >
          <Ionicons name="add" size={22} color="#FFFFFF" />
        </Pressable>
      </View>

      <View style={styles.summaryRow}>
        <SummaryPill
          label="Open"
          count={counts.open}
          color={colors.warning}
          tint={colors.warningSoft}
        />
        <SummaryPill
          label="Resolved"
          count={counts.resolved}
          color={colors.secondary}
          tint={colors.secondarySoft}
        />
        <SummaryPill
          label="Total"
          count={counts.total}
          color={colors.primary}
          tint={colors.primarySoft}
        />
      </View>

      <View style={styles.segmentedWrap}>
        <SegmentedControl
          value={filter}
          onChange={setFilter}
          options={[
            { key: 'all', label: 'All Claims', count: counts.total },
            { key: 'open', label: 'Open', count: counts.open },
            { key: 'closed', label: 'Closed', count: counts.resolved },
          ]}
        />
      </View>

      <FlatList
        data={visibleClaims}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <Card onPress={() => router.push(`/claims/${item.id}`)} style={styles.claimCard}>
            <View style={styles.cardTop}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.problemTitle, { color: colors.text }]} numberOfLines={1}>
                  {item.problemTitle}
                </Text>
                <Text style={[styles.productMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                  {item.productNameSnapshot} • {item.merchantNameSnapshot}
                </Text>
              </View>
              <Badge label={CLAIM_STATUS_LABELS[item.status]} tone={claimTone(item.status)} />
            </View>
            <View style={[styles.cardFooter, { borderTopColor: colors.border }]}>
              <Text style={[styles.footerText, { color: colors.textMuted }]}>
                Filed: {formatDateIN(item.claimDate)}
                {item.complaintReferenceNumber ? ` • Ref #${item.complaintReferenceNumber}` : ''}
              </Text>
              {item.serviceCostPaise ? (
                <Text style={[styles.costText, { color: colors.text }]}>
                  {formatINR(item.serviceCostPaise)}
                </Text>
              ) : null}
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="shield-checkmark-outline"
            title="No service claims"
            description="Start a warranty or repair claim directly from any saved product, or draft a formal complaint."
            actionLabel="Create New Claim"
            onAction={() => router.push('/claims/new')}
          />
        }
        ListFooterComponent={
          <View style={styles.footerWrap}>
            <Card style={[styles.complaintPromo, { borderColor: `${colors.primary}30` }]}>
              <View style={styles.promoRow}>
                <View style={[styles.promoIcon, { backgroundColor: colors.primarySoft }]}>
                  <Ionicons name="sparkles-outline" size={20} color={colors.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.promoTitle, { color: colors.text }]}>
                    Smart Complaint Generator
                  </Text>
                  <Text style={[styles.promoSub, { color: colors.textSecondary }]}>
                    Draft accurate warranty or refund complaints with AI or offline templates.
                  </Text>
                </View>
              </View>
              <Button
                title="Open Smart Complaint Generator"
                variant="outline"
                onPress={() => router.push('/claims/complaint')}
                leftIcon={<Ionicons name="document-text-outline" size={18} color={colors.primary} />}
              />
            </Card>
          </View>
        }
      />
    </Screen>
  );
}

function SummaryPill({
  label,
  count,
  color,
  tint,
}: {
  label: string;
  count: number;
  color: string;
  tint: string;
}) {
  const { colors } = useTheme();
  return (
    <Card style={[styles.summaryPill, { backgroundColor: tint, borderColor: `${color}28` }]}>
      <Text style={[styles.summaryNum, { color }]}>{count}</Text>
      <Text style={[styles.summaryLabel, { color: colors.textSecondary }]}>{label}</Text>
    </Card>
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
  subtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  summaryRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  summaryPill: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: SPACING.md,
    borderRadius: RADII.lg,
  },
  summaryNum: {
    ...TYPOGRAPHY.h1,
    fontVariant: ['tabular-nums'],
  },
  summaryLabel: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
    marginTop: 2,
  },
  segmentedWrap: {
    marginBottom: SPACING.md,
  },
  footerWrap: {
    marginTop: SPACING.md,
  },
  complaintPromo: {
    gap: SPACING.md,
    padding: SPACING.lg,
  },
  promoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  promoIcon: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  promoTitle: {
    ...TYPOGRAPHY.h3,
  },
  promoSub: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
  },
  listContent: {
    paddingBottom: SPACING.xxxl,
    gap: SPACING.md,
  },
  claimCard: {
    padding: SPACING.md + 2,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  problemTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: 2,
  },
  productMeta: {
    ...TYPOGRAPHY.caption,
  },
  cardFooter: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  footerText: {
    ...TYPOGRAPHY.small,
  },
  costText: {
    ...TYPOGRAPHY.captionMedium,
  },
});
