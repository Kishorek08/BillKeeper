import React, { useMemo } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card, EmptyState, Screen } from '@/components/ui';
import { evaluateReturnWindow } from '@/features/warranties/warrantyEngine';
import { useVaultStore } from '@/store/vaultStore';
import { useTheme } from '@/theme/ThemeProvider';
import { SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN } from '@/utils/formatters';

export default function ReturnDeadlinesScreen() {
  const { colors } = useTheme();
  const products = useVaultStore((s) => s.products);
  const bills = useVaultStore((s) => s.bills);

  const items = useMemo(() => {
    const billMap = new Map(bills.map((b) => [b.id, b]));
    return products
      .filter((p) => !p.isDeleted && !p.isArchived)
      .map((p) => ({
        product: p,
        bill: billMap.get(p.billId),
        returnEval: evaluateReturnWindow(p.purchaseDate, p.returnWindowDays),
      }))
      .filter((x) => x.returnEval.hasReturnWindow)
      .sort((a, b) => {
        if (a.returnEval.isExpired !== b.returnEval.isExpired) {
          return a.returnEval.isExpired ? 1 : -1;
        }
        return (a.returnEval.remainingDays ?? 999) - (b.returnEval.remainingDays ?? 999);
      });
  }, [products, bills]);

  return (
    <Screen contentContainerStyle={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10}>
          <Ionicons name="arrow-back" size={24} color={colors.text} />
        </Pressable>
        <Text style={[styles.title, { color: colors.text }]}>Return Deadlines</Text>
        <View style={{ width: 24 }} />
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.product.id}
        renderItem={({ item }) => (
          <Card
            onPress={() => router.push(`/bills/product/${item.product.id}`)}
            style={styles.card}
          >
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: colors.text }]}>{item.product.name}</Text>
                <Text style={[styles.meta, { color: colors.textSecondary }]}>
                  {item.bill?.merchantName ?? 'Merchant'} • Last return:{' '}
                  {formatDateIN(item.returnEval.deadlineDate)}
                </Text>
              </View>
              <Badge
                label={item.returnEval.label}
                tone={
                  item.returnEval.isExpired
                    ? 'neutral'
                    : item.returnEval.isDueSoon
                      ? 'warning'
                      : 'info'
                }
              />
            </View>
          </Card>
        )}
        ListEmptyComponent={
          <EmptyState
            icon="return-down-back-outline"
            title="No return windows tracked"
            description="Set a return window (e.g. 7 or 10 days) when adding a product to track return deadlines."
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
