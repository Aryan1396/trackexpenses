import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { Account, Category, KhataPerson, PendingTransaction, Transaction, Workspace } from '../types';
import { EntryKind } from '../domain/accounting';
import { getAvailableKindsForDirection, PaymentDirection } from '../domain/classification';
import { getRemainingRefundablePaise } from '../domain/financialSummary';
import { formatPaise, fromPaise, toPaise } from '../domain/money';
import { findRepaymentCandidate } from '../domain/repaymentMatch';
import { isLikelySalaryCredit } from '../domain/salaryPlan';
import { formatPublicCode } from '../domain/identity';
import type { OpenObligation } from '../db/database';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatCurrency, formatTime } from '../utils/format';

interface PendingScreenProps {
  theme: ThemePalette;
  currency: string;
  categories: Category[];
  workspaces?: Workspace[];
  accounts?: Account[];
  allAccounts?: Account[];
  recentExpenses?: Transaction[];
  allTransactions?: Transaction[];
  activeWorkspaceId?: number;
  pendingTransactions: PendingTransaction[];
  khataPeople?: KhataPerson[];
  onLoadOpenObligations?: (
    personId: number,
    workspaceId: number,
    asOfDate?: string
  ) => Promise<OpenObligation[]>;
  onApprovePending: (
    pendingId: number,
    categoryId: number,
    remark?: string,
    options?: {
      workspaceId?: number;
      direction?: PaymentDirection;
      entryKind?: EntryKind;
      accountId?: number | null;
      toAccountId?: number | null;
      refundOfTransactionId?: number | null;
      personId?: number | null;
      targetObligationId?: number | null;
      rememberRule?: boolean;
    }
  ) => Promise<void> | void;
  onPlanSalary?: (salaryRupees: number) => void;
  onDismissPending: (pendingId: number) => void;
  onRestorePending?: (item: PendingTransaction) => void;
}

