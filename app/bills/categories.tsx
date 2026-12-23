import React, { useMemo, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Button, Card, Input, Screen } from '@/components/ui';
import { useAuthStore } from '@/store/authStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatINR } from '@/utils/formatters';

const CUSTOM_COLORS = ['#0052CC', '#00997A', '#0284C7', '#D97706', '#DC2626', '#7C3AED'];
const CUSTOM_ICONS = [
  'pricetag-outline',
  'bicycle-outline',
  'camera-outline',
  'musical-notes-outline',
  'barbell-outline',
  'book-outline',
];

export default function CategoriesScreen() {
  const { colors } = useTheme();
  const user = useAuthStore((s) => s.user);
  const bills = useVaultStore((s) => s.bills);
  const customCategories = useVaultStore((s) => s.customCategories);
  const addCustomCategory = useVaultStore((s) => s.addCustomCategory);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState('');
  const [selectedColor, setSelectedColor] = useState(CUSTOM_COLORS[0]!);
  const [selectedIcon, setSelectedIcon] = useState(CUSTOM_ICONS[0]!);
  const [saving, setSaving] = useState(false);

  const categories = useMemo(
    () => useVaultStore.getState().getAllCategories(),
    [customCategories]
  );

  const categoryStats = useMemo(() => {
    const map = new Map<string, { count: number; totalPaise: number }>();
    for (const bill of bills.filter((b) => !b.isDeleted)) {
      const prev = map.get(bill.primaryCategoryId) ?? { count: 0, totalPaise: 0 };
      map.set(bill.primaryCategoryId, {
        count: prev.count + 1,
        totalPaise: prev.totalPaise + bill.totalAmountPaise,
      });
    }
    return map;
  }, [bills]);

  const handleCreate = async () => {
    if (!user?.uid || name.trim().length < 2) {
      Alert.alert('Invalid Name', 'Enter a category name of at least 2 characters.');
      return;
    }
    setSaving(true);
    try {
      await addCustomCategory(user.uid, name, selectedIcon, selectedColor);
      setName('');
      setModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen scroll>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Categories</Text>
        <Pressable onPress={() => setModalOpen(true)} hitSlop={10}>
          <Ionicons name="add-circle-outline" size={26} color={colors.primary} />
        </Pressable>
      </View>

      <View style={styles.list}>
        {categories.map((cat) => {
          const stats = categoryStats.get(cat.id) ?? { count: 0, totalPaise: 0 };
          return (
            <Card
              key={cat.id}
              onPress={() =>
                router.push({ pathname: '/(tabs)/bills', params: { categoryId: cat.id } })
              }
              style={styles.catCard}
            >
              <View style={styles.catTopRow}>
                <View style={[styles.iconBox, { backgroundColor: `${cat.color}18` }]}>
                  <Ionicons
                    name={(cat.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
                    size={20}
                    color={cat.color}
                  />
                </View>
                <View style={[styles.countPill, { backgroundColor: colors.surfaceMuted }]}>
                  <Text style={[styles.countText, { color: colors.textSecondary }]}>
                    {stats.count}
                  </Text>
                </View>
              </View>
              <Text style={[styles.catName, { color: colors.text }]} numberOfLines={1}>
                {cat.name}
              </Text>
              <Text style={[styles.catMeta, { color: colors.textSecondary }]} numberOfLines={1}>
                {stats.totalPaise > 0 ? formatINR(stats.totalPaise) : 'No bills yet'}
              </Text>
              {!cat.isDefault ? (
                <Text style={[styles.customTag, { color: colors.primary }]}>Custom</Text>
              ) : null}
            </Card>
          );
        })}
      </View>

      <Modal visible={modalOpen} transparent animationType="fade" onRequestClose={() => setModalOpen(false)}>
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.modalTitle, { color: colors.text }]}>New Custom Category</Text>
            <Input
              label="Category Name"
              placeholder="e.g., Fitness, Cameras, Books"
              value={name}
              onChangeText={setName}
            />
            <Text style={[styles.pickerLabel, { color: colors.textSecondary }]}>Icon</Text>
            <View style={styles.pickerRow}>
              {CUSTOM_ICONS.map((ic) => (
                <Pressable
                  key={ic}
                  onPress={() => setSelectedIcon(ic)}
                  style={[
                    styles.iconOption,
                    {
                      borderColor: selectedIcon === ic ? colors.primary : colors.border,
                      backgroundColor: selectedIcon === ic ? colors.primarySoft : 'transparent',
                    },
                  ]}
                >
                  <Ionicons
                    name={ic as keyof typeof Ionicons.glyphMap}
                    size={20}
                    color={selectedColor}
                  />
                </Pressable>
              ))}
            </View>
            <Text style={[styles.pickerLabel, { color: colors.textSecondary }]}>Color</Text>
            <View style={styles.pickerRow}>
              {CUSTOM_COLORS.map((col) => (
                <Pressable
                  key={col}
                  onPress={() => setSelectedColor(col)}
                  style={[
                    styles.colorDot,
                    { backgroundColor: col, borderWidth: selectedColor === col ? 3 : 0, borderColor: colors.text },
                  ]}
                />
              ))}
            </View>
            <View style={styles.modalActions}>
              <Button
                title="Cancel"
                variant="outline"
                onPress={() => setModalOpen(false)}
                style={{ flex: 1 }}
              />
              <Button
                title="Create"
                onPress={() => void handleCreate()}
                loading={saving}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </View>
      </Modal>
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
  list: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.md,
  },
  catCard: {
    width: '47.8%',
    padding: SPACING.md,
    minHeight: 112,
    justifyContent: 'space-between',
  },
  catTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SPACING.sm,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  countText: {
    ...TYPOGRAPHY.small,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  catName: {
    ...TYPOGRAPHY.h3,
    marginBottom: 2,
  },
  catMeta: {
    ...TYPOGRAPHY.caption,
    fontVariant: ['tabular-nums'],
  },
  customTag: {
    ...TYPOGRAPHY.small,
    fontWeight: '600',
    marginTop: 4,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    padding: SPACING.xl,
  },
  modalCard: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  modalTitle: {
    ...TYPOGRAPHY.h2,
  },
  pickerLabel: {
    ...TYPOGRAPHY.captionMedium,
  },
  pickerRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
    flexWrap: 'wrap',
  },
  iconOption: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 32,
    height: 32,
    borderRadius: RADII.full,
  },
  modalActions: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.sm,
  },
});
