import React, { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Screen } from '@/components/ui';
import { pruneOrphanedAttachments } from '@/services/storage/attachmentService';
import {
  createLocalBackupArchive,
  restoreFromBackupArchive,
} from '@/services/storage/backupService';
import { useAuthStore } from '@/store/authStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';

export default function BackupAndRestoreScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const suppressAutoLockForExternalFlow = useSettingsStore(
    (s) => s.suppressAutoLockForExternalFlow
  );
  const bills = useVaultStore((s) => s.bills);
  const products = useVaultStore((s) => s.products);
  const claims = useVaultStore((s) => s.claims);
  const customCategories = useVaultStore((s) => s.customCategories);

  const [creating, setCreating] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const handleCreateBackup = async () => {
    if (!user?.uid) return;
    setCreating(true);
    setStatusMsg(null);
    suppressAutoLockForExternalFlow();
    try {
      await createLocalBackupArchive({
        uid: user.uid,
        bills,
        products,
        claims,
        customCategories,
      });
      setStatusMsg('Backup archive created and shared successfully.');
    } catch (err) {
      Alert.alert('Backup Failed', err instanceof Error ? err.message : 'Unable to create backup.');
    } finally {
      setCreating(false);
    }
  };

  const handleRestoreBackup = async () => {
    if (!user?.uid) return;
    setRestoring(true);
    setStatusMsg(null);
    suppressAutoLockForExternalFlow();
    try {
      const picked = await DocumentPicker.getDocumentAsync({
        type: ['application/zip', 'application/octet-stream'],
        copyToCacheDirectory: true,
      });
      if (picked.canceled || !picked.assets[0]?.uri) {
        setRestoring(false);
        return;
      }
      const res = await restoreFromBackupArchive({
        uid: user.uid,
        archiveUri: picked.assets[0].uri,
      });
      setStatusMsg(
        `Restored ${res.restoredBills} bills and ${res.restoredAttachments} local attachment(s).`
      );
    } catch (err) {
      Alert.alert(
        'Restore Failed',
        err instanceof Error ? err.message : 'Invalid or corrupted backup archive.'
      );
    } finally {
      setRestoring(false);
    }
  };

  const handlePruneOrphans = () => {
    if (!user?.uid) return;
    const referenced = new Set<string>();
    for (const b of bills) {
      for (const att of b.attachments) {
        referenced.add(att.fileName);
      }
    }
    const removed = pruneOrphanedAttachments(user.uid, referenced);
    Alert.alert('Storage Cleanup', `Removed ${removed} orphaned attachment file(s).`);
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Backup & Restore</Text>
        <View style={{ width: 24 }} />
      </View>

      <Card style={[styles.noticeCard, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]}>
        <Text style={[styles.noticeTitle, { color: colors.text }]}>
          How Your Data & Photos Are Stored
        </Text>
        <Text style={[styles.noticeBody, { color: colors.textSecondary }]}>
          • Structured bill text, products, warranties, and claims sync automatically to Cloud Firestore when online and restore when you sign in on a new phone.{'\n'}
          • Original bill images and PDFs are stored ONLY on this device and do not automatically transfer between devices.{'\n'}
          • Uninstalling BillKeeper removes local attachments unless you export a .zip backup below first.
        </Text>
      </Card>

      {statusMsg ? (
        <Card style={[styles.statusCard, { backgroundColor: colors.secondarySoft, borderColor: colors.secondary }]}>
          <Text style={[styles.statusText, { color: colors.secondary }]}>{statusMsg}</Text>
        </Card>
      ) : null}

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Export Full Local Backup</Text>
        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Packages your bills, products, claims, custom categories, and local receipt images/PDFs into a validated .zip archive.
        </Text>
        <Button
          title="Create Backup (.zip)"
          onPress={() => void handleCreateBackup()}
          loading={creating}
          leftIcon={<Ionicons name="cloud-download-outline" size={18} color="#FFFFFF" />}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Restore from Backup</Text>
        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Select a previously exported BillKeeper .zip archive. Manifest and file paths are strictly validated before restoring.
        </Text>
        <Button
          title="Import & Restore Backup"
          variant="outline"
          onPress={() => void handleRestoreBackup()}
          loading={restoring}
          leftIcon={<Ionicons name="folder-open-outline" size={18} color={colors.text} />}
        />
      </Card>

      <Card style={styles.card}>
        <Text style={[styles.cardTitle, { color: colors.text }]}>Local Storage Maintenance</Text>
        <Text style={[styles.cardDesc, { color: colors.textSecondary }]}>
          Safely remove orphaned local files that are no longer referenced by any bill.
        </Text>
        <Button
          title="Clean Orphaned Files"
          variant="ghost"
          onPress={handlePruneOrphans}
        />
      </Card>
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
  noticeCard: {
    marginBottom: SPACING.lg,
    gap: SPACING.xs,
  },
  noticeTitle: {
    ...TYPOGRAPHY.h3,
  },
  noticeBody: {
    ...TYPOGRAPHY.caption,
    lineHeight: 20,
  },
  statusCard: {
    marginBottom: SPACING.lg,
  },
  statusText: {
    ...TYPOGRAPHY.captionMedium,
  },
  card: {
    marginBottom: SPACING.lg,
    gap: SPACING.md,
  },
  cardTitle: {
    ...TYPOGRAPHY.h3,
  },
  cardDesc: {
    ...TYPOGRAPHY.caption,
    lineHeight: 19,
  },
});
