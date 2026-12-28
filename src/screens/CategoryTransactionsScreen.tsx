import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { getSpendingContributionPaise } from '../domain/financialSummary';
import { fromPaise } from '../domain/money';
import { formatCurrency, formatTime } from '../utils/format';

interface CategoryTransactionsScreenProps {
  theme: ThemePalette;
  currency: string;
  category: Category | null;
  categories?: Category[];
  customBucket?: {
    title: string;
    emoji: string;
    color: string;
    transactions: Transaction[];
  } | null;
  transactions: Transaction[];
  onEditTransaction: (txn: Transaction) => void;
  onBack: () => void;
}

export function CategoryTransactionsScreen({
  theme,
  currency,
  category,
  categories = [],
  customBucket = null,
  transactions,
  onEditTransaction,
  onBack,
}: CategoryTransactionsScreenProps) {
  const catMap = useMemo(() => new Map(categories.map((c) => [c.id, c])), [categories]);

  const { catTxns, totalSpent } = useMemo(() => {
    if (customBucket) {
      const totalPaise = customBucket.transactions.reduce(
        (sum, t) => sum + Math.abs(getSpendingContributionPaise(t) || t.amountPaise || 0),
        0
      );
      return { catTxns: customBucket.transactions, totalSpent: fromPaise(totalPaise) };
    }
    if (!category) return { catTxns: [] as Transaction[], totalSpent: 0 };
    const filtered = transactions.filter(
      (t) => t.categoryId === category.id && getSpendingContributionPaise(t) !== 0
    );
    const totalPaise = filtered.reduce((sum, t) => sum + getSpendingContributionPaise(t), 0);
    return { catTxns: filtered, totalSpent: fromPaise(totalPaise) };
  }, [category, customBucket, transactions]);

  const displayTitle = customBucket?.title ?? category?.name ?? '';
  const displayEmoji = customBucket?.emoji ?? category?.emoji ?? '💸';
  const displayColor = customBucket?.color ?? category?.color ?? theme.mainComp;

  if (!category && !customBucket) {
    return (
      <View style={styles.container}>
        <Text style={[styles.emptyTitle, { color: theme.textSecondary }]}>
          Category not found.
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Pressable
          onPress={onBack}
          style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>Back</Text>
        </Pressable>
        <Text style={[styles.title, { color: theme.textPrimary }]} numberOfLines={1}>
          {displayEmoji} {displayTitle}
        </Text>
      </View>

      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <View style={[styles.emojiBadge, { backgroundColor: `${displayColor}28` }]}>
          <Text style={{ fontSize: 22 }}>{displayEmoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.heroLbl, { color: theme.heroSub }]}>
            {catTxns.length} TRANSACTION{catTxns.length === 1 ? '' : 'S'}
          </Text>
          <Text style={[styles.heroAmt, { color: theme.heroText }]}>
            {formatCurrency(totalSpent, currency)}
          </Text>
        </View>
      </View>

      <View
        style={[
          styles.listCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {catTxns.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="receipt-outline" size={28} color={theme.textSecondary} />
            <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
              No transactions in {displayTitle} yet
            </Text>
          </View>
        ) : (
          catTxns.map((tx, idx) => {
            const parts = String(tx.date || '').split('-');
            const ddmm = parts.length === 3 ? `${parts[2]}/${parts[1]}` : tx.date;
            const tm = formatTime(tx.createdAt);
            const isRefund = tx.entryKind === 'refund';
            const txCat = catMap.get(tx.categoryId);
            return (
              <Pressable
                key={tx.id}
                onPress={() => onEditTransaction(tx)}
                style={[
                  styles.txnRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                ]}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[styles.txnTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                    {tx.note || txCat?.name || displayTitle}
                  </Text>
                  <Text style={[styles.txnSub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {tx.paymentMode === 'UPI' ? 'Bank' : tx.paymentMode} • {ddmm}
                    {tm ? ` • ${tm}` : ''}
                    {isRefund ? ' • Refund' : ''}
                  </Text>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <Text
                    style={[
                      styles.txnAmt,
                      { color: isRefund ? theme.income : theme.expense },
                    ]}
                  >
                    {isRefund ? '+' : '-'}
                    {formatCurrency(tx.amount, currency)}
                  </Text>
                  <Ionicons name="chevron-forward" size={14} color={theme.textSecondary} />
                </View>
              </Pressable>
            );
          })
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
    gap: 10,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  backText: { fontSize: 13, fontFamily: FONTS.bold },
  title: { flex: 1, fontSize: 19, fontFamily: FONTS.extraBold },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  emojiBadge: {
    width: 48,
    height: 48,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroLbl: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 1,
  },
  heroAmt: {
    fontSize: 26,
    fontFamily: FONTS.extraBold,
    letterSpacing: -0.6,
  },
  listCard: {
    borderRadius: 24,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 4,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 28,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 13.5,
    fontFamily: FONTS.bold,
  },
  txnRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 12,
  },
  txnTitle: { fontSize: 13.5, fontFamily: FONTS.bold },
  txnSub: { fontSize: 11, fontFamily: FONTS.medium, marginTop: 2 },
  txnAmt: { fontSize: 13.5, fontFamily: FONTS.extraBold },
});
