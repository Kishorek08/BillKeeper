import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Line, Rect, Text as SvgText } from 'react-native-svg';
import { useTheme } from '@/theme/ThemeProvider';
import { RADII, SPACING, TYPOGRAPHY } from '@/theme/tokens';
import { formatINR } from '@/utils/formatters';

interface MonthlyChartProps {
  series: Array<{ monthKey: string; label: string; amountPaise: number }>;
}

export function MonthlySpendingChart({ series }: MonthlyChartProps) {
  const { colors } = useTheme();

  if (series.length === 0) {
    return (
      <Text style={[styles.empty, { color: colors.textMuted }]}>
        Add bills to view monthly spending trends.
      </Text>
    );
  }

  const maxAmount = Math.max(1, ...series.map((s) => s.amountPaise));
  const chartHeight = 148;
  const barAreaHeight = 110;
  const barWidth = Math.max(20, Math.min(36, Math.floor(280 / series.length)));
  const gap = 12;
  const svgWidth = Math.max(300, series.length * (barWidth + gap) + 16);

  return (
    <View style={styles.chartWrap}>
      <Svg width="100%" height={chartHeight} viewBox={`0 0 ${svgWidth} ${chartHeight}`}>
        {[0.25, 0.5, 0.75, 1].map((step) => {
          const lineY = Math.round(14 + barAreaHeight * (1 - step));
          return (
            <Line
              key={step}
              x1={6}
              y1={lineY}
              x2={svgWidth - 6}
              y2={lineY}
              stroke={colors.border}
              strokeWidth={1}
              strokeDasharray="3,4"
            />
          );
        })}
        {series.map((item, idx) => {
          const ratio = item.amountPaise / maxAmount;
          const barH = Math.max(6, Math.round(ratio * barAreaHeight));
          const x = 10 + idx * (barWidth + gap);
          const y = barAreaHeight - barH + 14;
          const isLatest = idx === series.length - 1;
          return (
            <React.Fragment key={item.monthKey}>
              <Rect
                x={x}
                y={y}
                width={barWidth}
                height={barH}
                rx={7}
                fill={isLatest ? colors.primary : `${colors.primary}CC`}
              />
              <SvgText
                x={x + barWidth / 2}
                y={chartHeight - 6}
                fontSize={10}
                fill={colors.textMuted}
                textAnchor="middle"
              >
                {item.label}
              </SvgText>
            </React.Fragment>
          );
        })}
      </Svg>
    </View>
  );
}

interface CategoryBreakdownChartProps {
  items: Array<{
    categoryId: string;
    name: string;
    color: string;
    amountPaise: number;
    percent: number;
  }>;
}

export function CategoryBreakdownBars({ items }: CategoryBreakdownChartProps) {
  const { colors } = useTheme();

  if (items.length === 0) {
    return (
      <Text style={[styles.empty, { color: colors.textMuted }]}>
        No category spending in this period.
      </Text>
    );
  }

  return (
    <View style={styles.catList}>
      {items.slice(0, 7).map((item) => (
        <View key={item.categoryId} style={styles.catRow}>
          <View style={styles.catHeader}>
            <View style={styles.catTitleRow}>
              <View style={[styles.dot, { backgroundColor: item.color }]} />
              <Text style={[styles.catName, { color: colors.text }]} numberOfLines={1}>
                {item.name}
              </Text>
            </View>
            <Text style={[styles.catAmount, { color: colors.text }]}>
              {formatINR(item.amountPaise)} ({item.percent}%)
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.max(4, item.percent)}%`,
                  backgroundColor: item.color,
                },
              ]}
            />
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  chartWrap: {
    width: '100%',
    alignItems: 'center',
  },
  empty: {
    ...TYPOGRAPHY.caption,
    textAlign: 'center',
    paddingVertical: SPACING.lg,
  },
  catList: {
    gap: SPACING.md,
  },
  catRow: {
    gap: 5,
  },
  catHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  catTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
    flex: 1,
    paddingRight: SPACING.sm,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: RADII.full,
  },
  catName: {
    ...TYPOGRAPHY.captionMedium,
  },
  catAmount: {
    ...TYPOGRAPHY.captionMedium,
  },
  track: {
    height: 8,
    borderRadius: RADII.full,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: RADII.full,
  },
});
