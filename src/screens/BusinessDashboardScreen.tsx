import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BusinessEntryDirection,
  BusinessParty,
  BusinessPartyEntry,
  BusinessPartyType,
  PaymentMode,
  Transaction,
} from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, toPaise } from '../domain/money';
import { buildPaymentReminderMessage, ReminderLanguage } from '../domain/reminders';
import { formatTime, sanitizeAmountInput, toDateKey } from '../utils/format';

interface BusinessDashboardScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  businessName: string;
  parties: BusinessParty[];
  transactions: Transaction[];
  onLoadPartyEntries: (partyId: number) => Promise<BusinessPartyEntry[]>;
  onAddParty: (input: {
    workspaceId: number;
    name: string;
    phone?: string;
    address?: string;
    partyType: BusinessPartyType;
  }) => Promise<BusinessParty>;
  onAddPartyEntry: (input: {
    workspaceId: number;
    partyId: number;
    direction: BusinessEntryDirection;
    amountRupees: number;
    paymentMode: PaymentMode;
    note?: string;
  }) => Promise<void>;
  onAddSale: () => void;
  onAddExpense: () => void;
  onOpenAccounts: () => void;
  onOpenCashbook?: () => void;
  onOpenTools?: () => void;
}

export function BusinessDashboardScreen({
  theme,
  currency,
  workspaceId,
  businessName,
  parties,
  transactions,
  onLoadPartyEntries,
  onAddParty,
  onAddPartyEntry,
  onAddSale,
  onAddExpense,
  onOpenAccounts,
  onOpenCashbook,
  onOpenTools,
}: BusinessDashboardScreenProps) {
  const [filter, setFilter] = useState<'all' | 'customer' | 'supplier'>('all');
  const [search, setSearch] = useState('');
  const [selectedPartyId, setSelectedPartyId] = useState<number | null>(null);
  const [entries, setEntries] = useState<BusinessPartyEntry[]>([]);

  const [addModal, setAddModal] = useState(false);
  const [partyName, setPartyName] = useState('');
  const [partyPhone, setPartyPhone] = useState('');
  const [partyType, setPartyType] = useState<BusinessPartyType>('customer');

  const [entryModal, setEntryModal] = useState<BusinessEntryDirection | null>(null);
  const [entryAmt, setEntryAmt] = useState('');
  const [entryMode, setEntryMode] = useState<PaymentMode>('Cash');
  const [entryNote, setEntryNote] = useState('');

  const [reminderLang, setReminderLang] = useState<ReminderLanguage>('en');
  const [reminderModal, setReminderModal] = useState(false);
  const [reminderText, setReminderText] = useState('');

  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const { todaySalesPaise, todayExpensePaise } = useMemo(() => {
    let sales = 0;
    let exp = 0;
    for (const t of transactions) {
      if (t.date !== todayKey) continue;
      const p = t.amountPaise ?? toPaise(t.amount);
      if (t.type === 'income') sales += p;
      else exp += p;
    }
    return { todaySalesPaise: sales, todayExpensePaise: exp };
  }, [transactions, todayKey]);

  const { totalReceivePaise, totalPayPaise } = useMemo(() => {
    let rec = 0;
    let pay = 0;
    for (const p of parties) {
      if (p.netBalancePaise > 0) rec += p.netBalancePaise;
      else if (p.netBalancePaise < 0) pay += Math.abs(p.netBalancePaise);
    }
    return { totalReceivePaise: rec, totalPayPaise: pay };
  }, [parties]);

  const filteredParties = useMemo(() => {
    const q = search.trim().toLowerCase();
    return parties.filter((p) => {
      if (filter === 'customer' && p.partyType === 'supplier') return false;
      if (filter === 'supplier' && p.partyType === 'customer') return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.phone.includes(q)) return false;
      return true;
    });
  }, [parties, filter, search]);

  const selectedParty = useMemo(
    () => parties.find((p) => p.id === selectedPartyId) ?? null,
    [parties, selectedPartyId]
  );

  const openParty = async (party: BusinessParty) => {
    setSelectedPartyId(party.id);
    const list = await onLoadPartyEntries(party.id);
    setEntries(list);
  };

  const openReminder = (lang: ReminderLanguage) => {
    if (!selectedParty) return;
    setReminderLang(lang);
    setReminderText(
      buildPaymentReminderMessage({
        language: lang,
        partyName: selectedParty.name,
        amountFormatted: formatPaise(Math.abs(selectedParty.netBalancePaise), currency),
        businessName,
      })
    );
    setReminderModal(true);
  };

  if (selectedParty) {
    const bal = selectedParty.netBalancePaise;
    return (
      <View style={styles.container}>
        <View style={styles.topHeader}>
          <Pressable
            onPress={() => setSelectedPartyId(null)}
            style={[
              styles.backBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
            <Text style={[styles.backText, { color: theme.textPrimary }]}>
              {businessName}
            </Text>
          </Pressable>
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
                {selectedParty.name}
              </Text>
              {selectedParty.phone ? (
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {selectedParty.phone}
                </Text>
              ) : null}
            </View>
            {bal > 0 && (
              <Pressable
                onPress={() => openReminder(reminderLang)}
                style={[
                  styles.shareBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Ionicons name="logo-whatsapp" size={16} color={theme.income} />
                <Text style={[styles.backText, { color: theme.mainComp }]}>
                  Remind
                </Text>
              </Pressable>
            )}
          </View>
        </View>

        <View
          style={[
            styles.heroCard,
            { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
          ]}
        >
          <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
            {bal > 0 ? 'YOU WILL RECEIVE' : bal < 0 ? 'YOU WILL PAY' : 'SETTLED'}
          </Text>
          <Text style={[styles.heroAmount, { color: theme.heroText }]}>
            {formatPaise(Math.abs(bal), currency)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {selectedParty.partyType !== 'supplier' && (
            <>
              <Pressable
                onPress={() => setEntryModal('give_credit')}
                style={[
                  styles.dirBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dirBtnText, { color: theme.expense }]}>
                  Give Credit
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEntryModal('receive_payment')}
                style={[
                  styles.dirBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dirBtnText, { color: theme.income }]}>
                  Receive Payment
                </Text>
              </Pressable>
            </>
          )}
          {selectedParty.partyType !== 'customer' && (
            <>
              <Pressable
                onPress={() => setEntryModal('supplier_purchase')}
                style={[
                  styles.dirBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dirBtnText, { color: theme.expense }]}>
                  Purchase
                </Text>
              </Pressable>
              <Pressable
                onPress={() => setEntryModal('pay_supplier')}
                style={[
                  styles.dirBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.dirBtnText, { color: theme.income }]}>
                  Pay
                </Text>
              </Pressable>
            </>
          )}
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Party Ledger ({entries.length})
          </Text>
          {entries.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No ledger entries yet.
            </Text>
          ) : (
            entries.map((e, idx) => {
              const isCredit =
                e.direction === 'give_credit' || e.direction === 'supplier_purchase';
              const label =
                e.direction === 'give_credit'
                  ? 'Udhaar given'
                  : e.direction === 'receive_payment'
                  ? 'Payment received'
                  : e.direction === 'supplier_purchase'
                  ? 'Supplier purchase'
                  : 'Paid supplier';
              return (
                <View
                  key={e.id}
                  style={[
                    styles.itemRow,
                    idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                      {e.note || label}
                    </Text>
                    <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                      {label} • {e.paymentMode} • {e.date}
                      {formatTime(e.createdAt) ? ` • ${formatTime(e.createdAt)}` : ''}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.itemAmt,
                      { color: isCredit ? theme.expense : theme.income },
                    ]}
                  >
                    {formatPaise(e.amountPaise, currency)}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        {/* Entry Modal */}
        <Modal
          visible={entryModal !== null}
          transparent
          animationType="fade"
          onRequestClose={() => setEntryModal(null)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                {entryModal === 'give_credit'
                  ? `Give Credit to ${selectedParty.name}`
                  : entryModal === 'receive_payment'
                  ? `Receive from ${selectedParty.name}`
                  : entryModal === 'supplier_purchase'
                  ? `Purchase from ${selectedParty.name}`
                  : `Pay ${selectedParty.name}`}
              </Text>
              <TextInput
                value={entryAmt}
                onChangeText={(t) => setEntryAmt(sanitizeAmountInput(t))}
                keyboardType="numeric"
                autoFocus
                placeholder={`Amount (${currency})`}
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(['Cash', 'UPI', 'Card'] as PaymentMode[]).map((m) => (
                  <Pressable
                    key={m}
                    onPress={() => setEntryMode(m)}
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: entryMode === m ? theme.mainComp : theme.bgSubtle,
                        borderColor: entryMode === m ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        { color: entryMode === m ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {m}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={entryNote}
                onChangeText={setEntryNote}
                placeholder="Item / bill note (optional)"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setEntryModal(null)}
                  style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const amt = parseFloat(entryAmt) || 0;
                    if (amt <= 0 || !entryModal) return;
                    await onAddPartyEntry({
                      workspaceId,
                      partyId: selectedParty.id,
                      direction: entryModal,
                      amountRupees: amt,
                      paymentMode: entryMode,
                      note: entryNote.trim(),
                    });
                    const list = await onLoadPartyEntries(selectedParty.id);
                    setEntries(list);
                    setEntryAmt('');
                    setEntryNote('');
                    setEntryModal(null);
                  }}
                  style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* Multilingual Reminder Modal */}
        <Modal
          visible={reminderModal}
          transparent
          animationType="fade"
          onRequestClose={() => setReminderModal(false)}
        >
          <View style={styles.modalBackdrop}>
            <View
              style={[
                styles.modalCard,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Payment Reminder
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(
                  [
                    { id: 'en', label: 'English' },
                    { id: 'gu', label: 'ગુજરાતી' },
                    { id: 'hi', label: 'हिन्दी' },
                  ] as Array<{ id: ReminderLanguage; label: string }>
                ).map((l) => (
                  <Pressable
                    key={l.id}
                    onPress={() => openReminder(l.id)}
                    style={[
                      styles.modeChip,
                      {
                        backgroundColor: reminderLang === l.id ? theme.mainComp : theme.bgSubtle,
                        borderColor: reminderLang === l.id ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        { color: reminderLang === l.id ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {l.label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={reminderText}
                onChangeText={setReminderText}
                multiline
                style={[
                  styles.input,
                  {
                    minHeight: 90,
                    textAlignVertical: 'top',
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    color: theme.textPrimary,
                  },
                ]}
              />
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setReminderModal(false)}
                  style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    await Share.share({ message: reminderText }).catch(() => {});
                    setReminderModal(false);
                  }}
                  style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Share</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.rowBetween}>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
          {businessName}
        </Text>
        <Pressable
          onPress={() => setAddModal(true)}
          style={[styles.addBtn, { backgroundColor: theme.mainComp }]}
        >
          <Ionicons name="person-add-outline" size={14} color={theme.mainCompText} />
          <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
            Add Party
          </Text>
        </Pressable>
      </View>

      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.allocLbl, { color: theme.heroSub }]}>
              You will receive
            </Text>
            <Text style={[styles.allocVal, { color: '#8EE2B7' }]}>
              {formatPaise(totalReceivePaise, currency)}
            </Text>
          </View>
          <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.allocLbl, { color: theme.heroSub }]}>
              You will pay
            </Text>
            <Text style={[styles.allocVal, { color: '#FFA6A8' }]}>
              {formatPaise(totalPayPaise, currency)}
            </Text>
          </View>
        </View>
        <Text style={[styles.itemSub, { color: theme.heroSub, marginTop: 4 }]}>
          Today&apos;s Sales: {formatPaise(todaySalesPaise, currency)} • Expenses:{' '}
          {formatPaise(todayExpensePaise, currency)}
        </Text>
      </View>

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Pressable
          onPress={onAddSale}
          style={[styles.dirBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Text style={[styles.dirBtnText, { color: theme.income }]}>+ Add Sale</Text>
        </Pressable>
        <Pressable
          onPress={onAddExpense}
          style={[styles.dirBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Text style={[styles.dirBtnText, { color: theme.expense }]}>+ Add Expense</Text>
        </Pressable>
        <Pressable
          onPress={onOpenAccounts}
          style={[styles.dirBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Text style={[styles.dirBtnText, { color: theme.mainComp }]}>Accounts</Text>
        </Pressable>
        {onOpenCashbook && (
          <Pressable
            onPress={onOpenCashbook}
            style={[styles.dirBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Text style={[styles.dirBtnText, { color: theme.mainComp }]}>Cashbook</Text>
          </Pressable>
        )}
        {onOpenTools && (
          <Pressable
            onPress={onOpenTools}
            style={[styles.dirBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Text style={[styles.dirBtnText, { color: theme.mainComp }]}>Tools</Text>
          </Pressable>
        )}
      </View>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search customers or suppliers..."
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
        ]}
      />

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['all', 'customer', 'supplier'] as const).map((f) => (
          <Pressable
            key={f}
            onPress={() => setFilter(f)}
            style={[
              styles.modeChip,
              {
                backgroundColor: filter === f ? theme.mainComp : theme.bgCard,
                borderColor: filter === f ? theme.mainComp : theme.border,
              },
            ]}
          >
            <Text
              style={[
                styles.modeText,
                { color: filter === f ? theme.mainCompText : theme.textPrimary },
              ]}
            >
              {f === 'all' ? 'All Parties' : f === 'customer' ? 'Customers' : 'Suppliers'}
            </Text>
          </Pressable>
        ))}
      </View>

      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {filteredParties.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No customers or suppliers yet. Tap &quot;Add Party&quot; to start recording udhaar.
          </Text>
        ) : (
          filteredParties.map((p, idx) => (
            <Pressable
              key={p.id}
              onPress={() => openParty(p)}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {p.name}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {p.partyType.toUpperCase()}
                  {p.phone ? ` • ${p.phone}` : ''}
                </Text>
              </View>
              <Text
                style={[
                  styles.itemAmt,
                  {
                    color:
                      p.netBalancePaise > 0
                        ? theme.income
                        : p.netBalancePaise < 0
                        ? theme.expense
                        : theme.textSecondary,
                  },
                ]}
              >
                {formatPaise(Math.abs(p.netBalancePaise), currency)}
              </Text>
            </Pressable>
          ))
        )}
      </View>

      {/* Add Party Modal */}
      <Modal
        visible={addModal}
        transparent
        animationType="fade"
        onRequestClose={() => setAddModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add Customer / Supplier
            </Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['customer', 'supplier', 'both'] as BusinessPartyType[]).map((pt) => (
                <Pressable
                  key={pt}
                  onPress={() => setPartyType(pt)}
                  style={[
                    styles.modeChip,
                    {
                      backgroundColor: partyType === pt ? theme.mainComp : theme.bgSubtle,
                      borderColor: partyType === pt ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      { color: partyType === pt ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {pt === 'customer' ? 'Customer' : pt === 'supplier' ? 'Supplier' : 'Both'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={partyName}
              onChangeText={setPartyName}
              autoFocus
              placeholder="Party name (e.g. Rahul Patel)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={partyPhone}
              onChangeText={setPartyPhone}
              keyboardType="phone-pad"
              placeholder="Phone number (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setAddModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!partyName.trim()) return;
                  const created = await onAddParty({
                    workspaceId,
                    name: partyName.trim(),
                    phone: partyPhone.trim(),
                    partyType,
                  });
                  setPartyName('');
                  setPartyPhone('');
                  setAddModal(false);
                  openParty(created);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Add</Text>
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  addBtnText: { fontSize: 12, fontFamily: FONTS.bold },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  heroLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  heroAmount: { fontSize: 30, fontFamily: FONTS.extraBold },
  allocBox: {
    flex: 1,
    borderRadius: 14,
    padding: 12,
    gap: 4,
  },
  allocLbl: { fontSize: 12, fontFamily: FONTS.medium },
  allocVal: { fontSize: 20, fontFamily: FONTS.extraBold },
  dirBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
  },
  dirBtnText: { fontSize: 11, fontFamily: FONTS.extraBold },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontFamily: FONTS.extraBold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  itemTitle: { fontSize: 14, fontFamily: FONTS.bold },
  itemSub: { fontSize: 12, fontFamily: FONTS.medium },
  itemAmt: { fontSize: 15, fontFamily: FONTS.extraBold },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  modeChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: 'center',
  },
  modeText: { fontSize: 12, fontFamily: FONTS.bold },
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
