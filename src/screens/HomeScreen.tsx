import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, PeriodType, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { formatCurrency, toDateKey } from '../utils/format';
import { BarDatum, TrendBarChart } from '../components/TrendBarChart';

interface HomeScreenProps {
  theme: ThemePalette;
  currency: string;
  monthlyBudget: number;
  categories: Category[];
  transactions: Transaction[];
  onOpenAnalytics: () => void;
  onDeleteTransaction: (id: number) => void;
}

export function HomeScreen({
  theme,
  currency,
  monthlyBudget,
  categories,
  transactions,
  onOpenAnalytics,
  onDeleteTransaction,
}: HomeScreenProps) {
  const [period, setPeriod] = useState<PeriodType>('monthly');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return toDateKey(d);
  });
  const [customEnd, setCustomEnd] = useState(() => toDateKey(new Date()));

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const todayKey = toDateKey(new Date());

  const { filteredTxns, periodLabel, periodBudget, barData } = useMemo(() => {
    const now = new Date();
    const todayStr = toDateKey(now);

    if (period === 'daily') {
      const dayTxns = transactions.filter((t) => t.date === todayStr);
      const bars: BarDatum[] = [
        { label: 'Morn', value: 0 },
        { label: 'Noon', value: 0 },
        { label: 'Eve', value: 0 },
        { label: 'Night', value: 0 },
      ];
      dayTxns
        .filter((t) => t.type === 'expense')
        .forEach((t) => {
          const hr = new Date(t.createdAt).getHours();
          if (Number.isNaN(hr) || hr < 12) bars[0].value += t.amount;
          else if (hr < 17) bars[1].value += t.amount;
          else if (hr < 21) bars[2].value += t.amount;
          else bars[3].value += t.amount;
        });
      return {
        filteredTxns: dayTxns,
        periodLabel: "Today's Spending",
        periodBudget: Math.round(monthlyBudget / 30),
        barData: bars,
      };
    }

    if (period === 'weekly') {
      const weekStart = new Date(now);
      weekStart.setDate(now.getDate() - 6);
      const startKey = toDateKey(weekStart);
      const weekTxns = transactions.filter((t) => t.date >= startKey && t.date <= todayStr);
      const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const bars: BarDatum[] = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now);
        d.setDate(now.getDate() - i);
        const key = toDateKey(d);
        const sum = weekTxns
          .filter((t) => t.type === 'expense' && t.date === key)
          .reduce((s, t) => s + t.amount, 0);
        bars.push({ label: dayNames[d.getDay()], value: sum });
      }
      return {
        filteredTxns: weekTxns,
        periodLabel: "This Week's Spending",
        periodBudget: Math.round(monthlyBudget / 4),
        barData: bars,
      };
    }

    if (period === 'custom') {
      const rangeStart = customStart <= customEnd ? customStart : customEnd;
      const rangeEnd = customStart <= customEnd ? customEnd : customStart;
      const customTxns = transactions.filter(
        (t) => t.date >= rangeStart && t.date <= rangeEnd
      );
      const grouped = new Map<string, number>();
      customTxns
        .filter((t) => t.type === 'expense')
        .forEach((t) => {
          const short = t.date.slice(5);
          grouped.set(short, (grouped.get(short) ?? 0) + t.amount);
        });
      const bars: BarDatum[] = Array.from(grouped.entries())
        .slice(0, 6)
        .reverse()
        .map(([label, value]) => ({ label, value }));
      if (bars.length === 0) {
        bars.push({ label: 'Range', value: 0 });
      }
      return {
        filteredTxns: customTxns,
        periodLabel: `Custom (${customStart.slice(5)} → ${customEnd.slice(5)})`,
        periodBudget: monthlyBudget,
        barData: bars,
      };
    }

    // Monthly
    const monthPrefix = todayStr.slice(0, 7);
    const monthTxns = transactions.filter((t) => t.date.startsWith(monthPrefix));
    const weekSums = [0, 0, 0, 0];
    monthTxns
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        const dayNum = parseInt(t.date.slice(8, 10), 10) || 1;
        const wIdx = Math.min(3, Math.floor((dayNum - 1) / 7));
        weekSums[wIdx] += t.amount;
      });
    return {
      filteredTxns: monthTxns,
      periodLabel: now.toLocaleString('en-US', { month: 'long' }) + ' Spending',
      periodBudget: monthlyBudget,
      barData: [
        { label: 'W1', value: weekSums[0] },
        { label: 'W2', value: weekSums[1] },
        { label: 'W3', value: weekSums[2] },
        { label: 'W4', value: weekSums[3] },
      ],
    };
  }, [period, transactions, monthlyBudget, customStart, customEnd]);

  const totalExpense = useMemo(
    () =>
      filteredTxns
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0),
    [filteredTxns]
  );

  const totalIncome = useMemo(
    () =>
      filteredTxns
        .filter((t) => t.type === 'income')
        .reduce((s, t) => s + t.amount, 0),
    [filteredTxns]
  );

  const budgetPct = Math.min(
    100,
    Math.round((totalExpense / Math.max(periodBudget, 1)) * 100)
  );
  const savedAmount = Math.max(0, totalIncome - totalExpense);

  const topCategories = useMemo(() => {
    const totals = new Map<number, number>();
    filteredTxns
      .filter((t) => t.type === 'expense')
      .forEach((t) => {
        totals.set(t.categoryId, (totals.get(t.categoryId) ?? 0) + t.amount);
      });
    return categories
      .map((c) => ({ ...c, spent: totals.get(c.id) ?? 0 }))
      .sort((a, b) => b.spent - a.spent)
      .slice(0, 3);
  }, [categories, filteredTxns]);

  const todayTxns = useMemo(
    () => transactions.filter((t) => t.date === todayKey),
    [transactions, todayKey]
  );

  const todayTotal = useMemo(
    () =>
      todayTxns
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0),
    [todayTxns]
  );

  return (
    <View style={styles.container}>
      {/* Period Switcher */}
      <View
        style={[
          styles.periodCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {(['daily', 'weekly', 'monthly', 'custom'] as PeriodType[]).map((p) => {
          const active = period === p;
          return (
            <Pressable
              key={p}
              onPress={() => setPeriod(p)}
              style={[
                styles.periodBtn,
                active && { backgroundColor: theme.mainComp },
              ]}
            >
              <Text
                style={[
                  styles.periodText,
                  { color: active ? theme.mainCompText : theme.textSecondary },
                ]}
              >
                {p.charAt(0).toUpperCase() + p.slice(1)}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Custom Date Range */}
      {period === 'custom' && (
        <View
          style={[
            styles.customBar,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.customLabel, { color: theme.mainComp }]}>Range:</Text>
          <TextInput
            value={customStart}
            onChangeText={setCustomStart}
            placeholder="YYYY-MM-DD"
            style={[
              styles.dateInput,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
          <Text style={{ color: theme.textSecondary }}>→</Text>
          <TextInput
            value={customEnd}
            onChangeText={setCustomEnd}
            placeholder="YYYY-MM-DD"
            style={[
              styles.dateInput,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>
      )}

      {/* Main Component: Hero Card */}
      <View style={[styles.heroCard, { backgroundColor: theme.mainComp }]}>
        <View style={styles.heroTop}>
          <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
            {periodLabel}
          </Text>
          <View style={[styles.heroBadge, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.heroBadgeText, { color: theme.mainCompText }]}>
              {budgetPct}% of budget
            </Text>
          </View>
        </View>

        <View style={styles.heroAmountRow}>
          <Text style={[styles.heroAmount, { color: theme.mainCompText }]}>
            {formatCurrency(totalExpense, currency)}
          </Text>
          <Text style={[styles.heroLimit, { color: theme.heroSub }]}>
            Limit {formatCurrency(periodBudget, currency)}
          </Text>
        </View>

        <View style={[styles.progressTrack, { backgroundColor: theme.heroChip }]}>
          <View
            style={[
              styles.progressFill,
              { width: `${budgetPct}%`, backgroundColor: theme.mainCompText },
            ]}
          />
        </View>

        <View style={[styles.heroFooter, { borderTopColor: theme.heroDivider }]}>
          <View style={[styles.heroStat, { backgroundColor: theme.heroChip }]}>
            <View style={[styles.statIcon, { backgroundColor: theme.heroChip }]}>
              <Ionicons name="arrow-down" size={13} color={theme.mainCompText} />
            </View>
            <View>
              <Text style={[styles.statLabel, { color: theme.heroSub }]}>Income</Text>
              <Text style={[styles.statVal, { color: theme.mainCompText }]}>
                {formatCurrency(totalIncome, currency)}
              </Text>
            </View>
          </View>

          <View style={[styles.heroStat, { backgroundColor: theme.heroChip }]}>
            <View style={[styles.statIcon, { backgroundColor: theme.heroChip }]}>
              <Ionicons name="arrow-up" size={13} color={theme.mainCompText} />
            </View>
            <View>
              <Text style={[styles.statLabel, { color: theme.heroSub }]}>Saved</Text>
              <Text style={[styles.statVal, { color: theme.mainCompText }]}>
                {formatCurrency(savedAmount, currency)}
              </Text>
            </View>
          </View>
        </View>
      </View>

      {/* Multicolor Spending Trend */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleWrap}>
            <View style={[styles.smallIconBox, { backgroundColor: theme.bgSubtle }]}>
              <Ionicons name="trending-up" size={14} color={theme.mainComp} />
            </View>
            <View>
              <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
                Spending Trend
              </Text>
              <Text style={[styles.cardSub, { color: theme.textSecondary }]}>
                Expense per period
              </Text>
            </View>
          </View>
          <View style={[styles.avgPill, { backgroundColor: theme.bgSubtle }]}>
            <Text style={[styles.avgText, { color: theme.mainComp }]}>
              {filteredTxns.filter((t) => t.type === 'expense').length} txns
            </Text>
          </View>
        </View>
        <TrendBarChart data={barData} theme={theme} currency={currency} />
      </View>

      {/* Top Categories */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Top Categories
          </Text>
          <Pressable onPress={onOpenAnalytics}>
            <Text style={[styles.seeAll, { color: theme.mainComp }]}>
              All {categories.length} →
            </Text>
          </Pressable>
        </View>

        <View style={styles.catList}>
          {topCategories.map((c) => {
            const pct = Math.min(
              100,
              Math.round((c.spent / Math.max(c.monthlyBudget, 1)) * 100)
            );
            return (
              <View key={c.id} style={styles.catRow}>
                <View style={[styles.emojiBox, { backgroundColor: theme.bgSubtle }]}>
                  <Text style={styles.emoji}>{c.emoji}</Text>
                </View>
                <View style={styles.catInfo}>
                  <View style={styles.catTopLine}>
                    <Text style={[styles.catName, { color: theme.textPrimary }]}>
                      {c.name}
                    </Text>
                    <Text style={[styles.catAmt, { color: theme.textPrimary }]}>
                      {formatCurrency(c.spent, currency)}{' '}
                      <Text style={{ color: theme.textSecondary, fontWeight: '400' }}>
                        / {formatCurrency(c.monthlyBudget, currency)}
                      </Text>
                    </Text>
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
              </View>
            );
          })}
        </View>
      </View>

      {/* Today's Transactions */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>Today</Text>
          <View style={[styles.todayPill, { backgroundColor: theme.bgSubtle }]}>
            <Text style={[styles.todayTotal, { color: theme.expense }]}>
              -{formatCurrency(todayTotal, currency)}
            </Text>
          </View>
        </View>

        {todayTxns.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No transactions logged today. Tap + to add one!
          </Text>
        ) : (
          <View style={styles.txnList}>
            {todayTxns.map((t, idx) => {
              const cat = catMap.get(t.categoryId);
              const isExp = t.type === 'expense';
              return (
                <Pressable
                  key={t.id}
                  onLongPress={() => onDeleteTransaction(t.id)}
                  style={[
                    styles.txnRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  ]}
                >
                  <View style={styles.txnLeft}>
                    <View style={[styles.emojiBox, { backgroundColor: theme.bgSubtle }]}>
                      <Text style={styles.emoji}>{cat?.emoji ?? '💸'}</Text>
                    </View>
                    <View>
                      <Text style={[styles.txnTitle, { color: theme.textPrimary }]}>
                        {t.note || cat?.name || 'Transaction'}
                      </Text>
                      <Text style={[styles.txnMeta, { color: theme.textSecondary }]}>
                        {cat?.name ?? 'Other'} • {t.paymentMode}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={[
                      styles.txnAmount,
                      { color: isExp ? theme.expense : theme.income },
                    ]}
                  >
                    {isExp ? '-' : '+'}
                    {formatCurrency(t.amount, currency)}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  periodCard: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 16,
    borderWidth: 1,
    gap: 4,
  },
  periodBtn: {
    flex: 1,
    paddingVertical: 7,
    borderRadius: 12,
    alignItems: 'center',
  },
  periodText: { fontSize: 12, fontWeight: '700' },
  customBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 16,
    borderWidth: 1,
  },
  customLabel: { fontSize: 12, fontWeight: '800' },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
    fontSize: 11,
    fontWeight: '600',
  },
  heroCard: {
    borderRadius: 24,
    padding: 16,
    gap: 10,
  },
  heroTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: { fontSize: 12, fontWeight: '600' },
  heroBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 99,
  },
  heroBadgeText: { fontSize: 11, fontWeight: '700' },
  heroAmountRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  heroAmount: { fontSize: 30, fontWeight: '800', letterSpacing: -0.5 },
  heroLimit: { fontSize: 12, fontWeight: '600' },
  progressTrack: {
    height: 7,
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  heroFooter: {
    flexDirection: 'row',
    gap: 10,
    paddingTop: 12,
    borderTopWidth: 1,
  },
  heroStat: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
  },
  statIcon: {
    width: 24,
    height: 24,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statLabel: { fontSize: 10, fontWeight: '600' },
  statVal: { fontSize: 13, fontWeight: '800' },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  smallIconBox: {
    width: 28,
    height: 28,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 14, fontWeight: '800' },
  cardSub: { fontSize: 11, fontWeight: '500' },
  avgPill: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  avgText: { fontSize: 11, fontWeight: '700' },
  seeAll: { fontSize: 12, fontWeight: '800' },
  catList: { gap: 12 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 16 },
  catInfo: { flex: 1, gap: 5 },
  catTopLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  catName: { fontSize: 12, fontWeight: '700' },
  catAmt: { fontSize: 12, fontWeight: '700' },
  barTrack: { height: 6, borderRadius: 3, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  todayPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  todayTotal: { fontSize: 12, fontWeight: '800' },
  emptyText: { fontSize: 12, textAlign: 'center', paddingVertical: 12 },
  txnList: {},
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  txnLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  txnTitle: { fontSize: 13, fontWeight: '700' },
  txnMeta: { fontSize: 11, fontWeight: '500' },
  txnAmount: { fontSize: 13, fontWeight: '800' },
});
