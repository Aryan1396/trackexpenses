import React, { useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Account, AccountKind } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, fromPaise } from '../domain/money';
import { sanitizeAmountInput } from '../utils/format';

interface AccountsScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  accounts: Account[];
  onCreateAccount: (input: {
    workspaceId: number;
    name: string;
    kind: AccountKind;
    maskedId?: string;
    openingBalanceRupees?: number;
  }) => Promise<void>;
  onTransfer: (input: {
    workspaceId: number;
    fromAccountId: number;
    toAccountId: number;
    amountRupees: number;
    note?: string;
  }) => Promise<void>;
  onArchiveAccount: (accountId: number) => Promise<void>;
  onReconcileBalance?: (input: {
    workspaceId: number;
    accountId: number;
    actualBalanceRupees: number;
  }) => Promise<void>;
  onScanSmsAccounts?: () => Promise<number>;
  onBack: () => void;
}

const ACCOUNT_KINDS: Array<{ id: AccountKind; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { id: 'bank', label: 'Bank', icon: 'business-outline' },
  { id: 'cash', label: 'Cash', icon: 'cash-outline' },
  { id: 'savings', label: 'Savings', icon: 'wallet-outline' },
  { id: 'credit_card', label: 'Credit Card', icon: 'card-outline' },
  { id: 'wallet', label: 'Wallet', icon: 'phone-portrait-outline' },
];

