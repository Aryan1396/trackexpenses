import React, { useEffect, useRef, useState } from 'react';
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
import * as Haptics from 'expo-haptics';
import { Account, Category, EntryType, PaymentMode } from '../types';
import { ThemePalette } from '../theme/colors';
import { sanitizeAmountInput, toDateKey } from '../utils/format';

interface QuickAddModalProps {
  visible: boolean;
  initialType?: EntryType;
  categories: Category[];
  accounts?: Account[];
  theme: ThemePalette;
  currency: string;
  onClose: () => void;
  onOpenNewCategory: () => void;
  onSave: (data: {
    amount: number;
    type: EntryType;
    categoryId: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
    date?: string;
    note: string;
  }) => Promise<void>;
}

export function QuickAddModal({
  visible,
  initialType = 'expense',
  categories,
  accounts = [],
  theme,
  currency,
  onClose,
  onOpenNewCategory,
  onSave,
}: QuickAddModalProps) {
  const [entryType, setEntryType] = useState<EntryType>('expense');
  const [amountText, setAmountText] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const pickAccountForMode = (mode: PaymentMode, accs: Account[]) => {
    if (accs.length === 0) return null;
    if (mode === 'Cash') return (accs.find((a) => a.kind === 'cash') ?? accs[0]).id;
    if (mode === 'Card') {
      return (
        accs.find((a) => a.kind === 'credit_card') ??
        accs.find((a) => a.kind !== 'cash') ??
        accs[0]
      ).id;
    }
    return (
      accs.find((a) => a.kind === 'bank') ??
      accs.find((a) => a.kind !== 'cash') ??
      accs[0]
    ).id;
  };
  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(
    pickAccountForMode('UPI', accounts)
  );
  const [selectedCategoryId, setSelectedCategoryId] = useState<number>(
    categories[0]?.id ?? 1
  );
  const [dateChoice, setDateChoice] = useState<'today' | 'yesterday'>('today');
  const [showMore, setShowMore] = useState(false);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const amountInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const wasVisibleRef = useRef(false);
  const accountManuallyPickedRef = useRef(false);

  useEffect(() => {
    if (visible && !wasVisibleRef.current) {
      setEntryType(initialType);
      setError('');
      setAmountText('');
      setNote('');
      setDateChoice('today');
      setShowMore(false);
      setPaymentMode('UPI');
      accountManuallyPickedRef.current = false;
      setSelectedAccountId(pickAccountForMode('UPI', accounts));
      if (categories[0] && !categories.some((c) => c.id === selectedCategoryId)) {
        setSelectedCategoryId(categories[0].id);
      }
      setTimeout(() => amountInputRef.current?.focus(), 140);
    } else if (visible) {
      if (categories[0] && !categories.some((c) => c.id === selectedCategoryId)) {
        setSelectedCategoryId(categories[0].id);
      }
      if (accounts.length > 0 && !accounts.some((a) => a.id === selectedAccountId)) {
        setSelectedAccountId(pickAccountForMode(paymentMode, accounts));
      }
    }
    wasVisibleRef.current = visible;
  }, [visible, initialType, categories, accounts, selectedCategoryId, selectedAccountId, paymentMode]);

  const handleSave = async () => {
    const amt = parseFloat(amountText) || 0;
    if (amt <= 0) {
      setError('Please enter an amount greater than 0.');
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    const fallbackCat = categories.find((c) => c.id === selectedCategoryId) ?? categories[0];
    const targetDate = new Date();
    if (dateChoice === 'yesterday') targetDate.setDate(targetDate.getDate() - 1);

    await onSave({
      amount: amt,
      type: entryType,
      categoryId: fallbackCat?.id ?? 1,
      paymentMode,
      accountId: selectedAccountId,
      date: toDateKey(targetDate),
      note: note.trim() || fallbackCat?.name || 'Transaction',
    });
    setAmountText('');
    setNote('');
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.backdrop}
      >
        <View
          style={[
            styles.sheet,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={styles.header}>
            <Text style={[styles.title, { color: theme.textPrimary }]}>
              Quick Add Transaction
            </Text>
            <Pressable
              onPress={onClose}
              style={[styles.closeBtn, { backgroundColor: theme.bgSubtle }]}
            >
              <Text style={[styles.closeText, { color: theme.textSecondary }]}>✕</Text>
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.scrollBody}>
            {/* Expense / Income Toggle */}
            <View style={[styles.segmentWrap, { backgroundColor: theme.bgSubtle }]}>
              {(['expense', 'income'] as EntryType[]).map((t) => {
                const active = entryType === t;
                return (
                  <Pressable
                    key={t}
                    onPress={() => setEntryType(t)}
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
                      {t === 'expense' ? 'Expense' : 'Income'}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* Amount */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>
                Amount ({currency})
              </Text>
              <TextInput
                ref={amountInputRef}
                value={amountText}
                onChangeText={(t) => {
                  setError('');
                  setAmountText(sanitizeAmountInput(t));
                }}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.amountInput,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
            </View>

            {/* Payment (Cash or Bank Account) */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Payment</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {(() => {
                  const cashAcc = accounts.find((a) => a.kind === 'cash' && !a.isArchived);
                  const bankAccs = accounts.filter(
                    (a) =>
                      !a.isArchived &&
                      a.kind !== 'cash' &&
                      a.name.trim().toLowerCase() !== 'bank / upi'
                  );
                  const cashActive = paymentMode === 'Cash';
                  return (
                    <>
                      <Pressable
                        onPress={() => {
                          accountManuallyPickedRef.current = true;
                          setPaymentMode('Cash');
                          setSelectedAccountId(cashAcc?.id ?? null);
                        }}
                        style={[
                          styles.modeChip,
                          {
                            flex: 0,
                            paddingHorizontal: 14,
                            backgroundColor: cashActive ? theme.mainComp : theme.bgSubtle,
                            borderColor: cashActive ? theme.mainComp : theme.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.modeText,
                            { color: cashActive ? theme.mainCompText : theme.textPrimary },
                          ]}
                        >
                          Cash
                        </Text>
                      </Pressable>
                      {bankAccs.length > 0 ? (
                        bankAccs.map((acc) => {
                          const active = selectedAccountId === acc.id && paymentMode !== 'Cash';
                          return (
                            <Pressable
                              key={acc.id}
                              onPress={() => {
                                accountManuallyPickedRef.current = true;
                                setSelectedAccountId(acc.id);
                                setPaymentMode(acc.kind === 'credit_card' ? 'Card' : 'UPI');
                              }}
                              style={[
                                styles.modeChip,
                                {
                                  flex: 0,
                                  paddingHorizontal: 14,
                                  backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                                  borderColor: active ? theme.mainComp : theme.border,
                                },
                              ]}
                            >
                              <Text
                                numberOfLines={1}
                                style={[
                                  styles.modeText,
                                  { color: active ? theme.mainCompText : theme.textPrimary },
                                ]}
                              >
                                {acc.name}
                                {acc.maskedId ? ` ••${acc.maskedId}` : ''}
                              </Text>
                            </Pressable>
                          );
                        })
                      ) : (
                        <Pressable
                          onPress={() => {
                            accountManuallyPickedRef.current = true;
                            setPaymentMode('UPI');
                            setSelectedAccountId(null);
                          }}
                          style={[
                            styles.modeChip,
                            {
                              flex: 0,
                              paddingHorizontal: 14,
                              backgroundColor: paymentMode !== 'Cash' ? theme.mainComp : theme.bgSubtle,
                              borderColor: paymentMode !== 'Cash' ? theme.mainComp : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.modeText,
                              { color: paymentMode !== 'Cash' ? theme.mainCompText : theme.textPrimary },
                            ]}
                          >
                            Bank
                          </Text>
                        </Pressable>
                      )}
                    </>
                  );
                })()}
              </ScrollView>
            </View>

            {/* Categories */}
            <View style={styles.field}>
              <View style={styles.catHeader}>
                <Text style={[styles.label, { color: theme.textSecondary }]}>Category</Text>
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenNewCategory();
                  }}
                >
                  <Text style={[styles.newCatLink, { color: theme.mainComp }]}>
                    + Create New
                  </Text>
                </Pressable>
              </View>
              <View style={styles.catGrid}>
                {categories.map((cat) => {
                  const active = cat.id === selectedCategoryId;
                  return (
                    <Pressable
                      key={cat.id}
                      onPress={() => setSelectedCategoryId(cat.id)}
                      style={[
                        styles.catChip,
                        {
                          backgroundColor: theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                          borderWidth: active ? 2 : 1,
                        },
                      ]}
                    >
                      <Text style={styles.catEmoji}>{cat.emoji}</Text>
                      <Text
                        numberOfLines={1}
                        style={[styles.catName, { color: theme.textPrimary }]}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Note & More Options */}
            <View style={styles.field}>
              <Text style={[styles.label, { color: theme.textSecondary }]}>Note</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="e.g. Evening Coffee"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.noteInput,
                  {
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
            </View>

            <Pressable
              onPress={() => setShowMore((v) => !v)}
              style={{ paddingVertical: 4 }}
            >
              <Text style={[styles.newCatLink, { color: theme.mainComp }]}>
                {showMore ? '▾ Hide date' : '▸ Date (Today / Yesterday)'}
              </Text>
            </Pressable>

            {showMore && (
              <View style={{ gap: 12 }}>
                <View style={styles.field}>
                  <Text style={[styles.label, { color: theme.textSecondary }]}>Date</Text>
                  <View style={styles.modeRow}>
                    {(['today', 'yesterday'] as const).map((dc) => {
                      const active = dateChoice === dc;
                      return (
                        <Pressable
                          key={dc}
                          onPress={() => setDateChoice(dc)}
                          style={[
                            styles.modeChip,
                            {
                              backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                              borderColor: active ? theme.mainComp : theme.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.modeText,
                              { color: active ? theme.mainCompText : theme.textPrimary },
                            ]}
                          >
                            {dc === 'today' ? 'Today' : 'Yesterday'}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            )}

            {error ? (
              <Text style={[styles.errorText, { color: theme.expense }]}>{error}</Text>
            ) : null}

            <Pressable
              onPress={handleSave}
              style={[styles.submitBtn, { backgroundColor: theme.mainComp }]}
            >
              <Text style={[styles.submitText, { color: theme.mainCompText }]}>
                Save Transaction
              </Text>
            </Pressable>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    padding: 20,
    maxHeight: '88%',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 16,
    fontWeight: '800',
  },
  closeBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  scrollBody: {
    gap: 14,
    paddingBottom: 10,
  },
  segmentWrap: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 14,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '800',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
  },
  amountInput: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 22,
    fontWeight: '800',
  },
  modeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modeChip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  modeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  catHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  newCatLink: {
    fontSize: 11,
    fontWeight: '800',
  },
  catGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  catChip: {
    width: '23%',
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 12,
    alignItems: 'center',
    gap: 4,
  },
  catEmoji: {
    fontSize: 18,
  },
  catName: {
    fontSize: 10,
    fontWeight: '700',
  },
  noteInput: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '500',
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 2,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '700',
    textAlign: 'center',
  },
  submitText: {
    fontSize: 14,
    fontWeight: '800',
  },
});
