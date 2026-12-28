import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency } from '../utils/format';
import { computeFinancialSummary, getSpendingContributionPaise } from '../domain/financialSummary';
import { fromPaise } from '../domain/money';
import { assignDistinctSliceColors, CategoryDonutChart, DonutSlice } from '../components/CategoryDonutChart';

interface AnalyticsScreenProps {
  theme: ThemePalette;
  currency: string;
  categories: Category[];
  transactions: Transaction[];
  onOpenNewCategory: () => void;
  onSelectCategory?: (categoryId: number) => void;
}

export function AnalyticsScreen({
  theme,
  currency,
  categories,
  transactions,
  onOpenNewCategory,
  onSelectCategory,
}: AnalyticsScreenProps) {
  const { categoryStats, totalSpent, slices } = useMemo(() => {
    const spentPaiseMap = new Map<number, number>();
    const countMap = new Map<number, number>();

    transactions.forEach((t) => {
      const contrib = getSpendingContributionPaise(t);
      if (contrib === 0) return;
      spentPaiseMap.set(t.categoryId, (spentPaiseMap.get(t.categoryId) ?? 0) + contrib);
      if (contrib > 0) {
        countMap.set(t.categoryId, (countMap.get(t.categoryId) ?? 0) + 1);
      }
    });

    const stats = categories.map((c) => ({
      ...c,
      spent: Math.max(0, fromPaise(spentPaiseMap.get(c.id) ?? 0)),
      txns: countMap.get(c.id) ?? 0,
    }));

    const sorted = [...stats].sort((a, b) => b.spent - a.spent);
    const summary = computeFinancialSummary(transactions);
    const coloredSlices = assignDistinctSliceColors(
      sorted.map((c) => ({
        id: c.id,
        name: c.name,
        emoji: c.emoji,
        color: c.color,
        amount: c.spent,
      }))
    );
    const colorById = new Map(coloredSlices.map((s) => [s.id, s.color]));
    const coloredStats = sorted.map((c) => ({
      ...c,
      color: colorById.get(c.id) ?? c.color,
    }));

    return { categoryStats: coloredStats, totalSpent: summary.netExpense, slices: coloredSlices };
  }, [categories, transactions]);

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          All Categories ({categories.length})
        </Text>
        <Pressable
          onPress={onOpenNewCategory}
          style={[styles.newBtn, { backgroundColor: theme.mainComp }]}
        >
          <Text style={[styles.newBtnText, { color: theme.mainCompText }]}>
            + New Category
          </Text>
        </Pressable>
      </View>

      {/* Multicolor Donut Chart */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <CategoryDonutChart
          slices={slices}
          totalSpent={totalSpent}
          theme={theme}
          currency={currency}
        />
      </View>

      {/* Category Cards */}
      <View style={styles.list}>
        {categoryStats.map((c) => {
          const pct =
            totalSpent > 0
              ? Math.min(100, Math.round((c.spent / totalSpent) * 100))
              : 0;
          return (
            <Pressable
              key={c.id}
              onPress={() => onSelectCategory?.(c.id)}
              style={[
                styles.catCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <View style={styles.catTop}>
                <View style={styles.catLeft}>
                  <View style={[styles.emojiBox, { backgroundColor: `${c.color}22` }]}>
                    <Text style={styles.emoji}>{c.emoji}</Text>
                  </View>
                  <View>
                    <Text style={[styles.catName, { color: theme.textPrimary }]}>
                      {c.name}
                    </Text>
                    <Text style={[styles.catTxns, { color: theme.textSecondary }]}>
                      {c.txns} transaction{c.txns === 1 ? '' : 's'}
                    </Text>
                  </View>
                </View>

                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={styles.catRight}>
                    <Text style={[styles.catSpent, { color: theme.textPrimary }]}>
                      {formatCurrency(c.spent, currency)}
                    </Text>
                    <Text style={[styles.catBudget, { color: c.color }]}>
                      {pct}% of total spending
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                </View>
              </View>

              <View style={[styles.barTrack, { backgroundColor: theme.bgSubtle }]}>
                <View
                  style={[
                    styles.barFill,
                    { width: `${pct}%`, backgroundColor: c.color },
                  ]}
                />
              </View>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: { fontSize: 17, fontFamily: FONTS.extraBold },
  newBtn: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 14,
  },
  newBtnText: { fontSize: 12, fontFamily: FONTS.extraBold },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    overflow: 'hidden',
  },
  list: { gap: 10 },
  catCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  catTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 18 },
  catName: { fontSize: 13, fontFamily: FONTS.extraBold },
  catTxns: { fontSize: 11, fontFamily: FONTS.medium },
  catRight: { alignItems: 'flex-end' },
  catSpent: { fontSize: 13, fontFamily: FONTS.extraBold },
  catBudget: { fontSize: 11, fontFamily: FONTS.bold },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 10,
    maxHeight: '75%',
  },
  modalTxnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
