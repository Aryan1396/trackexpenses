import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, EntryType, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatTime } from '../utils/format';
import { filterTransactions } from '../utils/transactionFilters';
import { computeFinancialSummary } from '../domain/financialSummary';
import { CalendarScreen } from './CalendarScreen';
import { AnalyticsScreen } from './AnalyticsScreen';

type ActivitySubTab = 'list' | 'calendar' | 'insights';

interface ActivityScreenProps {
  theme: ThemePalette;
  currency: string;
  monthlyBudget: number;
  categories: Category[];
  transactions: Transaction[];
  pendingCount?: number;
  initialSubTab?: ActivitySubTab;
  hideSubTabs?: boolean;
  onEditTransaction: (txn: Transaction) => void;
  onDeleteTransaction: (id: number) => void;
  onOpenNewCategory: () => void;
  onOpenPending?: () => void;
  onSelectCategory?: (categoryId: number) => void;
}

export function ActivityScreen({
  theme,
  currency,
  monthlyBudget,
  categories,
  transactions,
  pendingCount = 0,
  initialSubTab = 'insights',
  hideSubTabs = false,
  onEditTransaction,
  onDeleteTransaction,
  onOpenNewCategory,
  onOpenPending,
  onSelectCategory,
}: ActivityScreenProps) {
  const [subTab, setSubTab] = useState<ActivitySubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);
  const [query, setQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | EntryType | 'refund'>('all');

  const catMap = useMemo(
    () => new Map(categories.map((c) => [c.id, c])),
    [categories]
  );

  const filtered = useMemo(
    () =>
      filterTransactions(transactions, {
        query,
        type: typeFilter,
      }),
    [transactions, query, typeFilter]
  );

  const summary = useMemo(() => computeFinancialSummary(filtered), [filtered]);

  const handleExportCsv = async () => {
    const header = 'Date,Type,Kind,Amount,PaymentMode,Category,Note';
    const rows = filtered.map((t) => {
      const cat = catMap.get(t.categoryId)?.name ?? 'Other';
      const safeNote = `"${(t.note || '').replace(/"/g, '""')}"`;
      return `${t.date},${t.type},${t.entryKind ?? 'standard'},${t.amount},${t.paymentMode},${cat},${safeNote}`;
    });
    await Share.share({
      title: 'Tracker Activity Export',
      message: [header, ...rows].join('\n'),
    });
  };

  return (
    <View style={styles.container}>
      {/* Sub-navigation (hidden when opened directly from Sidebar or Activity=Insights) */}
      {!hideSubTabs && (
        <View style={styles.topRow}>
          <View style={[styles.segmentBar, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
            {(
              [
                { id: 'list', label: 'Transactions' },
                { id: 'calendar', label: 'Calendar' },
                { id: 'insights', label: 'Insights' },
              ] as Array<{ id: ActivitySubTab; label: string }>
            ).map((item) => {
              const active = subTab === item.id;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => setSubTab(item.id)}
                  style={[
                    styles.segmentBtn,
                    active && { backgroundColor: theme.mainComp },
                  ]}
                >
                  <Text
                    style={[
                      styles.segmentText,
                      { color: active ? theme.mainCompText : theme.textSecondary },
                    ]}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      )}

      <View style={styles.utilityRow}>
        {pendingCount > 0 && onOpenPending ? (
          <Pressable
            onPress={onOpenPending}
            style={[styles.utilityChip, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Ionicons name="time-outline" size={14} color="#D97706" />
            <Text style={[styles.utilityChipText, { color: theme.textPrimary }]}>
              Review ({pendingCount})
            </Text>
          </Pressable>
        ) : (
          <View />
        )}

        {subTab === 'list' && (
          <Pressable
            onPress={handleExportCsv}
            style={[styles.utilityChip, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Ionicons name="share-outline" size={14} color={theme.mainComp} />
            <Text style={[styles.utilityChipText, { color: theme.textPrimary }]}>
              Export CSV
            </Text>
          </Pressable>
        )}
      </View>

      {subTab === 'calendar' ? (
        <CalendarScreen
          theme={theme}
          currency={currency}
          monthlyBudget={monthlyBudget}
          categories={categories}
          transactions={transactions}
          onEditTransaction={onEditTransaction}
          onDeleteTransaction={onDeleteTransaction}
        />
      ) : subTab === 'insights' ? (
        <AnalyticsScreen
          theme={theme}
          currency={currency}
          categories={categories}
          transactions={transactions}
          onOpenNewCategory={onOpenNewCategory}
          onSelectCategory={onSelectCategory}
        />
      ) : (
        <View style={styles.listSection}>
          {/* Search & Type Filter */}
          <View
            style={[
              styles.searchBox,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Ionicons name="search-outline" size={16} color={theme.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search merchant, note, or amount..."
              placeholderTextColor={theme.textSecondary}
              style={[styles.searchInput, { color: theme.textPrimary }]}
            />
            {query.length > 0 && (
              <Pressable onPress={() => setQuery('')} hitSlop={8}>
                <Ionicons name="close-circle" size={16} color={theme.textSecondary} />
              </Pressable>
            )}
          </View>

          <View style={styles.filterRow}>
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'expense', label: 'Expenses' },
                { id: 'income', label: 'Income' },
                { id: 'refund', label: 'Refunds' },
              ] as Array<{ id: 'all' | EntryType | 'refund'; label: string }>
            ).map((f) => {
              const active = typeFilter === f.id;
              return (
                <Pressable
                  key={f.id}
                  onPress={() => setTypeFilter(f.id)}
                  style={[
                    styles.filterChip,
                    {
                      backgroundColor: active ? theme.mainComp : theme.bgCard,
                      borderColor: active ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      { color: active ? theme.mainCompText : theme.textSecondary },
                    ]}
                  >
                    {f.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Summary Bar */}
          <View
            style={[
              styles.summaryCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                NET SPENT
              </Text>
              <Text
                style={[
                  styles.summaryValue,
                  {
                    color:
                      summary.netExpense < 0
                        ? theme.income
                        : summary.netExpense > 0
                        ? theme.expense
                        : theme.textPrimary,
                  },
                ]}
              >
                {summary.netExpense < 0
                  ? `+${formatCurrency(Math.abs(summary.netExpense), currency)}`
                  : formatCurrency(summary.netExpense, currency)}
              </Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                INCOME
              </Text>
              <Text style={[styles.summaryValue, { color: theme.income }]}>
                {formatCurrency(summary.income, currency)}
              </Text>
            </View>
            <View style={styles.summaryCell}>
              <Text style={[styles.summaryLabel, { color: theme.textSecondary }]}>
                COUNT
              </Text>
              <Text style={[styles.summaryValue, { color: theme.textPrimary }]}>
                {filtered.length}
              </Text>
            </View>
          </View>

          {/* Transaction List */}
          <View
            style={[
              styles.listCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            {filtered.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Ionicons name="receipt-outline" size={28} color={theme.textSecondary} />
                <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
                  No matching transactions
                </Text>
                <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
                  Try clearing your search or filter.
                </Text>
              </View>
            ) : (
              filtered.map((txn, idx) => {
                const cat = catMap.get(txn.categoryId);
                const isRefund = txn.entryKind === 'refund';
                const isTransfer = txn.entryKind?.startsWith('transfer') ?? false;
                const isPositive = txn.type === 'income' || isRefund;
                return (
                  <Pressable
                    key={txn.id}
                    onPress={() => onEditTransaction(txn)}
                    onLongPress={() => onDeleteTransaction(txn.id)}
                    style={[
                      styles.txnRow,
                      idx < filtered.length - 1 && {
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                      },
                    ]}
                  >
                    <View
                      style={[
                        styles.catBadge,
                        { backgroundColor: `${cat?.color ?? theme.mainComp}20` },
                      ]}
                    >
                      <Text style={styles.catEmoji}>
                        {isRefund ? '↩️' : isTransfer ? '⇄' : cat?.emoji ?? '💸'}
                      </Text>
                    </View>
                    <View style={styles.txnBody}>
                      <Text
                        style={[styles.txnTitle, { color: theme.textPrimary }]}
                        numberOfLines={1}
                      >
                        {txn.note || cat?.name || 'Transaction'}
                      </Text>
                      <Text style={[styles.txnSub, { color: theme.textSecondary }]}>
                        {txn.date} • {formatTime(txn.createdAt)} • {txn.paymentMode === 'UPI' ? 'Bank' : txn.paymentMode}
                        {isRefund ? ' • Refund' : ''}
                      </Text>
                    </View>
                    <Text
                      style={[
                        styles.txnAmt,
                        {
                          color: isTransfer
                            ? theme.textSecondary
                            : isPositive
                            ? theme.income
                            : theme.expense,
                        },
                      ]}
                    >
                      {isTransfer ? '' : isPositive ? '+' : '-'}
                      {formatCurrency(txn.amount, currency)}
                    </Text>
                  </Pressable>
                );
              })
            )}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  segmentBar: {
    flex: 1,
    flexDirection: 'row',
    borderRadius: 16,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    alignItems: 'center',
  },
  segmentText: { fontSize: 12, fontFamily: FONTS.bold },
  utilityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  utilityChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  utilityChipText: { fontSize: 12, fontFamily: FONTS.bold },
  listSection: { gap: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 13, fontFamily: FONTS.medium, padding: 0 },
  filterRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterChipText: { fontSize: 12, fontFamily: FONTS.bold },
  summaryCard: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  summaryCell: { gap: 2 },
  summaryLabel: { fontSize: 10, fontFamily: FONTS.extraBold, letterSpacing: 0.6 },
  summaryValue: { fontSize: 15, fontFamily: FONTS.extraBold },
  listCard: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: 'hidden',
  },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  catBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catEmoji: { fontSize: 18 },
  txnBody: { flex: 1, gap: 2 },
  txnTitle: { fontSize: 14, fontFamily: FONTS.bold },
  txnSub: { fontSize: 11, fontFamily: FONTS.medium },
  txnAmt: { fontSize: 14, fontFamily: FONTS.extraBold },
  emptyWrap: {
    padding: 28,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 14, fontFamily: FONTS.bold },
  emptySub: { fontSize: 12, fontFamily: FONTS.medium },
});