export function PendingScreen({
  theme,
  currency,
  categories,
  workspaces = [],
  accounts = [],
  allAccounts,
  recentExpenses = [],
  allTransactions = [],
  activeWorkspaceId = 1,
  pendingTransactions,
  khataPeople = [],
  onLoadOpenObligations,
  onApprovePending,
  onPlanSalary,
  onDismissPending,
  onRestorePending,
}: PendingScreenProps) {
  const [remarks, setRemarks] = useState<Record<number, string>>({});
  const [directionMap, setDirectionMap] = useState<Record<number, PaymentDirection>>({});
  const [kinds, setKinds] = useState<Record<number, EntryKind>>({});
  const [wsSelection, setWsSelection] = useState<Record<number, number>>({});
  const [selectedAccMap, setSelectedAccMap] = useState<Record<number, number | null>>({});
  const [personMap, setPersonMap] = useState<Record<number, number | null>>({});
  const [obligationsMap, setObligationsMap] = useState<Record<number, OpenObligation[]>>({});
  const [targetObMap, setTargetObMap] = useState<Record<number, number | null>>({});
  const [fromAccMap, setFromAccMap] = useState<Record<number, number | null>>({});
  const [toAccMap, setToAccMap] = useState<Record<number, number | null>>({});
  const [refundOriginMap, setRefundOriginMap] = useState<Record<number, number | null>>({});
  const [refundQueryMap, setRefundQueryMap] = useState<Record<number, string>>({});
  const [refundPeriodMap, setRefundPeriodMap] = useState<
    Record<number, 'all' | 'this_month' | 'last_month'>
  >({});
  const [autoRemarkMap, setAutoRemarkMap] = useState<Record<number, boolean>>({});
  const [manualRemarkBackupMap, setManualRemarkBackupMap] = useState<Record<number, string>>({});
  const [rememberMap, setRememberMap] = useState<Record<number, boolean>>({});
  const [errorMap, setErrorMap] = useState<Record<number, string>>({});
  const [lastDismissed, setLastDismissed] = useState<PendingTransaction | null>(null);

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

      {lastDismissed && (
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.bgCard,
              borderColor: theme.border,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingVertical: 10,
            },
          ]}
        >
          <Text style={[styles.rememberText, { color: theme.textPrimary, flex: 1 }]}>
            Dismissed {formatCurrency(lastDismissed.amount, currency)} ({lastDismissed.note || 'Pending'})
          </Text>
          {onRestorePending && (
            <Pressable
              onPress={() => {
                onRestorePending(lastDismissed);
                setLastDismissed(null);
              }}
              style={[styles.miniChip, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
            >
              <Text style={[styles.miniChipText, { color: theme.mainCompText }]}>Undo</Text>
            </Pressable>
          )}
        </View>
      )}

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
                    {(() => {
                      const effectiveDir: PaymentDirection =
                        directionMap[p.id] ?? p.direction ?? 'unknown';
                      const sign =
                        effectiveDir === 'credit'
                          ? '+'
                          : effectiveDir === 'debit'
                          ? '-'
                          : '';
                      const suffix =
                        effectiveDir === 'credit'
                          ? ' received'
                          : effectiveDir === 'debit'
                          ? ' paid'
                          : '';
                      const amtColor =
                        effectiveDir === 'credit'
                          ? theme.income
                          : effectiveDir === 'debit'
                          ? theme.expense
                          : theme.textPrimary;
                      return (
                        <Text style={[styles.amount, { color: amtColor }]}>
                          {sign}
                          {formatCurrency(p.amount, currency)}
                          {suffix}
                        </Text>
                      );
                    })()}
                    <Text
                      style={[styles.meta, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {p.note || 'Unknown Merchant'} • {p.paymentMode === 'UPI' ? 'Bank' : p.paymentMode} • {p.date}
                      {formatTime(p.createdAt) ? ` • ${formatTime(p.createdAt)}` : ''}
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => {
                      setLastDismissed(p);
                      onDismissPending(p.id);
                    }}
                    hitSlop={8}
                    style={[styles.dismissBtn, { backgroundColor: theme.bgSubtle }]}
                  >
                    <Ionicons name="close" size={16} color={theme.textSecondary} />
                  </Pressable>
                </View>

                <TextInput
                  value={currentRemark}
                  onChangeText={(txt) => {
                    setAutoRemarkMap((prev) => ({ ...prev, [p.id]: false }));
                    setRemarks((prev) => ({ ...prev, [p.id]: txt }));
                  }}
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

                {/* Broker / Investment Hint */}
                {/(groww|zerodha|kite|upstox|angel|dhan|indmoney)/i.test(
                  `${p.note} ${p.merchantHint}`
                ) && (
                  <View
                    style={[
                      styles.brokerHintBox,
                      { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                    ]}
                  >
                    <Ionicons name="trending-up-outline" size={15} color={theme.mainComp} />
                    <Text style={[styles.brokerHintText, { color: theme.textSecondary }]}>
                      Broker alert detected. If this is an IPO mandate, broker cash transfer, or stock sale, log it in Investments so spending stays accurate.
                    </Text>
                  </View>
                )}

                {/* Entry Kind + Direction Resolution */}
                {(() => {
                  const effectiveDir: PaymentDirection =
                    directionMap[p.id] ?? p.direction ?? 'unknown';
                  if (effectiveDir === 'unknown') {
                    return (
                      <View style={{ gap: 8 }}>
                        <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                          Did you pay or receive money?
                        </Text>
                        <View style={styles.optionRow}>
                          <Pressable
                            onPress={() => {
                              setDirectionMap((prev) => ({ ...prev, [p.id]: 'debit' }));
                              setKinds((prev) => ({ ...prev, [p.id]: 'expense' }));
                            }}
                            style={[styles.miniChip, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
                          >
                            <Text style={[styles.miniChipText, { color: theme.expense }]}>
                              ↑ I Paid
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              setDirectionMap((prev) => ({ ...prev, [p.id]: 'credit' }));
                              setKinds((prev) => ({ ...prev, [p.id]: 'income' }));
                            }}
                            style={[styles.miniChip, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
                          >
                            <Text style={[styles.miniChipText, { color: theme.income }]}>
                              ↓ I Received
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  }
                  const availableKinds = getAvailableKindsForDirection(effectiveDir);
                  const defaultKind: EntryKind =
                    effectiveDir === 'credit' ? 'income' : 'expense';
                  const selectedKind = kinds[p.id] ?? defaultKind;
                  return (
                    <View style={{ gap: 8 }}>
                      {(p.direction ?? 'unknown') === 'unknown' && (
                        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                          <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                            Direction: {effectiveDir === 'credit' ? 'Money received' : 'Money paid'}
                          </Text>
                          <Pressable
                            onPress={() => {
                              setDirectionMap((prev) => {
                                const next = { ...prev };
                                delete next[p.id];
                                return next;
                              });
                              setKinds((prev) => {
                                const next = { ...prev };
                                delete next[p.id];
                                return next;
                              });
                            }}
                          >
                            <Text style={[styles.rememberText, { color: theme.mainComp, fontFamily: FONTS.bold }]}>
                              Change
                            </Text>
                          </Pressable>
                        </View>
                      )}
                      <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.optionRow}
                      >
                        {availableKinds.map((k) => {
                          const active = selectedKind === k.id;
                          return (
                            <Pressable
                              key={k.id}
                              onPress={() => setKinds((prev) => ({ ...prev, [p.id]: k.id }))}
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                  borderColor: active ? theme.mainComp : theme.border,
                                },
                              ]}
                            >
                              <Text
                                style={[
                                  styles.miniChipText,
                                  { color: active ? theme.mainCompText : theme.textSecondary },
                                ]}
                              >
                                {k.label}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  );
                })()}

                {(() => {
                  const effectiveDir = directionMap[p.id] ?? p.direction ?? 'unknown';
                  const suggestedFriend =
                    effectiveDir === 'credit'
                      ? findRepaymentCandidate(
                          {
                            amountPaise: toPaise(p.amount),
                            merchantHint: p.merchantHint,
                            note: p.note,
                          },
                          khataPeople
                        )
                      : null;
                  if (!suggestedFriend || kinds[p.id] === 'loan_repayment_received') {
                    const salaryMatch =
                      effectiveDir === 'credit' &&
                      onPlanSalary &&
                      isLikelySalaryCredit({
                        amountPaise: toPaise(p.amount),
                        merchantHint: p.merchantHint,
                        note: p.note,
                      });
                    if (!salaryMatch) return null;
                    return (
                      <View
                        style={{
                          borderRadius: 14,
                          borderWidth: 1,
                          borderColor: theme.mainComp,
                          backgroundColor: `${theme.mainComp}12`,
                          padding: 12,
                          gap: 8,
                        }}
                      >
                        <Text style={[styles.miniChipText, { color: theme.textPrimary }]}>
                          Salary received 🎉 {formatCurrency(p.amount, currency)} credited — Is this your monthly salary?
                        </Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Pressable
                            onPress={async () => {
                              const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                              await onApprovePending(
                                p.id,
                                categories[0]?.id ?? 1,
                                currentRemark.trim() || 'Monthly Salary',
                                {
                                  workspaceId: selWs,
                                  direction: 'credit',
                                  entryKind: 'income',
                                  accountId: selectedAccMap[p.id] ?? p.accountId ?? null,
                                  rememberRule: false,
                                }
                              );
                              onPlanSalary(p.amount);
                            }}
                            style={[
                              styles.miniChip,
                              { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
                            ]}
                          >
                            <Text style={[styles.miniChipText, { color: theme.mainCompText }]}>
                              Yes, plan my salary
                            </Text>
                          </Pressable>
                          <Pressable
                            onPress={() => setKinds((prev) => ({ ...prev, [p.id]: 'income' }))}
                            style={[
                              styles.miniChip,
                              { backgroundColor: theme.bgCard, borderColor: theme.border },
                            ]}
                          >
                            <Text style={[styles.miniChipText, { color: theme.textPrimary }]}>
                              Other income
                            </Text>
                          </Pressable>
                        </View>
                      </View>
                    );
                  }
                  return (
                    <View
                      style={{
                        borderRadius: 14,
                        borderWidth: 1,
                        borderColor: theme.income,
                        backgroundColor: `${theme.income}12`,
                        padding: 12,
                        gap: 8,
                      }}
                    >
                      <Text style={[styles.miniChipText, { color: theme.textPrimary }]}>
                        {suggestedFriend.name} owes you {formatPaise(suggestedFriend.netBalancePaise, currency)} — Is this their repayment?
                      </Text>
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Pressable
                          onPress={() => {
                            setKinds((prev) => ({ ...prev, [p.id]: 'loan_repayment_received' }));
                            setPersonMap((prev) => ({ ...prev, [p.id]: suggestedFriend.id }));
                            if (onLoadOpenObligations) {
                              const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                              onLoadOpenObligations(suggestedFriend.id, selWs, p.date)
                                .then((list) => {
                                  setObligationsMap((prev) => ({ ...prev, [p.id]: list }));
                                  setTargetObMap((prev) => ({
                                    ...prev,
                                    [p.id]: list.length === 1 ? list[0].khataEntryId : null,
                                  }));
                                })
                                .catch(() => {});
                            }
                          }}
                          style={[
                            styles.miniChip,
                            { backgroundColor: theme.income, borderColor: theme.income },
                          ]}
                        >
                          <Text style={[styles.miniChipText, { color: '#FFFFFF' }]}>Confirm</Text>
                        </Pressable>
                        <Pressable
                          onPress={() => setKinds((prev) => ({ ...prev, [p.id]: 'income' }))}
                          style={[
                            styles.miniChip,
                            { backgroundColor: theme.bgCard, borderColor: theme.border },
                          ]}
                        >
                          <Text style={[styles.miniChipText, { color: theme.textPrimary }]}>Other income</Text>
                        </Pressable>
                      </View>
                    </View>
                  );
                })()}

                {workspaces.length > 1 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.optionRow}
                  >
                    {workspaces.map((w) => {
                      const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                      const active = selWs === w.id;
                      return (
                        <Pressable
                          key={w.id}
                          onPress={() => {
                            setWsSelection((prev) => ({ ...prev, [p.id]: w.id }));
                            setFromAccMap((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            setToAccMap((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            setRefundOriginMap((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            setRefundQueryMap((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            setRefundPeriodMap((prev) => {
                              const next = { ...prev };
                              delete next[p.id];
                              return next;
                            });
                            if (autoRemarkMap[p.id]) {
                              setRemarks((prev) => ({
                                ...prev,
                                [p.id]: manualRemarkBackupMap[p.id] ?? '',
                              }));
                              setAutoRemarkMap((prev) => ({ ...prev, [p.id]: false }));
                            }
                            setErrorMap((prev) => ({ ...prev, [p.id]: '' }));
                          }}
                          style={[
                            styles.miniChip,
                            {
                              backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                              borderColor: active ? theme.mainComp : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.miniChipText,
                              { color: active ? theme.mainCompText : theme.textSecondary },
                            ]}
                          >
                            {w.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}

                {(() => {
                  const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                  const pool = allAccounts && allAccounts.length > 0 ? allAccounts : accounts;
                  const wsAccounts = pool.filter((a) => a.workspaceId === selWs);
                  const selectedKind = kinds[p.id] ?? 'expense';
                  if (selectedKind === 'refund') {
                    const wsExpenses = recentExpenses.filter(
                      (exp) => (exp.workspaceId ?? 1) === selWs
                    );
                    const now = new Date();
                    const thisMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
                    const lastMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
                    const lastMonthPrefix = `${lastMonthDate.getFullYear()}-${String(lastMonthDate.getMonth() + 1).padStart(2, '0')}`;
                    const periodFilter = refundPeriodMap[p.id] ?? 'all';
                    const q = (refundQueryMap[p.id] ?? '').trim().toLowerCase();
                    const filteredExp = wsExpenses.filter((exp) => {
                      if (periodFilter === 'this_month' && !exp.date.startsWith(thisMonthPrefix)) {
                        return false;
                      }
                      if (periodFilter === 'last_month' && !exp.date.startsWith(lastMonthPrefix)) {
                        return false;
                      }
                      if (!q) return true;
                      return (
                        (exp.note || '').toLowerCase().includes(q) ||
                        String(exp.amount).includes(q) ||
                        exp.date.includes(q)
                      );
                    });
                    const linkedOrig = wsExpenses.find(
                      (exp) => exp.id === refundOriginMap[p.id]
                    );
                    const wsAllTxns = (allTransactions.length > 0 ? allTransactions : recentExpenses).filter(
                      (t) => (t.workspaceId ?? 1) === selWs
                    );
                    const linkedRemainingPaise = linkedOrig
                      ? getRemainingRefundablePaise(linkedOrig, wsAllTxns)
                      : 0;
                    const linkedOrigPaise = linkedOrig
                      ? linkedOrig.amountPaise ?? Math.round(linkedOrig.amount * 100)
                      : 0;
                    const linkedAlreadyRefundedPaise = Math.max(
                      0,
                      linkedOrigPaise - linkedRemainingPaise
                    );
                    return (
                      <View style={{ gap: 6 }}>
                        <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                          Link to original purchase (optional):
                        </Text>
                        {linkedOrig ? (
                          <View
                            style={[
                              styles.remarkInput,
                              {
                                backgroundColor: theme.bgSubtle,
                                borderColor: theme.mainComp,
                                gap: 4,
                              },
                            ]}
                          >
                            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                              <Text style={[styles.miniChipText, { color: theme.mainComp }]}>
                                ✓ {linkedOrig.note || 'Expense'} ({formatCurrency(linkedOrig.amount, currency)})
                              </Text>
                              <Pressable
                                onPress={() => {
                                  setRefundOriginMap((prev) => ({ ...prev, [p.id]: null }));
                                  if (autoRemarkMap[p.id]) {
                                    setRemarks((prev) => ({
                                      ...prev,
                                      [p.id]: manualRemarkBackupMap[p.id] ?? '',
                                    }));
                                    setAutoRemarkMap((prev) => ({ ...prev, [p.id]: false }));
                                  }
                                }}
                              >
                                <Text style={[styles.miniChipText, { color: theme.expense }]}>
                                  Remove
                                </Text>
                              </Pressable>
                            </View>
                            <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                              {linkedOrig.date} • Already refunded:{' '}
                              {formatCurrency(fromPaise(linkedAlreadyRefundedPaise), currency)} • Remaining refundable:{' '}
                              {formatCurrency(fromPaise(linkedRemainingPaise), currency)}
                            </Text>
                          </View>
                        ) : (
                          <>
                            {wsExpenses.length > 0 && (
                              <>
                                <TextInput
                                  value={refundQueryMap[p.id] ?? ''}
                                  onChangeText={(txt) =>
                                    setRefundQueryMap((prev) => ({ ...prev, [p.id]: txt }))
                                  }
                                  placeholder="Search merchant, amount or date"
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
                                <View style={styles.optionRow}>
                                  {(
                                    [
                                      { id: 'all', label: 'All' },
                                      { id: 'this_month', label: 'This month' },
                                      { id: 'last_month', label: 'Last month' },
                                    ] as const
                                  ).map((pf) => {
                                    const active = periodFilter === pf.id;
                                    return (
                                      <Pressable
                                        key={`rp-${p.id}-${pf.id}`}
                                        onPress={() =>
                                          setRefundPeriodMap((prev) => ({ ...prev, [p.id]: pf.id }))
                                        }
                                        style={[
                                          styles.miniChip,
                                          {
                                            backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                            borderColor: active ? theme.mainComp : theme.border,
                                          },
                                        ]}
                                      >
                                        <Text
                                          style={[
                                            styles.miniChipText,
                                            { color: active ? theme.mainCompText : theme.textSecondary },
                                          ]}
                                        >
                                          {pf.label}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                </View>
                              </>
                            )}
                            {filteredExp.length === 0 ? (
                              <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                                No eligible purchases found in this workspace.
                              </Text>
                            ) : (
                              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                                {filteredExp.slice(0, 25).map((exp) => {
                                  const remPaise = getRemainingRefundablePaise(exp, wsAllTxns);
                                  const fullyRefunded = remPaise <= 0;
                                  return (
                                    <Pressable
                                      key={`ref-orig-${p.id}-${exp.id}`}
                                      disabled={fullyRefunded}
                                      onPress={() => {
                                        Haptics.selectionAsync().catch(() => {});
                                        if (!autoRemarkMap[p.id]) {
                                          setManualRemarkBackupMap((prev) => ({
                                            ...prev,
                                            [p.id]: remarks[p.id] ?? '',
                                          }));
                                        }
                                        setRefundOriginMap((prev) => ({
                                          ...prev,
                                          [p.id]: exp.id,
                                        }));
                                        setAutoRemarkMap((prev) => ({ ...prev, [p.id]: true }));
                                        setRemarks((prev) => ({
                                          ...prev,
                                          [p.id]: `Refund: ${exp.note || 'Purchase'}`,
                                        }));
                                      }}
                                      style={[
                                        styles.miniChip,
                                        {
                                          backgroundColor: theme.bgSubtle,
                                          borderColor: theme.border,
                                          opacity: fullyRefunded ? 0.45 : 1,
                                        },
                                      ]}
                                    >
                                      <Text style={[styles.miniChipText, { color: theme.textPrimary }]}>
                                        {exp.note || 'Expense'} ({formatCurrency(exp.amount, currency)}
                                        {fullyRefunded ? ' • Settled' : ''})
                                      </Text>
                                    </Pressable>
                                  );
                                })}
                              </ScrollView>
                            )}
                          </>
                        )}
                      </View>
                    );
                  }
                  const isAccCompatible = (a: Account) =>
                    p.paymentMode === 'Cash'
                      ? a.kind === 'cash'
                      : p.paymentMode === 'Card'
                      ? a.kind === 'credit_card'
                      : a.kind === 'bank' || a.kind === 'savings' || a.kind === 'current' || a.kind === 'wallet';
                  const compatibleAccounts = wsAccounts.filter(
                    (a) => !a.isArchived && isAccCompatible(a)
                  );
                  const resolvedAccount =
                    selectedAccMap[p.id] !== undefined
                      ? selectedAccMap[p.id]
                      : p.accountId ?? (compatibleAccounts.length === 1 ? compatibleAccounts[0].id : null);

                  const sharedAccountSection =
                    selectedKind !== 'self_transfer' && compatibleAccounts.length > 0 ? (
                      <View style={{ gap: 6 }}>
                        <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                          {(directionMap[p.id] ?? p.direction ?? 'unknown') === 'credit'
                            ? 'Receiving account'
                            : 'Payment account'}
                          {compatibleAccounts.length > 1 && resolvedAccount == null ? ' (Required)' : ''}
                        </Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                          {compatibleAccounts.map((a) => {
                            const active = resolvedAccount === a.id;
                            return (
                              <Pressable
                                key={`p-acc-${p.id}-${a.id}`}
                                onPress={() => setSelectedAccMap((prev) => ({ ...prev, [p.id]: a.id }))}
                                style={[
                                  styles.miniChip,
                                  {
                                    backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                    borderColor: active ? theme.mainComp : theme.border,
                                  },
                                ]}
                              >
                                <Text style={[styles.miniChipText, { color: active ? theme.mainCompText : theme.textSecondary }]}>
                                  {a.name}{a.maskedId ? ` •••• ${a.maskedId}` : ''}
                                </Text>
                              </Pressable>
                            );
                          })}
                        </ScrollView>
                      </View>
                    ) : null;

                  if (selectedKind === 'loan_repayment_received') {
                    const receivableFriends = khataPeople.filter((kp) => kp.netBalancePaise > 0);
                    const selectedPersonObs = obligationsMap[p.id] ?? [];
                    return (
                      <View style={{ gap: 8 }}>
                        {sharedAccountSection}
                        {receivableFriends.length === 0 ? (
                          <View style={[styles.brokerHintBox, { backgroundColor: theme.bgSubtle, borderColor: theme.border, flexDirection: 'column', alignItems: 'flex-start' }]}>
                            <Text style={[styles.rememberText, { color: theme.textPrimary, fontFamily: FONTS.bold }]}>
                              No outstanding repayments
                            </Text>
                            <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                              You currently have no friends with an eligible outstanding balance.
                            </Text>
                            <View style={styles.optionRow}>
                              <Pressable
                                onPress={() => setKinds((prev) => ({ ...prev, [p.id]: 'income' }))}
                                style={[styles.miniChip, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                              >
                                <Text style={[styles.miniChipText, { color: theme.mainComp }]}>
                                  Choose another type
                                </Text>
                              </Pressable>
                              <Pressable
                                onPress={() => {
                                  setLastDismissed(p);
                                  onDismissPending(p.id);
                                }}
                                style={[styles.miniChip, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                              >
                                <Text style={[styles.miniChipText, { color: theme.textSecondary }]}>
                                  Review later
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        ) : (
                          <>
                            <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                              Friend who repaid you
                            </Text>
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                              {receivableFriends.map((kp) => {
                                const active = personMap[p.id] === kp.id;
                                const idTag = kp.handle
                                  ? `@${kp.handle}`
                                  : kp.publicCode
                                  ? formatPublicCode(kp.publicCode)
                                  : 'Guest';
                                return (
                                  <Pressable
                                    key={`rep-kp-${p.id}-${kp.id}`}
                                    onPress={async () => {
                                      setPersonMap((prev) => ({ ...prev, [p.id]: kp.id }));
                                      setTargetObMap((prev) => ({ ...prev, [p.id]: null }));
                                      if (onLoadOpenObligations) {
                                        const obs = await onLoadOpenObligations(kp.id, selWs, p.date);
                                        setObligationsMap((prev) => ({ ...prev, [p.id]: obs }));
                                        if (obs.length === 1) {
                                          setTargetObMap((prev) => ({ ...prev, [p.id]: obs[0].khataEntryId }));
                                        }
                                      }
                                    }}
                                    style={[
                                      styles.miniChip,
                                      {
                                        backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                        borderColor: active ? theme.mainComp : theme.border,
                                      },
                                    ]}
                                  >
                                    <Text style={[styles.miniChipText, { color: active ? theme.mainCompText : theme.textSecondary }]}>
                                      {kp.name} ({idTag}) • {formatCurrency(fromPaise(kp.netBalancePaise), currency)}
                                    </Text>
                                  </Pressable>
                                );
                              })}
                            </ScrollView>
                            {selectedPersonObs.length > 1 && (
                              <View style={{ gap: 6 }}>
                                <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                                  Apply payment towards
                                </Text>
                                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                                  {selectedPersonObs.map((ob) => {
                                    const active = targetObMap[p.id] === ob.khataEntryId;
                                    return (
                                      <Pressable
                                        key={`ob-${p.id}-${ob.khataEntryId}`}
                                        onPress={() => setTargetObMap((prev) => ({ ...prev, [p.id]: ob.khataEntryId }))}
                                        style={[
                                          styles.miniChip,
                                          {
                                            backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                            borderColor: active ? theme.mainComp : theme.border,
                                          },
                                        ]}
                                      >
                                        <Text style={[styles.miniChipText, { color: active ? theme.mainCompText : theme.textSecondary }]}>
                                          {ob.note || (ob.type === 'split' ? 'Split' : 'Loan')} • {ob.date} • {formatCurrency(fromPaise(ob.outstandingAmountPaise), currency)}
                                        </Text>
                                      </Pressable>
                                    );
                                  })}
                                </ScrollView>
                              </View>
                            )}
                          </>
                        )}
                      </View>
                    );
                  }
                  if (selectedKind !== 'self_transfer') {
                    return (
                      <View style={{ gap: 6 }}>
                        {sharedAccountSection}
                        <Pressable
                          onPress={() =>
                            setRememberMap((prev) => ({ ...prev, [p.id]: !prev[p.id] }))
                          }
                          style={styles.rememberRow}
                        >
                          <Ionicons
                            name={rememberMap[p.id] ? 'checkbox' : 'square-outline'}
                            size={16}
                            color={rememberMap[p.id] ? theme.mainComp : theme.textSecondary}
                          />
                          <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                            Remember merchant category for future
                          </Text>
                        </Pressable>
                      </View>
                    );
                  }
                  const transferAccounts = wsAccounts.filter((a) => !a.isArchived);
                  if (transferAccounts.length < 2) {
                    return (
                      <Text style={[styles.rememberText, { color: theme.expense }]}>
                        Add at least 2 accounts in this workspace for a self-transfer.
                      </Text>
                    );
                  }
                  return (
                    <View style={{ gap: 6 }}>
                      <Text style={[styles.rememberText, { color: theme.textSecondary }]}>
                        From Account → To Account
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                        {transferAccounts.map((a) => {
                          const fromId = fromAccMap[p.id] ?? null;
                          const active = fromId === a.id;
                          return (
                            <Pressable
                              key={`p-from-${p.id}-${a.id}`}
                              onPress={() => setFromAccMap((prev) => ({ ...prev, [p.id]: a.id }))}
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                  borderColor: active ? theme.mainComp : theme.border,
                                },
                              ]}
                            >
                              <Text style={[styles.miniChipText, { color: active ? theme.mainCompText : theme.textSecondary }]}>
                                From: {a.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.optionRow}>
                        {transferAccounts.map((a) => {
                          const toId = toAccMap[p.id] ?? null;
                          const active = toId === a.id;
                          return (
                            <Pressable
                              key={`p-to-${p.id}-${a.id}`}
                              onPress={() => setToAccMap((prev) => ({ ...prev, [p.id]: a.id }))}
                              style={[
                                styles.miniChip,
                                {
                                  backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                  borderColor: active ? theme.mainComp : theme.border,
                                },
                              ]}
                            >
                              <Text style={[styles.miniChipText, { color: active ? theme.mainCompText : theme.textSecondary }]}>
                                To: {a.name}
                              </Text>
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    </View>
                  );
                })()}

                {errorMap[p.id] ? (
                  <Text style={[styles.rememberText, { color: theme.expense }]}>
                    {errorMap[p.id]}
                  </Text>
                ) : null}

                {(directionMap[p.id] ?? p.direction ?? 'unknown') === 'unknown' ? null : (kinds[p.id] ?? ((directionMap[p.id] ?? p.direction) === 'credit' ? 'income' : 'expense')) === 'loan_repayment_received' ? (
                  khataPeople.some((kp) => kp.netBalancePaise > 0) ? (
                    <Pressable
                      onPress={async () => {
                        const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                        const pid = personMap[p.id] ?? null;
                        if (!pid) {
                          setErrorMap((prev) => ({ ...prev, [p.id]: 'Select which friend repaid you.' }));
                          return;
                        }
                        setErrorMap((prev) => ({ ...prev, [p.id]: '' }));
                        try {
                          await onApprovePending(
                            p.id,
                            categories[0]?.id ?? 1,
                            currentRemark.trim() || p.note || 'Friend repayment',
                            {
                              workspaceId: selWs,
                              direction: 'credit',
                              entryKind: 'loan_repayment_received',
                              accountId: selectedAccMap[p.id] ?? p.accountId ?? null,
                              personId: pid,
                              targetObligationId: targetObMap[p.id] ?? null,
                              rememberRule: false,
                            }
                          );
                        } catch (err: any) {
                          setErrorMap((prev) => ({
                            ...prev,
                            [p.id]: err?.message || 'Could not record repayment.',
                          }));
                        }
                      }}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: theme.mainComp,
                          borderColor: theme.mainComp,
                          justifyContent: 'center',
                        },
                      ]}
                    >
                      <Ionicons name="checkmark-circle-outline" size={16} color={theme.mainCompText} />
                      <Text style={[styles.catChipText, { color: theme.mainCompText }]}>
                        Confirm Repayment
                      </Text>
                    </Pressable>
                  ) : null
                ) : (kinds[p.id] ?? ((directionMap[p.id] ?? p.direction) === 'credit' ? 'income' : 'expense')) === 'self_transfer' ? (
                  <Pressable
                    disabled={
                      !(fromAccMap[p.id] ?? null) ||
                      !(toAccMap[p.id] ?? null) ||
                      (fromAccMap[p.id] ?? null) === (toAccMap[p.id] ?? null)
                    }
                    onPress={async () => {
                      const selWs = wsSelection[p.id] ?? activeWorkspaceId;
                      const pool = allAccounts && allAccounts.length > 0 ? allAccounts : accounts;
                      const wsAccounts = pool.filter((a) => a.workspaceId === selWs && !a.isArchived);
                      if (wsAccounts.length < 2) {
                        setErrorMap((prev) => ({
                          ...prev,
                          [p.id]: 'Add at least 2 accounts in this workspace to approve a self-transfer.',
                        }));
                        return;
                      }
                      const fromAcc = fromAccMap[p.id] ?? null;
                      const toAcc = toAccMap[p.id] ?? null;
                      if (!fromAcc || !toAcc || fromAcc === toAcc) {
                        setErrorMap((prev) => ({
                          ...prev,
                          [p.id]: 'Select two different source and destination accounts.',
                        }));
                        return;
                      }
                      setErrorMap((prev) => ({ ...prev, [p.id]: '' }));
                      try {
                        await onApprovePending(
                          p.id,
                          categories[0]?.id ?? 1,
                          currentRemark.trim() || p.note || 'Self transfer',
                          {
                            workspaceId: selWs,
                            direction: directionMap[p.id] ?? p.direction ?? 'debit',
                            entryKind: 'self_transfer',
                            accountId: fromAcc,
                            toAccountId: toAcc,
                            rememberRule: false,
                          }
                        );
                      } catch (err: any) {
                        setErrorMap((prev) => ({
                          ...prev,
                          [p.id]: err?.message || 'Could not approve self-transfer.',
                        }));
                      }
                    }}
                    style={[
                      styles.catChip,
                      {
                        backgroundColor: theme.mainComp,
                        borderColor: theme.mainComp,
                        justifyContent: 'center',
                        opacity:
                          !(fromAccMap[p.id] ?? null) ||
                          !(toAccMap[p.id] ?? null) ||
                          (fromAccMap[p.id] ?? null) === (toAccMap[p.id] ?? null)
                            ? 0.45
                            : 1,
                      },
                    ]}
                  >
                    <Ionicons name="swap-horizontal" size={16} color={theme.mainCompText} />
                    <Text style={[styles.catChipText, { color: theme.mainCompText }]}>
                      Approve Self-Transfer
                    </Text>
                  </Pressable>
                ) : (
                  <>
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
                          onPress={async () => {
                            const effectiveDir: PaymentDirection =
                              directionMap[p.id] ?? p.direction ?? 'unknown';
                            if (effectiveDir === 'unknown') {
                              setErrorMap((prev) => ({
                                ...prev,
                                [p.id]: 'Select whether you paid or received money first.',
                              }));
                              return;
                            }
                            const selectedKind =
                              kinds[p.id] ?? (effectiveDir === 'credit' ? 'income' : 'expense');
                            if (selectedKind === 'refund' && !refundOriginMap[p.id]) {
                              setErrorMap((prev) => ({
                                ...prev,
                                [p.id]: 'Select the original purchase to link this refund.',
                              }));
                              return;
                            }
                            setErrorMap((prev) => ({ ...prev, [p.id]: '' }));
                            try {
                              await onApprovePending(
                                p.id,
                                c.id,
                                currentRemark.trim() || p.note || 'Auto-logged',
                                {
                                  workspaceId: wsSelection[p.id] ?? activeWorkspaceId,
                                  direction: effectiveDir,
                                  entryKind: selectedKind,
                                  accountId: selectedAccMap[p.id] ?? p.accountId ?? null,
                                  refundOfTransactionId:
                                    selectedKind === 'refund' ? refundOriginMap[p.id] ?? null : null,
                                  rememberRule: Boolean(rememberMap[p.id]),
                                }
                              );
                            } catch (err: any) {
                              setErrorMap((prev) => ({
                                ...prev,
                                [p.id]: err?.message || 'Could not approve pending item.',
                              }));
                            }
                          }}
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
                  </>
                )}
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
  optionRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  miniChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  miniChipText: { fontSize: 11, fontFamily: FONTS.bold },
  rememberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 2,
  },
  rememberText: { fontSize: 12, fontFamily: FONTS.medium },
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
  brokerHintBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  brokerHintText: { flex: 1, fontSize: 11, fontFamily: FONTS.medium },
});
