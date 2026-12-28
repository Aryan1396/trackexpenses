import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ThemePalette } from '../theme/colors';
import { formatShortCurrency } from '../utils/format';

export interface DonutSlice {
  id: number;
  name: string;
  emoji: string;
  color: string;
  amount: number;
}

interface CategoryDonutChartProps {
  slices: DonutSlice[];
  totalSpent: number;
  theme: ThemePalette;
  currency: string;
  onSlicePress?: (slice: DonutSlice) => void;
}

const DISTINCT_PIE_COLORS = [
  '#E11D48',
  '#2563EB',
  '#D97706',
  '#059669',
  '#7C3AED',
  '#0891B2',
  '#EA580C',
  '#4F46E5',
  '#16A34A',
  '#DB2777',
  '#CA8A04',
  '#0D9488',
];

export function assignDistinctSliceColors(slices: DonutSlice[]): DonutSlice[] {
  const used = new Set<string>();
  return slices.map((slice, idx) => {
    const raw = (slice.color || '').toUpperCase();
    let finalColor = slice.color;
    if (!raw || used.has(raw)) {
      const next = DISTINCT_PIE_COLORS.find((c) => !used.has(c.toUpperCase()));
      finalColor = next ?? DISTINCT_PIE_COLORS[idx % DISTINCT_PIE_COLORS.length];
    }
    used.add(finalColor.toUpperCase());
    return finalColor === slice.color ? slice : { ...slice, color: finalColor };
  });
}

export function CategoryDonutChart({
  slices,
  totalSpent,
  theme,
  currency,
  onSlicePress,
}: CategoryDonutChartProps) {
  const size = 118;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = totalSpent > 0 ? totalSpent : 1;

  let cumulativePercent = 0;
  const topSlices = assignDistinctSliceColors(slices.filter((s) => s.amount > 0).slice(0, 6));

  return (
    <View style={styles.container}>
      <View style={[styles.chartWrap, { width: size, height: size }]}>
        <Svg width={size} height={size}>
          <G rotation="-90" origin={`${size / 2}, ${size / 2}`}>
            <Circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              stroke={theme.bgSubtle}
              strokeWidth={strokeWidth}
              fill="none"
            />
            {topSlices.map((slice) => {
              const pct = slice.amount / safeTotal;
              const strokeDasharray = `${pct * circumference} ${circumference}`;
              const strokeDashoffset = -cumulativePercent * circumference;
              cumulativePercent += pct;
              return (
                <Circle
                  key={slice.id}
                  cx={size / 2}
                  cy={size / 2}
                  r={radius}
                  stroke={slice.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={strokeDasharray}
                  strokeDashoffset={strokeDashoffset}
                  strokeLinecap="butt"
                  fill="none"
                />
              );
            })}
          </G>
        </Svg>
        <View style={styles.centerText}>
          <Text style={[styles.centerLabel, { color: theme.textSecondary }]}>Total</Text>
          <Text style={[styles.centerValue, { color: theme.textPrimary }]}>
            {formatShortCurrency(totalSpent, currency)}
          </Text>
        </View>
      </View>

      <View style={styles.legend}>
        {topSlices.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No expenses yet
          </Text>
        ) : (
          topSlices.map((s) => {
            const pct = Math.round((s.amount / safeTotal) * 100);
            const RowComp: any = onSlicePress ? Pressable : View;
            return (
              <RowComp
                key={s.id}
                {...(onSlicePress ? { onPress: () => onSlicePress(s) } : {})}
                style={[styles.legendRow, { borderBottomColor: theme.border }]}
              >
                <View style={styles.legendLeft}>
                  <View style={[styles.dot, { backgroundColor: s.color }]} />
                  <Text
                    numberOfLines={1}
                    style={[styles.legendName, { color: theme.textPrimary }]}
                  >
                    {s.emoji} {s.name}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                  <Text numberOfLines={1} style={[styles.legendAmt, { color: theme.textPrimary }]}>
                    {formatShortCurrency(s.amount, currency)}{' '}
                    <Text style={{ color: s.color, fontWeight: '800' }}>({pct}%)</Text>
                  </Text>
                  {onSlicePress ? (
                    <Ionicons name="chevron-forward" size={14} color={theme.textSecondary} />
                  ) : null}
                </View>
              </RowComp>
            );
          })
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 16,
  },
  chartWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerText: {
    position: 'absolute',
    alignItems: 'center',
  },
  centerLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
  centerValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  legend: {
    width: '100%',
    gap: 8,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
    minWidth: 0,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    flexShrink: 0,
  },
  legendName: {
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  legendAmt: {
    fontSize: 13,
    fontWeight: '700',
    flexShrink: 0,
  },
  emptyText: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
  },
});
