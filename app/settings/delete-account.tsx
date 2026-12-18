import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, ConfirmDialog, Input, Screen } from '@/components/ui';
import { deleteCurrentAuthUser } from '@/services/firebase/authService';
import { deleteAllUserFirestoreData } from '@/services/firebase/firestoreService';
import { cancelAllTrackedReminders } from '@/services/notifications/reminderService';
import { deleteAllUserAttachments } from '@/services/storage/attachmentService';
import { clearBillDraft } from '@/services/storage/draftService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function AccountDeletionScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const resetSettingsOnLogout = useSettingsStore((s) => s.resetOnLogout);
  const clearVault = useVaultStore((s) => s.clearOnLogout);

  const [confirmPhrase, setConfirmPhrase] = useState('');
  const [confirmDialog, setConfirmDialog] = useState(false);
  const [busy, setBusy] = useState(false);

  const canProceed = confirmPhrase.trim().toUpperCase() === 'DELETE';

  const handleDeleteAccount = async () => {
    if (!user?.uid) return;
    setBusy(true);
    try {
      await cancelAllTrackedReminders(user.uid);
      await deleteAllUserFirestoreData(user.uid);
      deleteAllUserAttachments(user.uid);
      await clearBillDraft(user.uid);
      await deleteCurrentAuthUser();
      await resetSettingsOnLogout();
      clearVault();
      setConfirmDialog(false);
      router.replace('/(auth)/login');
    } catch (err) {
      setConfirmDialog(false);
      Alert.alert(
        'Account Deletion',
        err instanceof Error
          ? err.message
          : 'Could not complete deletion. Please sign in again and retry.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll keyboardAvoiding>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Delete Account</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card
        style={[
          styles.warnCard,
          { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
        ]}
      >
        <Ionicons name="warning-outline" size={32} color={colors.danger} />
        <Text style={[styles.warnTitle, { color: colors.danger }]}>
          Permanent Data Removal
        </Text>
        <Text style={[styles.warnBody, { color: colors.text }]}>
          Deleting your account permanently erases:{'\n'}
          • Your Firebase authentication account ({user?.email}){'\n'}
          • All bills, products, warranties, categories, and claims in Firestore{'\n'}
          • All locally stored receipt photos and PDFs on this device{'\n'}
          • All scheduled warranty and return reminders
        </Text>
      </Card>

      <Button
        title="Export Backup Before Deleting"
        variant="outline"
        onPress={() => router.push('/settings/backup')}
        style={{ marginBottom: SPACING.xl }}
      />

      <Input
        label="Type DELETE to confirm"
        placeholder="DELETE"
        autoCapitalize="characters"
        value={confirmPhrase}
        onChangeText={setConfirmPhrase}
      />

      <Button
        title="Permanently Delete My Account"
        variant="danger"
        disabled={!canProceed}
        loading={busy}
        onPress={() => setConfirmDialog(true)}
      />

      <ConfirmDialog
        visible={confirmDialog}
        title="Final Confirmation"
        message="This will immediately and permanently delete your BillKeeper account and all data. Are you completely sure?"
        confirmLabel="Delete Forever"
        destructive
        loading={busy}
        onConfirm={() => void handleDeleteAccount()}
        onCancel={() => setConfirmDialog(false)}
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
  title: {
    ...TYPOGRAPHY.h2,
  },
  warnCard: {
    gap: SPACING.sm,
    marginBottom: SPACING.xl,
  },
  warnTitle: {
    ...TYPOGRAPHY.h2,
  },
  warnBody: {
    ...TYPOGRAPHY.body,
    lineHeight: 22,
  },
});
