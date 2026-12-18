import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { warrantyTone } from '@/components/BillCard';
import { WarrantyProgressBar } from '@/components/WarrantyProgressBar';
import { Badge, Card, EmptyState, Screen } from '@/components/ui';
import { evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { useSettingsStore } from '@/store/settingsStore';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN } from '@/utils/formatters';

export default function ExpiringWarrantiesScreen() {
  const { colors } = useTheme();
  const thresholdDays = useSettingsStore((s) => s.preferences.expiringSoonThresholdDays);
  const products = useVaultStore((s) => s.products);
  const bills = useVaultStore((s) => s.bills);

  const items = useMemo(() => {
    const billMap = new Map(bills.map((b) => [b.id, b]));
    return products
      .filter((p) => !p.isDeleted && !p.isArchived)
      .map((p) => ({
        product: p,
        bill: billMap.get(p.billId),
        evalResult: evaluateWarranty(p.purchaseDate, p.warranty, undefined, thresholdDays),
      }))
      .filter((x) => x.evalResult.status === 'expiring_soon')
      .sort(
        (a, b) =>
          (a.evalResult.remainingDays ?? 999) - (b.evalResult.remainingDays ?? 999)
      );
  }, [products, bills, thresholdDays]);

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Expiring Warranties</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.product.id}
        renderItem={({ item }) => (
          <Card
            onPress={() => router.push(`/warranties/${item.product.id}`)}
            style={styles.card}
          >
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: colors.text }]}>{item.product.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {item.bill?.merchantName ?? 'Merchant'} • Expires{' '}
                  {formatDateIN(item.evalResult.expiryDate)}
                </Text>
              </View>
              <Badge
                label={item.evalResult.remainingLabel}
                tone={warrantyTone(item.evalResult.status)}
              />
            </View>
            <View style={{ marginTop: SPACING.md }}>
              <WarrantyProgressBar
                status={item.evalResult.status}
                progressRatio={item.evalResult.progressRatio}
                remainingLabel={item.evalResult.remainingLabel}
              />
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="shield-checkmark-outline"
            title="Nothing expiring soon"
            description={`No products have warranties expiring within the next ${thresholdDays} days.`}
          />
        }
      />
    </Screen>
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
    marginBottom: SPACING.lg,
  },
  title: {
    ...TYPOGRAPHY.h2,
  },
  card: {
    marginBottom: SPACING.md,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: SPACING.sm,
  },
  name: {
    ...TYPOGRAPHY.h3,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
});
