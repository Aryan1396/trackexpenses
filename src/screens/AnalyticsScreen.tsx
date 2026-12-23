import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Category, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency } from '../utils/format';
import { computeFinancialSummary } from '../domain/financialSummary';
import { CategoryDonutChart, DonutSlice } from '../components/CategoryDonutChart';

interface AnalyticsScreenProps {
  theme: ThemePalette;
  currency: string;
  categories: Category[];
  transactions: Transaction[];
  onOpenNewCategory: () => void;
}

export function AnalyticsScreen({
  theme,
  currency,
  categories,
  transactions,
  onOpenNewCategory,
}: AnalyticsScreenProps) {
  const { categoryStats, totalSpent, slices } = useMemo(() => {
    const spentMap = new Map<number, number>();
    const countMap = new Map<number, number>();
    let total = 0;

    transactions
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        total += t.amount;
        spentMap.set(t.categoryId, (spentMap.get(t.categoryId) ?? 0) + t.amount);
        countMap.set(t.categoryId, (countMap.get(t.categoryId) ?? 0) + 1);
      });
    transactions
      .filter((t) => t.entryKind === 'refund')
      .forEach((t) => {
        total = Math.max(0, total - t.amount);
        spentMap.set(t.categoryId, Math.max(0, (spentMap.get(t.categoryId) ?? 0) - t.amount));
      });

    const stats = categories.map((c) => ({
      ...c,
      spent: spentMap.get(c.id) ?? 0,
      txns: countMap.get(c.id) ?? 0,
    }));

    const sorted = [...stats].sort((a, b) => b.spent - a.spent);
    const summary = computeFinancialSummary(transactions);
    const donutSlices: DonutSlice[] = sorted.map((c) => ({
      id: c.id,
      name: c.name,
      emoji: c.emoji,
      color: c.color,
      amount: c.spent,
    }));

    return { categoryStats: sorted, totalSpent: summary.netExpense, slices: donutSlices };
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
            <View
              key={c.id}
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

                <View style={styles.catRight}>
                  <Text style={[styles.catSpent, { color: theme.textPrimary }]}>
                    {formatCurrency(c.spent, currency)}
                  </Text>
                  <Text style={[styles.catBudget, { color: c.color }]}>
                    {pct}% of total spending
                  </Text>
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
            </View>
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
});
