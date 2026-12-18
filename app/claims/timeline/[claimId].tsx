import React, { useEffect, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Button, Card, Input, Screen } from '@/components/ui';
import { CLAIM_STATUS_LABELS } from '@/constants/config';
import { subscribeToClaimTimeline } from '@/services/firebase/firestoreService';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { ClaimTimelineEvent } from '@/types/models';
import { formatDateTimeIN } from '@/utils/formatters';

export default function ClaimTimelineScreen() {
  const { colors } = useTheme();
  const { claimId } = useLocalSearchParams<{ claimId: string }>();
  const user = useAuthStore((s) => s.user);
  const claims = useVaultStore((s) => s.claims);
  const updateClaimStatus = useVaultStore((s) => s.updateClaimStatus);

  const claim = claims.find((c) => c.id === claimId);
  const [events, setEvents] = useState<ClaimTimelineEvent[]>([]);
  const [updateTitle, setUpdateTitle] = useState('');
  const [updateNotes, setUpdateNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user?.uid || !claimId) return;
    return subscribeToClaimTimeline(user.uid, claimId, setEvents);
  }, [user?.uid, claimId]);

  const handleAddUpdate = async () => {
    if (!user?.uid || !claim || !updateTitle.trim()) {
      Alert.alert('Enter Update Title', 'Describe the follow-up call or service centre visit.');
      return;
    }
    setSaving(true);
    try {
      await updateClaimStatus(
        user.uid,
        claim.id,
        claim.status,
        updateTitle.trim(),
        updateNotes.trim()
      );
      setUpdateTitle('');
      setUpdateNotes('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Claim Timeline</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={styles.formCard}>
        <Text style={[styles.sectionTitle, { color: colors.text }]}>
          Log Follow-up / Service Visit
        </Text>
        <Input
          label="Update Summary *"
          placeholder="e.g., Visited Samsung Service Centre, job sheet issued"
          value={updateTitle}
          onChangeText={setUpdateTitle}
        />
        <Input
          label="Details"
          placeholder="Engineer name, parts ordered, or call notes"
          multiline
          value={updateNotes}
          onChangeText={setUpdateNotes}
        />
        <Button title="Add Timeline Entry" onPress={() => void handleAddUpdate()} loading={saving} />
      </Card>

      <Text style={[styles.sectionTitle, { color: colors.text }]}>History ({events.length})</Text>
      <View style={styles.timeline}>
        {events.map((ev) => (
          <Card key={ev.id} style={styles.evCard}>
            <View style={styles.evHeader}>
              <Text style={[styles.evTitle, { color: colors.text }]}>{ev.title}</Text>
              <Badge label={CLAIM_STATUS_LABELS[ev.status]} tone="primary" />
            </View>
            {ev.description ? (
              <Text style={[styles.evDesc, { color: colors.textSecondary }]}>
                {ev.description}
              </Text>
            ) : null}
            <Text style={[styles.evDate, { color: colors.textMuted }]}>
              {formatDateTimeIN(ev.eventDate)}
            </Text>
          </Card>
        ))}
      </View>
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
  title: {
    ...TYPOGRAPHY.h2,
  },
  formCard: {
    marginBottom: SPACING.xl,
  },
  sectionTitle: {
    ...TYPOGRAPHY.h3,
    marginBottom: SPACING.md,
  },
  timeline: {
    gap: SPACING.md,
  },
  evCard: {
    padding: SPACING.md,
    gap: 6,
  },
  evHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  evTitle: {
    ...TYPOGRAPHY.bodyMedium,
    flex: 1,
  },
  evDesc: {
    ...TYPOGRAPHY.caption,
  },
  evDate: {
    ...TYPOGRAPHY.small,
  },
});
