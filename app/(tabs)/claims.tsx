import React, { useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, Vibration, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import {
  Badge,
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  Screen,
  SegmentedControl,
} from '@/components/ui';
import { CLAIM_STATUS_LABELS } from '@/constants/config';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { Claim, ClaimStatus } from '@/types/models';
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
  const user = useAuthStore((s) => s.user);
  const claims = useVaultStore((s) => s.claims);
  const deleteClaim = useVaultStore((s) => s.deleteClaim);
  const [filter, setFilter] = useState<'all' | 'open' | 'closed'>('all');
  const [claimToDelete, setClaimToDelete] = useState<Claim | null>(null);
  const [deleting, setDeleting] = useState(false);

  const activeClaims = useMemo(() => claims.filter((c) => !c.isDeleted), [claims]);

  const counts = useMemo(() => {
    const open = activeClaims.filter(
      (c) => c.status !== 'resolved' && c.status !== 'rejected'
    ).length;
    const closed = activeClaims.filter(
      (c) => c.status === 'resolved' || c.status === 'rejected'
    ).length;
    return { total: activeClaims.length, open, closed };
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

  const handleLongPressClaim = (item: Claim) => {
    try {
      Vibration.vibrate(25);
    } catch {
      // Ignore vibration errors
    }
    setClaimToDelete(item);
  };

  const handleConfirmDelete = async () => {
    if (!user?.uid || !claimToDelete || deleting) return;
    setDeleting(true);
    try {
      await deleteClaim(user.uid, claimToDelete.id);
      setClaimToDelete(null);
    } catch (err) {
      Alert.alert(
        'Delete Failed',
        err instanceof Error ? err.message : 'Unable to delete service claim.'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.text }]}>Service Claims</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Track warranty repairs & claims • Long-press a claim to remove
        </Text>
      </View>

      <View style={styles.summaryRow}>
        <SummaryPill
          label="Open"
          count={counts.open}
          color={colors.warning}
          tint={colors.warningSoft}
        />
        <SummaryPill
          label="Closed"
          count={counts.closed}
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
            { key: 'closed', label: 'Closed', count: counts.closed },
          ]}
        />
      </View>

      <FlatList
        data={visibleClaims}
        keyExtractor={(item) => item.id}
        style={styles.list}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.listContent,
          visibleClaims.length === 0 && styles.emptyListContent,
        ]}
        renderItem={({ item }) => (
          <Card
            onPress={() => router.push(`/claims/${item.id}`)}
            onLongPress={() => handleLongPressClaim(item)}
            accessibilityLabel={`${item.problemTitle}. Long press to delete.`}
            style={styles.claimCard}
          >
            <View style={styles.cardTop}>
              <View style={{ flex: 1, minWidth: 0 }}>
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
            title={
              filter === 'closed'
                ? 'No closed claims yet'
                : filter === 'open'
                  ? 'No open claims'
                  : 'No service claims'
            }
            description={
              filter === 'closed'
                ? 'Resolved or rejected warranty claims will appear here.'
                : 'Log a claim below or ask the Complaint Assistant to draft a message.'
            }
          />
        }
      />

      {/* Consistent Docked Bottom Controls Across All Tabs (ChatGPT-Style Assistant Bar + Primary CTA) */}
      <View style={[styles.bottomDock, { borderTopColor: colors.border }]}>
        <Pressable
          onPress={() => router.push('/claims/complaint')}
          style={({ pressed }) => [
            styles.assistantBar,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.borderStrong,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Open Complaint Assistant"
        >
          <Ionicons name="sparkles-outline" size={18} color={colors.textSecondary} />
          <Text style={[styles.assistantPlaceholder, { color: colors.textSecondary }]} numberOfLines={1}>
            Ask Complaint Assistant to draft or reply...
          </Text>
          <View style={[styles.assistantSendBtn, { backgroundColor: colors.text }]}>
            <Ionicons name="arrow-up" size={14} color={colors.background} />
          </View>
        </Pressable>

        <Button
          title="Log New Service Claim"
          onPress={() => router.push('/claims/new')}
          leftIcon={<Ionicons name="add-circle-outline" size={18} color="#FFFFFF" />}
        />
      </View>

      <ConfirmDialog
        visible={Boolean(claimToDelete)}
        title="Delete Service Claim?"
        message={
          claimToDelete
            ? `Permanently delete "${claimToDelete.problemTitle}" (${claimToDelete.productNameSnapshot}) and its timeline?`
            : ''
        }
        confirmLabel="Delete Claim"
        destructive
        loading={deleting}
        onCancel={() => setClaimToDelete(null)}
        onConfirm={() => void handleConfirmDelete()}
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
    marginTop: SPACING.xs,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.display,
  },
  subtitle: {
    ...TYPOGRAPHY.caption,
    marginTop: 2,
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
  list: {
    flex: 1,
  },
  listContent: {
    paddingBottom: SPACING.md,
    gap: SPACING.md,
  },
  emptyListContent: {
    flexGrow: 1,
    justifyContent: 'center',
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
  bottomDock: {
    paddingTop: SPACING.sm,
    paddingBottom: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: SPACING.sm,
  },
  assistantBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingLeft: SPACING.md,
    paddingRight: 6,
    paddingVertical: 8,
  },
  assistantPlaceholder: {
    flex: 1,
    ...TYPOGRAPHY.caption,
  },
  assistantSendBtn: {
    width: 28,
    height: 28,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
