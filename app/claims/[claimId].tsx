import React, { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, ConfirmDialog, Screen } from '@/components/ui';
import { CLAIM_STATUS_LABELS } from '@/constants/config';
import { subscribeToClaimTimeline } from '@/services/firebase/firestoreService';
import { exportClaimPdf } from '@/services/pdf/exportService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ClaimStatus, ClaimTimelineEvent } from '@/types/models';
import { formatDateIN, formatDateTimeIN, formatINR } from '@/utils/formatters';

const ALL_STATUSES: ClaimStatus[] = [
  'drafted',
  'sent',
  'in_progress',
  'awaiting_response',
  'under_inspection',
  'approved',
  'rejected',
  'resolved',
];

export default function ClaimDetailsScreen() {
  const { colors } = useTheme();
  const { claimId } = useLocalSearchParams<{ claimId: string }>();
  const user = useAuthStore((s) => s.user);
  const claims = useVaultStore((s) => s.claims);
  const updateClaimStatus = useVaultStore((s) => s.updateClaimStatus);
  const deleteClaim = useVaultStore((s) => s.deleteClaim);

  const [timeline, setTimeline] = useState<ClaimTimelineEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const claim = claims.find((c) => c.id === claimId);

  useEffect(() => {
    if (!user?.uid || !claimId) return;
    return subscribeToClaimTimeline(user.uid, claimId, setTimeline);
  }, [user?.uid, claimId]);

  if (!claim) {
    return (
      <Screen>
        <View style={styles.center}>
          <Text style={[styles.title, { color: colors.text }]}>Claim not found.</Text>
          <Button title="Go Back" onPress={() => router.back()} fullWidth={false} />
        </View>
      </Screen>
    );
  }

  const handleStatusChange = async (nextStatus: ClaimStatus) => {
    if (!user?.uid || nextStatus === claim.status) return;
    setBusy(true);
    try {
      await updateClaimStatus(
        user.uid,
        claim.id,
        nextStatus,
        `Status updated to ${CLAIM_STATUS_LABELS[nextStatus]}`
      );
    } catch (err) {
      Alert.alert('Update Failed', err instanceof Error ? err.message : 'Unable to update status.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportPdf = async () => {
    setBusy(true);
    try {
      await exportClaimPdf({ claim, timeline });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!user?.uid) return;
    setBusy(true);
    try {
      await deleteClaim(user.uid, claim.id);
      setConfirmDeleteOpen(false);
      router.back();
    } catch (err) {
      Alert.alert('Delete Failed', err instanceof Error ? err.message : 'Unable to delete claim.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>Claim Details</Text>
        <Pressable
          onPress={() => setConfirmDeleteOpen(true)}
          hitSlop={10}
          accessibilityLabel="Delete claim"
        >
          <Ionicons name="trash-outline" size={22} color={colors.danger} />
        </Pressable>
      </View>

      <Card style={styles.card}>
        <View style={styles.topRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.title, { color: colors.text }]}>{claim.problemTitle}</Text>
            <Text style={[styles.sub, { color: colors.textSecondary }]}>
              {claim.productNameSnapshot} • {claim.merchantNameSnapshot}
            </Text>
          </View>
          <Badge label={CLAIM_STATUS_LABELS[claim.status]} tone="primary" />
        </View>

        <Text style={[styles.description, { color: colors.text }]}>{claim.issueDescription}</Text>

        <View style={[styles.meta, { borderTopColor: colors.border }]}>
          <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
            Filed: {formatDateIN(claim.claimDate)}
          </Text>
          {claim.complaintReferenceNumber ? (
            <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
              Ref #: {claim.complaintReferenceNumber}
            </Text>
          ) : null}
          {claim.serviceCentreDetails ? (
            <Text style={[styles.metaLine, { color: colors.textSecondary }]}>
              Service Centre: {claim.serviceCentreDetails}
            </Text>
          ) : null}
          {claim.serviceCostPaise ? (
            <Text style={[styles.metaLine, { color: colors.text }]}>
              Service Cost: {formatINR(claim.serviceCostPaise)}
            </Text>
          ) : null}
        </View>
      </Card>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>Update Status</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.statusRow}
      >
        {ALL_STATUSES.map((st) => {
          const active = claim.status === st;
          return (
            <Pressable
              key={st}
              disabled={busy}
              onPress={() => void handleStatusChange(st)}
              style={[
                styles.statusChip,
                {
                  backgroundColor: active ? colors.primary : colors.surface,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  { color: active ? '#FFFFFF' : colors.textSecondary },
                ]}
              >
                {CLAIM_STATUS_LABELS[st]}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={styles.timelineHeader}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Recent Timeline ({timeline.length})
        </Text>
        <Pressable onPress={() => router.push(`/claims/timeline/${claim.id}`)}>
          <Text style={[styles.link, { color: colors.primary }]}>Full timeline & log</Text>
        </Pressable>
      </View>

      <Card style={styles.card}>
        {timeline.length === 0 ? (
          <Text style={[styles.sub, { color: colors.textMuted }]}>No timeline entries yet.</Text>
        ) : (
          timeline.slice(0, 4).map((ev) => (
            <View key={ev.id} style={[styles.evRow, { borderBottomColor: colors.border }]}>
              <Text style={[styles.evTitle, { color: colors.text }]}>{ev.title}</Text>
              <Text style={[styles.evMeta, { color: colors.textMuted }]}>
                {CLAIM_STATUS_LABELS[ev.status]} • {formatDateTimeIN(ev.eventDate)}
              </Text>
            </View>
          ))
        )}
      </Card>

      <View style={styles.actions}>
        <Button
          title="Generate & Share Complaint"
          onPress={() =>
            router.push({
              pathname: '/claims/complaint',
              params: { claimId: claim.id, productId: claim.productId, billId: claim.billId },
            })
          }
          leftIcon={<Ionicons name="chatbubble-ellipses-outline" size={18} color="#FFFFFF" />}
        />
        <Button
          title="Add Follow-up / Service Visit"
          variant="outline"
          onPress={() => router.push(`/claims/timeline/${claim.id}`)}
        />
        <Button
          title="Export Claim Report (PDF)"
          variant="outline"
          onPress={() => void handleExportPdf()}
          loading={busy}
        />
      </View>

      <ConfirmDialog
        visible={confirmDeleteOpen}
        title="Delete Service Claim?"
        message={`Permanently delete "${claim.problemTitle}" and its timeline history?`}
        confirmLabel="Delete Claim"
        destructive
        loading={busy}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: SPACING.sm,
    marginBottom: SPACING.lg,
  },
  headerTitle: {
    ...TYPOGRAPHY.h2,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: SPACING.md,
  },
  card: {
    marginBottom: SPACING.lg,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
    marginBottom: SPACING.md,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  sub: {
    ...TYPOGRAPHY.caption,
  },
  description: {
    ...TYPOGRAPHY.body,
    lineHeight: 22,
  },
  meta: {
    marginTop: SPACING.md,
    paddingTop: SPACING.md,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  metaLine: {
    ...TYPOGRAPHY.caption,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.sm,
  },
  statusRow: {
    gap: SPACING.sm,
    paddingBottom: SPACING.lg,
  },
  statusChip: {
    paddingHorizontal: SPACING.md,
    paddingVertical: 7,
    borderRadius: RADII.full,
    borderWidth: 1,
  },
  statusText: {
    ...TYPOGRAPHY.small,
  },
  timelineHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  link: {
    ...TYPOGRAPHY.captionMedium,
  },
  evRow: {
    paddingVertical: SPACING.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  evTitle: {
    ...TYPOGRAPHY.bodyMedium,
  },
  evMeta: {
    ...TYPOGRAPHY.small,
  },
  actions: {
    gap: SPACING.md,
  },
});
