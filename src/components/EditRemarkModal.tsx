import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Account, Category, EntryType, PaymentMode, Transaction } from '../types';
import { EntryKind } from '../domain/accounting';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatTime } from '../utils/format';
import { sanitizeAmountInput } from '../utils/format';

interface EditRemarkModalProps {
  transaction: Transaction | null;
  categories: Category[];
  accounts?: Account[];
  theme: ThemePalette;
  currency: string;
  onClose: () => void;
  onSave: (
    id: number,
    data: {
      amount: number;
      type: EntryType;
      entryKind?: EntryKind;
      categoryId: number;
      paymentMode: PaymentMode;
      accountId?: number | null;
      note: string;
      date?: string;
    }
  ) => Promise<void>;
  onDelete: (id: number) => void;
  onSplitTransaction?: (txn: Transaction) => void;
}

export function EditRemarkModal({
  transaction,
  categories,
  accounts = [],
  theme,
  currency,
  onClose,
  onSave,
  onDelete,
  onSplitTransaction,
}: EditRemarkModalProps) {
  const [amountText, setAmountText] = useState('');
  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);
  const [categoryId, setCategoryId] = useState<number>(1);
  const [note, setNote] = useState('');
  const [dateText, setDateText] = useState('');
  const [modalAction, setModalAction] = useState<'edit' | 'split'>('edit');
  const [editField, setEditField] = useState<
    'amount' | 'payment' | 'category' | 'remark' | 'date'
  >('amount');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (transaction) {
      setAmountText(String(transaction.amount));
      setEntryType(transaction.type);
      setPaymentMode(transaction.paymentMode);
      setSelectedAccountId(transaction.accountId ?? null);
      setCategoryId(transaction.categoryId);
      setNote(transaction.note || '');
      setDateText(transaction.date || '');
      setModalAction('edit');
      setEditField(transaction.splitExpenseId ? 'remark' : 'amount');
      setError('');
    }
  }, [transaction]);

  if (!transaction) return null;

  const isSplit = Boolean(transaction.splitExpenseId);
  const isRefund = transaction.entryKind === 'refund';
  const canSplit =
    Boolean(onSplitTransaction) &&
    transaction.type === 'expense' &&
    !transaction.splitExpenseId &&
    (transaction.entryKind ?? 'expense') === 'expense';
  const activeAccounts = accounts.filter((a) => !a.isArchived);

  const isAccountCompatible = (acc: Account, mode: PaymentMode) => {
    if (mode === 'Cash') return acc.kind === 'cash';
    if (mode === 'Card') return acc.kind === 'credit_card';
    return acc.kind === 'bank' || acc.kind === 'wallet';
  };

  const pickAccountForMode = (mode: PaymentMode) => {
    if (activeAccounts.length === 0) return null;
    if (mode === 'Cash') return (activeAccounts.find((a) => a.kind === 'cash') ?? null)?.id ?? null;
    if (mode === 'Card') {
      return (activeAccounts.find((a) => a.kind === 'credit_card') ?? null)?.id ?? null;
    }
    return (
      activeAccounts.find((a) => a.kind === 'bank' || a.kind === 'wallet') ?? null
    )?.id ?? null;
  };

  const handlePaymentModeChange = (mode: PaymentMode) => {
    if (mode === paymentMode) return;
    setPaymentMode(mode);
    const currentAcc = activeAccounts.find((a) => a.id === selectedAccountId);
    if (currentAcc && isAccountCompatible(currentAcc, mode)) {
      return;
    }
    const nextAccId = pickAccountForMode(mode);
    setSelectedAccountId(nextAccId);
    if (activeAccounts.length > 0 && nextAccId === null) {
      setError(`No ${mode} account found. Select an account below.`);
    } else {
      setError('');
    }
  };

  const amt = parseFloat(amountText) || 0;
  const selectedAccObj = activeAccounts.find((a) => a.id === selectedAccountId) ?? null;
  const canSave =
    amt > 0 &&
    !saving &&
    (activeAccounts.length === 0 ||
      (selectedAccObj !== null && isAccountCompatible(selectedAccObj, paymentMode)));

  const handleSave = async () => {
    if (amt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (activeAccounts.length > 0 && (!selectedAccObj || !isAccountCompatible(selectedAccObj, paymentMode))) {
      setError(`Select a compatible ${paymentMode} account before saving.`);
      return;
    }
    setSaving(true);
    try {
      await onSave(transaction.id, {
        amount: amt,
        type: entryType,
        entryKind: isRefund && entryType === transaction.type ? 'refund' : entryType,
        categoryId,
        paymentMode,
        accountId: selectedAccountId,
        note,
        date: dateText.trim() || transaction.date,
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || 'Could not update transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: theme.textPrimary }]}>
                {modalAction === 'split' ? 'Split Transaction' : 'Edit Transaction'}
              </Text>
              <Text style={[styles.meta, { color: theme.textSecondary }]}>
                {transaction.date}
                {formatTime(transaction.createdAt) ? ` • ${formatTime(transaction.createdAt)}` : ''}
              </Text>
            </View>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.bgSubtle }]}
            >
              <Text style={[styles.closeText, { color: theme.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          {canSplit && (
            <View style={[styles.typeRow, { backgroundColor: theme.bgSubtle }]}>
              {(['edit', 'split'] as const).map((act) => {
                const active = modalAction === act;
                return (
                  <Pressable
                    key={act}
                    onPress={() => setModalAction(act)}
                    style={[styles.typeBtn, active && { backgroundColor: theme.mainComp }]}
                  >
                    <Text
                      style={[
                        styles.typeText,
                        { color: active ? theme.mainCompText : theme.textSecondary },
                      ]}
                    >
                      {act === 'edit' ? 'Edit Transaction' : 'Split Transaction'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {modalAction === 'split' && canSplit ? (
            <View style={{ gap: 12 }}>
              <View
                style={[
                  styles.input,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, gap: 4 },
                ]}
              >
                <Text style={[styles.label, { color: theme.textPrimary }]}>
                  Split this expense with friends
                </Text>
                <Text style={[styles.meta, { color: theme.textSecondary }]}>
                  Amount: {currency}
                  {transaction.amount} • {transaction.note || categories.find((c) => c.id === transaction.categoryId)?.name || 'Expense'}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  onClose();
                  onSplitTransaction?.(transaction);
                }}
                style={[styles.saveBtn, { backgroundColor: theme.mainComp, flex: 0 }]}
              >
                <Text style={[styles.saveText, { color: theme.mainCompText }]}>
                  Continue to Split →
                </Text>
              </Pressable>
            </View>
          ) : (
            <>
              {isSplit && (
                <View
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border, gap: 4 },
                  ]}
                >
                  <Text style={[styles.label, { color: theme.textPrimary }]}>
                    Split Expense ({currency}
                    {transaction.amount} locked)
                  </Text>
                  <Text style={[styles.meta, { color: theme.mainComp }]}>
                    Changing payment account moves the entire split bill.
                  </Text>
                </View>
              )}
              {isRefund && (
                <View
                  style={[
                    styles.input,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.meta, { color: theme.income }]}>
                    Refund entry (reduces category expenditure).
                  </Text>
                </View>
              )}

              {/* What to edit picker */}
              <View style={styles.field}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>
                  What do you want to edit?
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.catRow}
                >
                  {(
                    [
                      { id: 'amount', label: 'Amount' },
                      { id: 'payment', label: 'Payment' },
                      { id: 'category', label: 'Category' },
                      { id: 'remark', label: 'Remark' },
                      { id: 'date', label: 'Date' },
                    ] as const
                  ).map((opt) => {
                    const active = editField === opt.id;
                    return (
                      <Pressable
                        key={opt.id}
                        onPress={() => setEditField(opt.id)}
                        style={[
                          styles.catChip,
                          {
                            backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                            borderColor: active ? theme.mainComp : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.catText,
                            { color: active ? theme.mainCompText : theme.textPrimary },
                          ]}
                        >
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              {editField === 'amount' && (
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Amount ({currency}){isSplit ? ' (Locked)' : ''}
                  </Text>
                  <TextInput
                    value={amountText}
                    editable={!isSplit}
                    onChangeText={(txt) => {
                      setError('');
                      setAmountText(sanitizeAmountInput(txt));
                    }}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.amountInput,
                      {
                        backgroundColor: theme.bgSubtle,
                        borderColor: theme.border,
                        color: isSplit ? theme.textSecondary : theme.textPrimary,
                      },
                    ]}
                  />
                </View>
              )}

              {editField === 'payment' && (
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Payment (Cash or Bank Account)
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.catRow}
                  >
                    <Pressable
                      onPress={() => handlePaymentModeChange('Cash')}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: paymentMode === 'Cash' ? theme.mainComp : theme.bgSubtle,
                          borderColor: paymentMode === 'Cash' ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.catText,
                          { color: paymentMode === 'Cash' ? theme.mainCompText : theme.textPrimary },
                        ]}
                      >
                        Cash
                      </Text>
                    </Pressable>
                    {activeAccounts
                      .filter((acc) => acc.kind !== 'cash' && acc.name.trim().toLowerCase() !== 'bank / upi')
                      .map((acc) => {
                        const active = selectedAccountId === acc.id && paymentMode !== 'Cash';
                        return (
                          <Pressable
                            key={`edit-acc-${acc.id}`}
                            onPress={() => {
                              setError('');
                              setSelectedAccountId(acc.id);
                              setPaymentMode(acc.kind === 'credit_card' ? 'Card' : 'UPI');
                            }}
                            style={[
                              styles.catChip,
                              {
                                backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                borderColor: active ? theme.mainComp : theme.border,
                              },
                            ]}
                          >
                            <Text
                              style={[
                                styles.catText,
                                { color: active ? theme.mainCompText : theme.textPrimary },
                              ]}
                            >
                              {acc.name}
                              {acc.maskedId ? ` ••${acc.maskedId}` : ''}
                            </Text>
                          </Pressable>
                        );
                      })}
                  </ScrollView>
                </View>
              )}

              {editField === 'remark' && (
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Remark
                  </Text>
                  <TextInput
                    value={note}
                    onChangeText={setNote}
                    placeholder="e.g. Paneer Roll, Cold Coffee, Metro"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.bgSubtle,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                </View>
              )}

              {editField === 'category' && (
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Category</Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={styles.catRow}
                  >
                    {categories.map((c) => {
                      const active = c.id === categoryId;
                      return (
                        <Pressable
                          key={c.id}
                          onPress={() => setCategoryId(c.id)}
                          style={[
                            styles.catChip,
                            {
                              backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                              borderColor: active ? theme.mainComp : theme.border,
                            },
                          ]}
                        >
                          <Text style={{ fontSize: 13 }}>{c.emoji}</Text>
                          <Text
                            style={[
                              styles.catText,
                              { color: active ? theme.mainCompText : theme.textPrimary },
                            ]}
                          >
                            {c.name}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              )}

              {editField === 'date' && (
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>
                    Date (YYYY-MM-DD)
                  </Text>
                  <TextInput
                    value={dateText}
                    onChangeText={(t) => {
                      setError('');
                      setDateText(t);
                    }}
                    placeholder="YYYY-MM-DD"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      {
                        backgroundColor: theme.bgSubtle,
                        borderColor: theme.border,
                        color: theme.textPrimary,
                      },
                    ]}
                  />
                </View>
              )}

              {error ? (
                <Text style={[styles.errorText, { color: theme.expense }]}>{error}</Text>
              ) : null}

              <View style={styles.btnRow}>
                <Pressable
                  onPress={() => {
                    onClose();
                    onDelete(transaction.id);
                  }}
                  style={[
                    styles.deleteBtn,
                    { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                  ]}
                >
                  <Text style={[styles.deleteText, { color: theme.expense }]}>Delete</Text>
                </Pressable>
                <Pressable
                  disabled={!canSave}
                  onPress={handleSave}
                  style={[
                    styles.saveBtn,
                    { backgroundColor: theme.mainComp, opacity: canSave ? 1 : 0.45 },
                  ]}
                >
                  <Text style={[styles.saveText, { color: theme.mainCompText }]}>
                    {saving ? 'Saving...' : 'Save Changes'}
                  </Text>
                </Pressable>
              </View>
            </>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.48)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  card: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 10,
  },
  title: { fontSize: 17, fontFamily: FONTS.extraBold },
  meta: { fontSize: 12, fontFamily: FONTS.medium, marginTop: 2 },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { fontSize: 12, fontFamily: FONTS.bold },
  typeRow: {
    flexDirection: 'row',
    borderRadius: 14,
    padding: 4,
    gap: 4,
  },
  typeBtn: {
    flex: 1,
    borderRadius: 10,
    paddingVertical: 8,
    alignItems: 'center',
  },
  typeText: { fontSize: 12, fontFamily: FONTS.extraBold },
  field: { gap: 5 },
  label: { fontSize: 11, fontFamily: FONTS.bold },
  amountInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    fontFamily: FONTS.extraBold,
  },
  modeRow: { flexDirection: 'row', gap: 8 },
  modeChip: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 8,
    alignItems: 'center',
  },
  modeText: { fontSize: 12, fontFamily: FONTS.bold },
  input: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  catRow: { flexDirection: 'row', gap: 8 },
  catChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  catText: { fontSize: 12, fontFamily: FONTS.bold },
  errorText: { fontSize: 12, fontFamily: FONTS.bold, textAlign: 'center' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 2 },
  deleteBtn: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    alignItems: 'center',
  },
  deleteText: { fontSize: 13, fontFamily: FONTS.extraBold },
  saveBtn: {
    flex: 1,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
  },
  saveText: { fontSize: 14, fontFamily: FONTS.extraBold },
});
