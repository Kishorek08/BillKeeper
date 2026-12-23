import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Badge, Card } from '@/components/ui';
import { WarrantyEvaluation } from '@/features/warranties/warrantyEngine';
import { Bill, Category, Product, WarrantyStatus } from '@/types/models';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatDateIN, formatINR } from '@/utils/formatters';

interface BillCardProps {
  bill: Bill;
  products: Product[];
  category: Category;
  warrantySummary: WarrantyEvaluation;
  onPress: () => void;
  onToggleFavourite?: () => void;
}

export function warrantyTone(status: WarrantyStatus) {
  switch (status) {
    case 'active':
      return 'success' as const;
    case 'expiring_soon':
      return 'warning' as const;
    case 'expired':
      return 'danger' as const;
    case 'lifetime':
      return 'primary' as const;
    default:
      return 'neutral' as const;
  }
}

export const BillCard = React.memo(function BillCard({
  bill,
  products,
  category,
  warrantySummary,
  onPress,
  onToggleFavourite,
}: BillCardProps) {
  const { colors } = useTheme();
  const primaryProduct = products[0];
  const extraCount = Math.max(0, products.length - 1);

  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`Bill from ${bill.merchantName} for ${formatINR(bill.totalAmountPaise)}`}
      style={styles.card}
    >
      <View style={styles.topRow}>
        <View style={[styles.catIcon, { backgroundColor: `${category.color}1C` }]}>
          <Ionicons
            name={(category.icon as keyof typeof Ionicons.glyphMap) || 'cube-outline'}
            size={20}
            color={category.color}
          />
        </View>

        <View style={styles.titleCol}>
          <Text style={[styles.merchant, { color: colors.text }]} numberOfLines={1}>
            {bill.merchantName}
          </Text>
          <Text style={[styles.productSub, { color: colors.textSecondary }]} numberOfLines={1}>
            {primaryProduct
              ? `${primaryProduct.name}${extraCount > 0 ? ` +${extraCount} more` : ''}`
              : category.name}
          </Text>
        </View>

        <View style={styles.rightCol}>
          <Text style={[styles.amount, { color: colors.text }]}>
            {formatINR(bill.totalAmountPaise)}
          </Text>
          {onToggleFavourite ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onToggleFavourite();
              }}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityLabel={bill.isFavourite ? 'Remove from favourites' : 'Mark as favourite'}
            >
              <Ionicons
                name={bill.isFavourite ? 'heart' : 'heart-outline'}
                size={18}
                color={bill.isFavourite ? colors.danger : colors.textMuted}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      <View style={[styles.bottomRow, { borderTopColor: colors.border }]}>
        <View style={styles.metaRow}>
          <Ionicons name="calendar-outline" size={13} color={colors.textMuted} />
          <Text style={[styles.metaText, { color: colors.textMuted }]}>
            {formatDateIN(bill.purchaseDate)}
          </Text>
          {bill.invoiceNumber ? (
            <View style={styles.attPill}>
              <Text style={[styles.metaText, { color: colors.textMuted }]} numberOfLines={1}>
                • #{bill.invoiceNumber}
              </Text>
            </View>
          ) : null}
          {bill.attachments.length > 0 ? (
            <View style={styles.attPill}>
              <Ionicons name="attach" size={13} color={colors.textMuted} />
              <Text style={[styles.metaText, { color: colors.textMuted }]}>
                {bill.attachments.length}
              </Text>
            </View>
          ) : null}
        </View>

        <Badge
          label={
            warrantySummary.status === 'none'
              ? category.name
              : `${warrantySummary.statusLabel}${
                  warrantySummary.remainingCompactLabel &&
                  warrantySummary.status !== 'expired' &&
                  warrantySummary.status !== 'lifetime'
                    ? ` • ${warrantySummary.remainingCompactLabel}`
                    : ''
                }`
          }
          tone={warrantyTone(warrantySummary.status)}
        />
      </View>
    </Card>
  );
});

const styles = StyleSheet.create({
  card: {
    marginBottom: SPACING.md,
    padding: SPACING.md + 2,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  catIcon: {
    width: 42,
    height: 42,
    borderRadius: RADII.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleCol: {
    flex: 1,
    gap: 2,
  },
  merchant: {
    ...TYPOGRAPHY.h3,
  },
  productSub: {
    ...TYPOGRAPHY.caption,
  },
  rightCol: {
    alignItems: 'flex-end',
    gap: 4,
  },
  amount: {
    ...TYPOGRAPHY.h3,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  bottomRow: {
    marginTop: SPACING.md,
    paddingTop: SPACING.sm + 2,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  attPill: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 6,
  },
  metaText: {
    ...TYPOGRAPHY.small,
  },
});