export function AccountsScreen({
  theme,
  currency,
  workspaceId,
  accounts,
  onCreateAccount,
  onTransfer,
  onArchiveAccount,
  onReconcileBalance,
  onScanSmsAccounts,
  onBack,
}: AccountsScreenProps) {
  const [confirmArchiveAcc, setConfirmArchiveAcc] = useState<Account | null>(null);
  const [updateBalAcc, setUpdateBalAcc] = useState<Account | null>(null);
  const [updateBalText, setUpdateBalText] = useState('');
  const [scanMsg, setScanMsg] = useState('');

  const [addVisible, setAddVisible] = useState(false);
  const [transferVisible, setTransferVisible] = useState(false);

  const [accName, setAccName] = useState('');
  const [accKind, setAccKind] = useState<AccountKind>('bank');
  const [maskedId, setMaskedId] = useState('');
  const [openingText, setOpeningText] = useState('');

  const [fromId, setFromId] = useState<number>(accounts[0]?.id ?? 0);
  const [toId, setToId] = useState<number>(accounts[1]?.id ?? accounts[0]?.id ?? 0);
  const [transferAmt, setTransferAmt] = useState('');
  const [transferNote, setTransferNote] = useState('');
  const [transferErr, setTransferErr] = useState('');

  const totalNetPaise = accounts.reduce((acc, a) => acc + a.currentBalancePaise, 0);

  const handleAdd = async () => {
    if (!accName.trim()) return;
    await onCreateAccount({
      workspaceId,
      name: accName.trim(),
      kind: accKind,
      maskedId: maskedId.trim(),
      openingBalanceRupees: parseFloat(openingText) || 0,
    });
    setAccName('');
    setMaskedId('');
    setOpeningText('');
    setAddVisible(false);
  };

  const handleTransfer = async () => {
    const amt = parseFloat(transferAmt) || 0;
    if (amt <= 0) {
      setTransferErr('Enter an amount greater than 0.');
      return;
    }
    if (fromId === toId) {
      setTransferErr('Pick two different accounts.');
      return;
    }
    setTransferErr('');
    await onTransfer({
      workspaceId,
      fromAccountId: fromId,
      toAccountId: toId,
      amountRupees: amt,
      note: transferNote.trim() || 'Self transfer',
    });
    setTransferAmt('');
    setTransferNote('');
    setTransferVisible(false);
  };

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <Pressable
          onPress={onBack}
          style={[
            styles.backBtn,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>Back</Text>
        </Pressable>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Accounts</Text>
      </View>

      {/* Summary Hero */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
          NET CALCULATED BALANCE
        </Text>
        <Text style={[styles.heroAmount, { color: theme.heroText }]}>
          {formatPaise(totalNetPaise, currency)}
        </Text>
        <View style={styles.heroActions}>
          <Pressable
            onPress={() => setAddVisible(true)}
            style={[styles.heroBtn, { backgroundColor: theme.heroChip }]}
          >
            <Ionicons name="add" size={16} color={theme.heroText} />
            <Text style={[styles.heroBtnText, { color: theme.heroText }]}>
              Add Account
            </Text>
          </Pressable>
          {accounts.length >= 2 && (
            <Pressable
              onPress={() => {
                setFromId(accounts[0].id);
                setToId(accounts[1].id);
                setTransferErr('');
                setTransferVisible(true);
              }}
              style={[styles.heroBtn, { backgroundColor: theme.heroChip }]}
            >
              <Ionicons name="swap-horizontal" size={16} color={theme.heroText} />
              <Text style={[styles.heroBtnText, { color: theme.heroText }]}>
                Transfer
              </Text>
            </Pressable>
          )}
          {onScanSmsAccounts && (
            <Pressable
              onPress={async () => {
                const count = await onScanSmsAccounts();
                setScanMsg(
                  count > 0
                    ? `Updated ${count} account(s) from SMS.`
                    : 'No new bank SMS found.'
                );
              }}
              style={[styles.heroBtn, { backgroundColor: theme.heroChip }]}
            >
              <Ionicons name="scan-outline" size={16} color={theme.heroText} />
              <Text style={[styles.heroBtnText, { color: theme.heroText }]}>
                Scan SMS
              </Text>
            </Pressable>
          )}
        </View>
        {scanMsg ? (
          <Text style={[styles.accMeta, { color: theme.heroSub, marginTop: 6 }]}>
            {scanMsg}
          </Text>
        ) : null}
      </View>

      {/* Accounts List */}
      <View
        style={[
          styles.listCard,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {accounts.map((acc, idx) => {
          const icon =
            ACCOUNT_KINDS.find((k) => k.id === acc.kind)?.icon ?? 'wallet-outline';
          return (
            <View
              key={acc.id}
              style={[
                styles.accRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={[styles.iconBox, { backgroundColor: theme.bgSubtle }]}>
                <Ionicons name={icon} size={18} color={theme.mainComp} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.accName, { color: theme.textPrimary }]}>
                  {acc.name}
                </Text>
                <Text style={[styles.accMeta, { color: theme.textSecondary }]}>
                  {acc.kind.replace('_', ' ').toUpperCase()}
                  {acc.maskedId ? ` • •••• ${acc.maskedId}` : ''}
                </Text>
                <Text style={[styles.accMeta, { color: acc.balanceSource === 'sms_confirmed' ? theme.income : theme.textSecondary }]}>
                  {acc.balanceSource === 'sms_confirmed'
                    ? 'Updated via SMS'
                    : acc.balanceSource === 'manual'
                    ? 'Confirmed manually'
                    : 'Estimated'}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 4 }}>
                <Text
                  style={[
                    styles.accBal,
                    {
                      color:
                        acc.currentBalancePaise < 0
                          ? theme.expense
                          : theme.textPrimary,
                    },
                  ]}
                >
                  {formatPaise(acc.currentBalancePaise, currency)}
                </Text>
                {onReconcileBalance && (
                  <Pressable
                    onPress={() => {
                      setUpdateBalAcc(acc);
                      setUpdateBalText(String(fromPaise(acc.currentBalancePaise)));
                    }}
                  >
                    <Text style={{ fontSize: 11, fontFamily: FONTS.bold, color: theme.mainComp }}>
                      Update
                    </Text>
                  </Pressable>
                )}
              </View>
              {accounts.length > 1 && (
                <Pressable
                  onPress={() => setConfirmArchiveAcc(acc)}
                  hitSlop={8}
                  style={{ marginLeft: 8 }}
                >
                  <Ionicons name="archive-outline" size={16} color={theme.textSecondary} />
                </Pressable>
              )}
            </View>
          );
        })}
      </View>

      {/* Update Balance Modal */}
      <Modal
        visible={updateBalAcc !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setUpdateBalAcc(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Update {updateBalAcc?.name} Balance
            </Text>
            <Text style={[styles.accMeta, { color: theme.textSecondary }]}>
              Adjusts account balance directly without affecting your Income or Expenses.
            </Text>
            <TextInput
              value={updateBalText}
              onChangeText={(t) => setUpdateBalText(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Actual balance (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setUpdateBalAcc(null)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!updateBalAcc || !onReconcileBalance) return;
                  const val = parseFloat(updateBalText);
                  if (!Number.isFinite(val)) return;
                  await onReconcileBalance({
                    workspaceId,
                    accountId: updateBalAcc.id,
                    actualBalanceRupees: val,
                  });
                  setUpdateBalAcc(null);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Archive Confirmation Modal */}
      <Modal
        visible={confirmArchiveAcc !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmArchiveAcc(null)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Archive {confirmArchiveAcc?.name}?
            </Text>
            <Text style={[styles.accMeta, { color: theme.textSecondary }]}>
              {confirmArchiveAcc && confirmArchiveAcc.currentBalancePaise !== 0
                ? `Warning: This account still has a non-zero balance of ${formatPaise(
                    confirmArchiveAcc.currentBalancePaise,
                    currency
                  )}. Archiving hides it from active lists.`
                : 'Archiving hides this account from active lists while keeping past transaction history.'}
            </Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable
                onPress={() => setConfirmArchiveAcc(null)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!confirmArchiveAcc) return;
                  await onArchiveAccount(confirmArchiveAcc.id);
                  setConfirmArchiveAcc(null);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.expense, borderColor: theme.expense }]}
              >
                <Text style={[styles.modalBtnText, { color: '#FFFFFF' }]}>Archive</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Add Account Modal */}
      <Modal
        visible={addVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setAddVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add Account
            </Text>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kindRow}>
              {ACCOUNT_KINDS.map((k) => {
                const active = accKind === k.id;
                return (
                  <Pressable
                    key={k.id}
                    onPress={() => setAccKind(k.id)}
                    style={[
                      styles.kindChip,
                      {
                        backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                        borderColor: active ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.kindText,
                        { color: active ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {k.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <TextInput
              value={accName}
              onChangeText={setAccName}
              placeholder="Account name (e.g. HDFC Savings)"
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
            <TextInput
              value={maskedId}
              onChangeText={(t) => setMaskedId(t.replace(/[^0-9]/g, '').slice(0, 4))}
              keyboardType="numeric"
              placeholder="Last 4 digits (optional)"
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
            <TextInput
              value={openingText}
              onChangeText={(t) => setOpeningText(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Opening balance (${currency})`}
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

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setAddVisible(false)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleAdd}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Save
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Self Transfer Modal */}
      <Modal
        visible={transferVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTransferVisible(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Self Transfer
            </Text>
            <Text style={[styles.modalSub, { color: theme.textSecondary }]}>
              Moves money between accounts without counting as expense or income.
            </Text>

            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>FROM</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kindRow}>
              {accounts.map((a) => (
                <Pressable
                  key={`from-${a.id}`}
                  onPress={() => setFromId(a.id)}
                  style={[
                    styles.kindChip,
                    {
                      backgroundColor: fromId === a.id ? theme.mainComp : theme.bgSubtle,
                      borderColor: fromId === a.id ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.kindText,
                      { color: fromId === a.id ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {a.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={[styles.fieldLabel, { color: theme.textSecondary }]}>TO</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.kindRow}>
              {accounts.map((a) => (
                <Pressable
                  key={`to-${a.id}`}
                  onPress={() => setToId(a.id)}
                  style={[
                    styles.kindChip,
                    {
                      backgroundColor: toId === a.id ? theme.mainComp : theme.bgSubtle,
                      borderColor: toId === a.id ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.kindText,
                      { color: toId === a.id ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {a.name}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <TextInput
              value={transferAmt}
              onChangeText={(t) => {
                setTransferErr('');
                setTransferAmt(sanitizeAmountInput(t));
              }}
              keyboardType="numeric"
              placeholder={`Amount (${currency})`}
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
            <TextInput
              value={transferNote}
              onChangeText={setTransferNote}
              placeholder="Note (optional)"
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

            {transferErr ? (
              <Text style={[styles.errText, { color: theme.expense }]}>{transferErr}</Text>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setTransferVisible(false)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleTransfer}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.mainComp, borderColor: theme.mainComp },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Transfer
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  topHeader: { gap: 10 },
  backBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  backText: { fontSize: 13, fontFamily: FONTS.bold },
  pageTitle: { fontSize: 22, fontFamily: FONTS.extraBold },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 10,
  },
  heroLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  heroAmount: { fontSize: 32, fontFamily: FONTS.extraBold },
  heroActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  heroBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },
  heroBtnText: { fontSize: 13, fontFamily: FONTS.bold },
  listCard: {
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  accRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accName: { fontSize: 14, fontFamily: FONTS.bold },
  accMeta: { fontSize: 11, fontFamily: FONTS.medium },
  accBal: { fontSize: 15, fontFamily: FONTS.extraBold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 12,
  },
  modalTitle: { fontSize: 17, fontFamily: FONTS.extraBold },
  modalSub: { fontSize: 12, fontFamily: FONTS.medium },
  fieldLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.6,
  },
  kindRow: { gap: 8 },
  kindChip: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  kindText: { fontSize: 12, fontFamily: FONTS.bold },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  errText: { fontSize: 12, fontFamily: FONTS.semiBold },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 13, fontFamily: FONTS.bold },
});
