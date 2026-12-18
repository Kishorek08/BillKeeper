import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, EmptyState, Screen } from '@/components/ui';
import { evaluateWarranty } from '@/features/warranties/warrantyEngine';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN } from '@/utils/formatters';

export default function ExpiredWarrantiesScreen() {
  const { colors } = useTheme();
  const products = useVaultStore((s) => s.products);
  const bills = useVaultStore((s) => s.bills);

  const items = useMemo(() => {
    const billMap = new Map(bills.map((b) => [b.id, b]));
    return products
      .filter((p) => !p.isDeleted)
      .map((p) => ({
        product: p,
        bill: billMap.get(p.billId),
        evalResult: evaluateWarranty(p.purchaseDate, p.warranty),
      }))
      .filter((x) => x.evalResult.status === 'expired')
      .sort(
        (a, b) =>
          (b.evalResult.remainingDays ?? -9999) - (a.evalResult.remainingDays ?? -9999)
      );
  }, [products, bills]);

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Expired Warranties</Text>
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
                  {item.bill?.merchantName ?? 'Merchant'} • Expired{' '}
                  {formatDateIN(item.evalResult.expiryDate)}
                </Text>
              </View>
              <Badge label={item.evalResult.remainingLabel} tone="danger" />
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="checkmark-circle-outline"
            title="No expired warranties"
            description="None of your tracked products have expired warranties yet."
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
    alignItems: 'center',
    gap: SPACING.sm,
  },
  name: {
    ...TYPOGRAPHY.h3,
  },
  meta: {
    ...TYPOGRAPHY.caption,
  },
});
