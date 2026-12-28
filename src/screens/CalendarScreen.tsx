import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, EntryType, PaymentMode, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatShortCurrency, formatTime, sanitizeAmountInput, toDateKey } from '../utils/format';
import { filterTransactions } from '../utils/transactionFilters';
import { computeFinancialSummary } from '../domain/financialSummary';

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
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<EntryType | 'refund' | 'all'>('all');
  const [filterMode, setFilterMode] = useState<PaymentMode | 'all'>('all');
  const [filterCatId, setFilterCatId] = useState<number | 'all'>('all');
  const [minAmountText, setMinAmountText] = useState('');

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
    const monthTxns = transactions.filter((t) => t.date.startsWith(monthPrefix));
    const summary = computeFinancialSummary(monthTxns);

    monthTxns.forEach((t) => {
      if (t.entryKind === 'refund') {
        totals.set(t.date, (totals.get(t.date) ?? 0) - t.amount);
      } else if (t.type === 'expense') {
        totals.set(t.date, (totals.get(t.date) ?? 0) + t.amount);
      }
    });
    for (const [k, v] of totals.entries()) {
      if (v <= 0) totals.delete(k);
    }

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
      monthIncome: summary.income,
      monthExpense: summary.netExpense,
      dailyTotals: totals,
      cells: weeks,
    };
  }, [transactions, monthPrefix, year, month]);

  const selectedDayTxns = useMemo(() => {
    if (searchOpen) {
      return filterTransactions(transactions, {
        query: searchQuery,
        type: filterType,
        paymentMode: filterMode,
        categoryId: filterCatId,
        minAmount: parseFloat(minAmountText) || 0,
      });
    }
    return transactions.filter((t) => t.date === selectedDateKey);
  }, [
    searchOpen,
    transactions,
    selectedDateKey,
    searchQuery,
    filterType,
    filterMode,
    filterCatId,
    minAmountText,
  ]);

  const selectedDaySummary = useMemo(
    () => computeFinancialSummary(selectedDayTxns),
    [selectedDayTxns]
  );
  const selectedDayExpense = selectedDaySummary.netExpense;

  const shiftMonth = (delta: number) => {
    const next = new Date(year, month + delta, 1);
    setViewDate(next);
    setSelectedDateKey(toDateKey(next));
  };

  return (
    <View style={styles.container}>
      {/* Search Toggle */}
      <View style={styles.headerRow}>
        <Text style={[styles.monthTitle, { color: theme.textPrimary }]}>
          {searchOpen ? 'Search Activity' : monthLabel}
        </Text>
        <View style={styles.arrows}>
          <Pressable
            onPress={() => setSearchOpen((v) => !v)}
            style={[
              styles.arrowBtn,
              {
                backgroundColor: searchOpen ? theme.mainComp : theme.bgCard,
                borderColor: searchOpen ? theme.mainComp : theme.border,
              },
            ]}
          >
            <Ionicons
              name={searchOpen ? 'calendar-outline' : 'search'}
              size={16}
              color={searchOpen ? theme.mainCompText : theme.textPrimary}
            />
          </Pressable>
          {!searchOpen && (
            <>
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
            </>
          )}
        </View>
      </View>

      {searchOpen && (
        <View
          style={[
            styles.dayCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search merchant, note, or amount..."
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.searchInput,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
          <View style={styles.filterRow}>
            {(['all', 'expense', 'income', 'refund'] as const).map((t) => (
              <Pressable
                key={t}
                onPress={() => setFilterType(t)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: filterType === t ? theme.mainComp : theme.bgSubtle,
                    borderColor: filterType === t ? theme.mainComp : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: filterType === t ? theme.mainCompText : theme.textPrimary },
                  ]}
                >
                  {t === 'all' ? 'All' : t === 'expense' ? 'Expenses' : t === 'income' ? 'Income' : 'Refunds'}
                </Text>
              </Pressable>
            ))}
            {(
              [
                { id: 'all', label: 'Any Mode' },
                { id: 'Cash', label: 'Cash' },
                { id: 'UPI', label: 'Bank' },
              ] as const
            ).map((m) => (
              <Pressable
                key={`mode-${m.id}`}
                onPress={() => setFilterMode(m.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: filterMode === m.id ? theme.mainComp : theme.bgSubtle,
                    borderColor: filterMode === m.id ? theme.mainComp : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: filterMode === m.id ? theme.mainCompText : theme.textPrimary },
                  ]}
                >
                  {m.label}
                </Text>
              </Pressable>
            ))}
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Pressable
              onPress={() => setFilterCatId('all')}
              style={[
                styles.filterChip,
                {
                  backgroundColor: filterCatId === 'all' ? theme.mainComp : theme.bgSubtle,
                  borderColor: filterCatId === 'all' ? theme.mainComp : theme.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterChipText,
                  { color: filterCatId === 'all' ? theme.mainCompText : theme.textPrimary },
                ]}
              >
                All Categories
              </Text>
            </Pressable>
            {categories.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setFilterCatId(c.id)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: filterCatId === c.id ? theme.mainComp : theme.bgSubtle,
                    borderColor: filterCatId === c.id ? theme.mainComp : theme.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    { color: filterCatId === c.id ? theme.mainCompText : theme.textPrimary },
                  ]}
                >
                  {c.emoji} {c.name}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
          <TextInput
            value={minAmountText}
            onChangeText={(t) => setMinAmountText(sanitizeAmountInput(t))}
            keyboardType="numeric"
            placeholder={`Min amount (e.g. ${currency}500)`}
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.searchInput,
              {
                backgroundColor: theme.bgSubtle,
                borderColor: theme.border,
                color: theme.textPrimary,
              },
            ]}
          />
        </View>
      )}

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
          <Text style={[styles.sumLabel, { color: theme.textSecondary }]}>
            {monthExpense < 0 ? 'Net Credit' : 'Expense'}
          </Text>
          <Text
            style={[
              styles.sumVal,
              {
                color:
                  monthExpense < 0
                    ? theme.income
                    : monthExpense > 0
                    ? theme.expense
                    : theme.textPrimary,
              },
            ]}
          >
            {monthExpense < 0 ? '+' : ''}
            {formatShortCurrency(Math.abs(monthExpense), currency)}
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
              {selectedDayExpense < 0
                ? 'Net credit'
                : selectedDaySummary.refunds > 0
                ? 'Net spending'
                : 'Day Total'}
            </Text>
            <Text
              style={[
                styles.dayTotalVal,
                {
                  color:
                    selectedDayExpense < 0
                      ? theme.income
                      : selectedDayExpense > 0
                      ? theme.expense
                      : theme.textPrimary,
                },
              ]}
            >
              {selectedDayExpense > 0 ? '-' : selectedDayExpense < 0 ? '+' : ''}
              {formatCurrency(Math.abs(selectedDayExpense), currency)}
            </Text>
            {selectedDaySummary.refunds > 0 && (
              <Text style={[styles.dayCount, { color: theme.textSecondary }]}>
                Gross {formatCurrency(selectedDaySummary.grossExpense, currency)} • Refunds{' '}
                {formatCurrency(selectedDaySummary.refunds, currency)}
              </Text>
            )}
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
                      <Text style={styles.emoji}>
                        {t.entryKind === 'refund' ? '↩️' : cat?.emoji ?? '💸'}
                      </Text>
                    </View>
                    <View>
                      <Text style={[styles.txnTitle, { color: theme.textPrimary }]}>
                        {t.note || cat?.name || 'Transaction'}
                      </Text>
                      <Text style={[styles.txnMeta, { color: theme.textSecondary }]}>
                        {t.entryKind === 'refund' ? 'Refund • ' : ''}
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
  searchInput: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
  filterRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  filterChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  filterChipText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
  },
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
