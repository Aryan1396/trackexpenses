import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Account, Category, EntryType, PaymentMode } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { fromPaise, parseStrictRupeesToPaise } from '../domain/money';

interface AddTransactionScreenProps {
  initialType: EntryType;
  categories: Category[];
  accounts?: Account[];
  theme: ThemePalette;
  currency: string;
  onCancel: () => void;
  onOpenNewCategory: () => void;
  onSave: (data: {
    amount: number;
    type: EntryType;
    categoryId: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
    note: string;
  }) => Promise<void>;
}

export function AddTransactionScreen({
  initialType,
  categories,
  accounts = [],
  theme,
  currency,
  onCancel,
  onOpenNewCategory,
  onSave,
}: AddTransactionScreenProps) {
  const [type, setType] = useState<EntryType>(initialType);
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('UPI');
  const activeAccounts = useMemo(() => accounts.filter((a) => !a.isArchived), [accounts]);
  const [accountId, setAccountId] = useState<number | null>(() => {
    const bank = activeAccounts.find((a) => a.kind === 'bank' || a.kind === 'savings');
    return bank?.id ?? activeAccounts[0]?.id ?? null;
  });
  const [categoryId, setCategoryId] = useState<number>(categories[0]?.id ?? 1);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const compatibleAccounts = useMemo(
    () =>
      activeAccounts.filter((a) =>
        paymentMode === 'Cash'
          ? a.kind === 'cash'
          : paymentMode === 'Card'
          ? a.kind === 'credit_card'
          : a.kind === 'bank' || a.kind === 'savings' || a.kind === 'current' || a.kind === 'wallet'
      ),
    [activeAccounts, paymentMode]
  );

  const handleModeChange = (mode: PaymentMode) => {
    setPaymentMode(mode);
    const matching = activeAccounts.filter((a) =>
      mode === 'Cash'
        ? a.kind === 'cash'
        : mode === 'Card'
        ? a.kind === 'credit_card'
        : a.kind === 'bank' || a.kind === 'savings' || a.kind === 'current' || a.kind === 'wallet'
    );
    if (!matching.some((a) => a.id === accountId)) {
      setAccountId(matching[0]?.id ?? null);
    }
  };

  const handleSave = async () => {
    if (saving) return;
    try {
      setError('');
      const paise = parseStrictRupeesToPaise(amount, 'Amount');
      if (paise <= 0) {
        setError('Enter an amount greater than 0.');
        return;
      }
      if (compatibleAccounts.length > 0 && !accountId) {
        setError(`Select a ${paymentMode} account.`);
        return;
      }
      setSaving(true);
      await onSave({
        amount: fromPaise(paise),
        type,
        categoryId,
        paymentMode,
        accountId,
        note: note.trim(),
      });
    } catch (e: any) {
      setError(e?.message || 'Could not save transaction.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: theme.textPrimary }]}>
          {type === 'expense' ? 'Add Expense' : 'Add Income'}
        </Text>
        <Pressable
          onPress={onCancel}
          style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>Back</Text>
        </Pressable>
      </View>

      <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        {/* Type Switcher */}
        <View style={[styles.segment, { backgroundColor: theme.bgSubtle }]}>
          {(['expense', 'income'] as EntryType[]).map((t) => {
            const active = type === t;
            return (
              <Pressable
                key={t}
                onPress={() => setType(t)}
                style={[styles.segBtn, active && { backgroundColor: theme.mainComp }]}
              >
                <Text
                  style={[
                    styles.segText,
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
          <Text style={[styles.label, { color: theme.textSecondary }]}>AMOUNT ({currency})</Text>
          <TextInput
            value={amount}
            onChangeText={(t) => {
              setAmount(t);
              setError('');
            }}
            keyboardType="numeric"
            autoFocus
            placeholder="0"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.amountInput,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
            ]}
          />
        </View>

        {/* Payment Mode */}
        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>PAYMENT METHOD</Text>
          <View style={styles.row}>
            {(['UPI', 'Cash', 'Card'] as PaymentMode[]).map((m) => {
              const active = paymentMode === m;
              return (
                <Pressable
                  key={m}
                  onPress={() => handleModeChange(m)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                      borderColor: active ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {m}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Account */}
        {compatibleAccounts.length > 0 && (
          <View style={styles.field}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>ACCOUNT</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {compatibleAccounts.map((acc) => {
                const active = accountId === acc.id;
                return (
                  <Pressable
                    key={acc.id}
                    onPress={() => setAccountId(acc.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                        borderColor: active ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.chipText,
                        { color: active ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {acc.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        )}

        {/* Category */}
        <View style={styles.field}>
          <View style={styles.headerRow}>
            <Text style={[styles.label, { color: theme.textSecondary }]}>CATEGORY</Text>
            <Pressable onPress={onOpenNewCategory}>
              <Text style={[styles.linkText, { color: theme.mainComp }]}>+ New Category</Text>
            </Pressable>
          </View>
          <View style={styles.catGrid}>
            {categories.map((c) => {
              const active = categoryId === c.id;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCategoryId(c.id)}
                  style={[
                    styles.chip,
                    {
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 6,
                      backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                      borderColor: active ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 14 }}>{c.emoji}</Text>
                  <Text
                    style={[
                      styles.chipText,
                      { color: active ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Note */}
        <View style={styles.field}>
          <Text style={[styles.label, { color: theme.textSecondary }]}>NOTE (OPTIONAL)</Text>
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="e.g. Groceries, Petrol, Salary"
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.input,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
            ]}
          />
        </View>

        {error ? <Text style={[styles.errorText, { color: theme.expense }]}>{error}</Text> : null}

        <Pressable
          onPress={handleSave}
          disabled={saving}
          style={[styles.saveBtn, { backgroundColor: theme.mainComp, opacity: saving ? 0.6 : 1 }]}
        >
          <Text style={[styles.saveBtnText, { color: theme.mainCompText }]}>
            {saving ? 'Saving...' : type === 'expense' ? 'Save Expense' : 'Save Income'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 22, fontFamily: FONTS.extraBold },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  backText: { fontSize: 12, fontFamily: FONTS.bold },
  card: { borderRadius: 24, borderWidth: 1, padding: 18, gap: 16 },
  segment: { flexDirection: 'row', borderRadius: 14, padding: 4, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
  segText: { fontSize: 13, fontFamily: FONTS.bold },
  field: { gap: 8 },
  label: { fontSize: 11, fontFamily: FONTS.extraBold, letterSpacing: 0.7 },
  amountInput: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 28,
    fontFamily: FONTS.extraBold,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  row: { flexDirection: 'row', gap: 8 },
  catGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 9 },
  chipText: { fontSize: 12, fontFamily: FONTS.bold },
  linkText: { fontSize: 12, fontFamily: FONTS.bold },
  errorText: { fontSize: 12, fontFamily: FONTS.bold },
  saveBtn: { borderRadius: 16, paddingVertical: 14, alignItems: 'center', marginTop: 4 },
  saveBtnText: { fontSize: 15, fontFamily: FONTS.extraBold },
});
