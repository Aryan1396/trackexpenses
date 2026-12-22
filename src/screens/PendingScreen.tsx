import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Category, PendingTransaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatTime } from '../utils/format';

interface PendingScreenProps {
  theme: ThemePalette;
  currency: string;
  categories: Category[];
  pendingTransactions: PendingTransaction[];
  onApprovePending: (pendingId: number, categoryId: number, remark?: string) => void;
  onDismissPending: (pendingId: number) => void;
}

export function PendingScreen({
  theme,
  currency,
  categories,
  pendingTransactions,
  onApprovePending,
  onDismissPending,
}: PendingScreenProps) {
  const [remarks, setRemarks] = useState<Record<number, string>>({});

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.title, { color: theme.textPrimary }]}>
            Pending Approvals ({pendingTransactions.length})
          </Text>
          <Text style={[styles.subtitle, { color: theme.textSecondary }]}>
            Add a remark (e.g. which food) &amp; pick a category to save
          </Text>
        </View>
      </View>

      {pendingTransactions.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={[styles.emptyIcon, { backgroundColor: theme.bgSubtle }]}>
            <Ionicons name="checkmark-done" size={28} color={theme.income} />
          </View>
          <Text style={[styles.emptyTitle, { color: theme.textPrimary }]}>
            All caught up!
          </Text>
          <Text style={[styles.emptySub, { color: theme.textSecondary }]}>
            Any auto-detected payment whose category isn&apos;t recognized will appear here for your approval.
          </Text>
        </View>
      ) : (
        <View style={styles.list}>
          {pendingTransactions.map((p) => {
            const currentRemark =
              remarks[p.id] !== undefined
                ? remarks[p.id]
                : p.note && p.note !== 'Unknown Merchant' && p.note !== 'Auto-logged'
                ? p.note
                : '';

            return (
              <View
                key={p.id}
                style={[
                  styles.card,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <View style={styles.topRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.amount, { color: theme.expense }]}>
                      {formatCurrency(p.amount, currency)}
                    </Text>
                    <Text
                      style={[styles.meta, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {p.note || 'Unknown Merchant'} • {p.paymentMode} • {p.date}
                      {formatTime(p.createdAt) ? ` • ${formatTime(p.createdAt)}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => onDismissPending(p.id)}
                    hitSlop={8}
                    style={[styles.dismissBtn, { backgroundColor: theme.bgSubtle }]}
                  >
                    <Ionicons name="close" size={16} color={theme.textSecondary} />
                  </Pressable>
                </View>

                <TextInput
                  value={currentRemark}
                  onChangeText={(txt) =>
                    setRemarks((prev) => ({ ...prev, [p.id]: txt }))
                  }
                  placeholder="Add remark (e.g. Masala Dosa, Chai, Cab)"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.remarkInput,
                    {
                      backgroundColor: theme.bgSubtle,
                      borderColor: theme.border,
                      color: theme.textPrimary,
                    },
                  ]}
                />

                <Text style={[styles.pickLabel, { color: theme.textSecondary }]}>
                  TAP CATEGORY TO APPROVE &amp; SAVE
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.catRow}
                >
                  {categories.map((c) => (
                    <Pressable
                      key={c.id}
                      onPress={() =>
                        onApprovePending(
                          p.id,
                          c.id,
                          currentRemark.trim() || p.note || 'Auto-logged'
                        )
                      }
                      style={[
                        styles.catChip,
                        { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                      ]}
                    >
                      <Text style={{ fontSize: 14 }}>{c.emoji}</Text>
                      <Text style={[styles.catChipText, { color: theme.textPrimary }]}>
                        {c.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  headerRow: { gap: 4 },
  title: { fontSize: 18, fontFamily: FONTS.extraBold },
  subtitle: { fontSize: 12, fontFamily: FONTS.medium },
  emptyCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 28,
    alignItems: 'center',
    gap: 10,
  },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyTitle: { fontSize: 16, fontFamily: FONTS.extraBold },
  emptySub: {
    fontSize: 12.5,
    fontFamily: FONTS.medium,
    textAlign: 'center',
    lineHeight: 18,
  },
  list: { gap: 12 },
  card: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  amount: { fontSize: 20, fontFamily: FONTS.extraBold },
  meta: { fontSize: 12, fontFamily: FONTS.semiBold, marginTop: 2 },
  dismissBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  remarkInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
    fontFamily: FONTS.semiBold,
  },
  pickLabel: {
    fontSize: 10,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  catRow: {
    flexDirection: 'row',
    gap: 8,
  },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
  },
  catChipText: { fontSize: 12, fontFamily: FONTS.bold },
});
