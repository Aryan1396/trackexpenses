import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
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
}

export function CategoryDonutChart({
  slices,
  totalSpent,
  theme,
  currency,
}: CategoryDonutChartProps) {
  const size = 118;
  const strokeWidth = 14;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const safeTotal = totalSpent > 0 ? totalSpent : 1;

  let cumulativePercent = 0;
  const topSlices = slices.filter((s) => s.amount > 0).slice(0, 5);

  return (
    <View style={styles.row}>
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
            return (
              <View key={s.id} style={styles.legendRow}>
                <View style={styles.legendLeft}>
                  <View style={[styles.dot, { backgroundColor: s.color }]} />
                  <Text
                    numberOfLines={1}
                    style={[styles.legendName, { color: theme.textPrimary }]}
                  >
                    {s.emoji} {s.name}
                  </Text>
                </View>
                <Text style={[styles.legendPct, { color: s.color }]}>{pct}%</Text>
              </View>
            );
          })
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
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
    flex: 1,
    gap: 7,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  legendLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  legendName: {
    fontSize: 12,
    fontWeight: '600',
  },
  legendPct: {
    fontSize: 12,
    fontWeight: '800',
  },
  emptyText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
