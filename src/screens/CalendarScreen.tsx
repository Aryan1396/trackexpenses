import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Category, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatShortCurrency, formatTime, toDateKey } from '../utils/format';

interface CalendarScreenProps {
  theme: ThemePalette;
  currency: string;
  monthlyBudget: number;
  categories: Category[];
  transactions: Transaction[];
  onEditTransaction: (txn: Transaction) => void;
  onDeleteTransaction: (id: number) => void;
}

export function CalendarScreen({
  theme,
  currency,
  monthlyBudget,
  categories,
  transactions,
  onEditTransaction,
  onDeleteTransaction,
}: CalendarScreenProps) {
  const [viewDate, setViewDate] = useState(() => new Date());
  const [selectedDateKey, setSelectedDateKey] = useState(() => toDateKey(new Date()));

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();
  const monthPrefix = `${year}-${String(month + 1).padStart(2, '0')}`;
  const monthLabel = viewDate.toLocaleString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const { monthIncome, monthExpense, dailyTotals, cells } = useMemo(() => {
    const totals = new Map<string, number>();
    let inc = 0;
    let exp = 0;

    transactions.forEach((t) => {
      if (t.date.startsWith(monthPrefix)) {
        if (t.type === 'income') {
          inc += t.amount;
        } else {
          exp += t.amount;
          totals.set(t.date, (totals.get(t.date) ?? 0) + t.amount);
        }
      }
    });

    const firstDay = new Date(year, month, 1).getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const gridCells: Array<number | null> = [];
    for (let i = 0; i < firstDay; i++) gridCells.push(null);
    for (let d = 1; d <= daysInMonth; d++) gridCells.push(d);
    while (gridCells.length % 7 !== 0) gridCells.push(null);

    const weeks: Array<Array<number | null>> = [];
    for (let i = 0; i < gridCells.length; i += 7) {
      weeks.push(gridCells.slice(i, i + 7));
    }

    return {
      monthIncome: inc,
      monthExpense: exp,
      dailyTotals: totals,
      cells: weeks,
    };
  }, [transactions, monthPrefix, year, month]);

  const selectedDayTxns = useMemo(
    () => transactions.filter((t) => t.date === selectedDateKey),
    [transactions, selectedDateKey]
  );

  const selectedDayExpense = useMemo(
    () =>
      selectedDayTxns
        .filter((t) => t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0),
    [selectedDayTxns]
  );

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setViewDate(next);
    setSelectedDateKey(toDateKey(next));
  };

  return (
    <View style={styles.container}>
      {/* Month Switcher */}
      <View style={styles.headerRow}>
        <Text style={[styles.monthTitle, { color: theme.textPrimary }]}>
          {monthLabel}
        </Text>
        <View style={styles.arrows}>
          <Pressable
            onPress={() => shiftMonth(-1)}
            style={[
              styles.arrowBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.arrowText, { color: theme.textPrimary }]}>‹</Text>
          </Pressable>
          <Pressable
            onPress={() => shiftMonth(1)}
            style={[
              styles.arrowBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.arrowText, { color: theme.textPrimary }]}>›</Text>
          </Pressable>
        </View>
      </View>

      {/* Month Summary Strip */}
      <View style={styles.summaryRow}>
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>Income</Text>
          <Text style={[styles.sumVal, { color: theme.income }]}>
            {formatShortCurrency(monthIncome, currency)}
          </Text>
        </View>
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>Expense</Text>
          <Text style={[styles.sumVal, { color: theme.expense }]}>
            {formatShortCurrency(monthExpense, currency)}
          </Text>
        </View>
        <View
          style={[
            styles.summaryCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>Balance</Text>
          <Text style={[styles.sumVal, { color: theme.mainComp }]}>
            {formatShortCurrency(
              (monthIncome > 0 ? monthIncome : monthlyBudget) - monthExpense,
              currency
            )}
          </Text>
        </View>
      </View>

      {/* Calendar Grid */}
      <View
        style={[
          styles.calCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.weekRow}>
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <Text key={d} style={[styles.weekDay, { color: theme.textSecondary }]}>
              {d}
            </Text>
          ))}
        </View>

        <View style={styles.grid}>
          {cells.map((week, wIdx) => (
            <View key={`week-${wIdx}`} style={styles.weekCellsRow}>
              {week.map((day, dIdx) => {
                if (day === null) {
                  return <View key={`empty-${wIdx}-${dIdx}`} style={styles.cell} />;
                }
                const dateKey = `${monthPrefix}-${String(day).padStart(2, '0')}`;
                const daySpent = dailyTotals.get(dateKey) ?? 0;
                const isSel = dateKey === selectedDateKey;

                return (
                  <Pressable
                    key={dateKey}
                    onPress={() => setSelectedDateKey(dateKey)}
                    style={[
                      styles.cell,
                      daySpent > 0 && !isSel && { backgroundColor: theme.bgSubtle },
                      isSel && { backgroundColor: theme.mainComp },
                    ]}
                  >
                    <Text
                      style={[
                        styles.cellDay,
                        { color: isSel ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {day}
                    </Text>
                    <Text
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      style={[
                        styles.cellAmt,
                        {
                          color: isSel ? theme.mainCompText : theme.expense,
                          opacity: isSel ? 0.9 : 1,
                        },
                      ]}
                    >
                      {daySpent > 0 ? formatShortCurrency(daySpent, currency) : ''}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>

      {/* Selected Day Expenses */}
      <View
        style={[
          styles.dayCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.dayHeader}>
          <View>
            <Text style={[styles.dayTitle, { color: theme.textPrimary }]}>
              {selectedDateKey}
            </Text>
            <Text style={[styles.dayCount, { color: theme.textSecondary }]}>
              {selectedDayTxns.length} transaction
              {selectedDayTxns.length === 1 ? '' : 's'}
            </Text>
          </View>
          <View style={styles.dayRight}>
            <Text style={[styles.dayTotalLabel, { color: theme.textSecondary }]}>
              Day Total
            </Text>
            <Text style={[styles.dayTotalVal, { color: theme.expense }]}>
              -{formatCurrency(selectedDayExpense, currency)}
            </Text>
          </View>
        </View>

        {selectedDayTxns.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No transactions on {selectedDateKey}.
          </Text>
        ) : (
          <View>
            {selectedDayTxns.map((t, idx) => {
              const cat = catMap.get(t.categoryId);
              const isExp = t.type === 'expense';
              return (
                <Pressable
                  key={t.id}
                  onPress={() => onEditTransaction(t)}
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
                        {formatTime(t.createdAt) ? ` • ${formatTime(t.createdAt)}` : ''}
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
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  monthTitle: { fontSize: 18, fontFamily: FONTS.extraBold },
  arrows: { flexDirection: 'row', gap: 6 },
  arrowBtn: {
    width: 32,
    height: 32,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowText: { fontSize: 16, fontFamily: FONTS.bold },
  summaryRow: { flexDirection: 'row', gap: 8 },
  summaryCard: {
    flex: 1,
    borderRadius: 20,
    borderWidth: 1,
    paddingVertical: 12,
    alignItems: 'center',
    gap: 2,
    overflow: 'hidden',
  },
  sumLabel: { fontSize: 11, fontFamily: FONTS.semiBold },
  sumVal: { fontSize: 14, fontFamily: FONTS.extraBold },
  calCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 12,
    overflow: 'hidden',
  },
  weekRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  weekDay: {
    flex: 1,
    textAlign: 'center',
    fontSize: 11,
    fontFamily: FONTS.bold,
  },
  grid: {
    gap: 4,
  },
  weekCellsRow: {
    flexDirection: 'row',
    gap: 3,
  },
  cell: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 2,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  cellDay: { fontSize: 12, fontFamily: FONTS.bold },
  cellAmt: { fontSize: 9.5, fontFamily: FONTS.bold, lineHeight: 13, minHeight: 13 },
  dayCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  dayHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dayTitle: { fontSize: 14, fontFamily: FONTS.extraBold },
  dayCount: { fontSize: 11, fontFamily: FONTS.medium },
  dayRight: { alignItems: 'flex-end' },
  dayTotalLabel: { fontSize: 11, fontFamily: FONTS.medium },
  dayTotalVal: { fontSize: 14, fontFamily: FONTS.extraBold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium, textAlign: 'center', paddingVertical: 14 },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  txnLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  emojiBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 16 },
  txnTitle: { fontSize: 13, fontFamily: FONTS.bold },
  txnMeta: { fontSize: 11, fontFamily: FONTS.medium },
  txnAmount: { fontSize: 13, fontFamily: FONTS.extraBold },
});
