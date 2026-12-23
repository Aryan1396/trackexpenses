import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Account, Category, KhataDirection, KhataEntry, KhataPerson, PaymentMode, SplitGroup } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, toPaise } from '../domain/money';
import { calculateSplitBreakdown, SplitMethod } from '../domain/splitting';
import { formatTime, sanitizeAmountInput } from '../utils/format';

interface KhataScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  people: KhataPerson[];
  groups?: SplitGroup[];
  categories?: Category[];
  accounts?: Account[];
  onLoadEntries: (personId: number) => Promise<KhataEntry[]>;
  onAddPerson: (input: { workspaceId: number; name: string; phone?: string }) => Promise<KhataPerson>;
  onAddEntry: (input: {
    workspaceId: number;
    personId: number;
    direction: KhataDirection;
    amountRupees: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
    note?: string;
  }) => Promise<void>;
  onCreateGroup?: (input: { workspaceId: number; name: string; groupType?: string }) => Promise<SplitGroup>;
  onRecordSplit?: (input: {
    workspaceId: number;
    groupId?: number | null;
    title: string;
    totalRupees: number;
    method: SplitMethod;
    includeYou: boolean;
    yourValue?: number;
    participants: Array<{ personId: number; name: string; value?: number }>;
    categoryId: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
  }) => Promise<void>;
  onBack: () => void;
}

export function KhataScreen({
  theme,
  currency,
  workspaceId,
  people,
  groups = [],
  categories = [],
  accounts = [],
  onLoadEntries,
  onAddPerson,
  onAddEntry,
  onCreateGroup,
  onRecordSplit,
  onBack,
}: KhataScreenProps) {
  const [filter, setFilter] = useState<'all' | 'active' | 'settled'>('all');
  const [search, setSearch] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [entries, setEntries] = useState<KhataEntry[]>([]);

  const [splitModal, setSplitModal] = useState(false);
  const [splitTitle, setSplitTitle] = useState('');
  const [splitAmt, setSplitAmt] = useState('');
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [splitSelectedIds, setSplitSelectedIds] = useState<number[]>([]);
  const [splitValues, setSplitValues] = useState<Record<string, string>>({});
  const [splitError, setSplitError] = useState('');
  const [splitIncludeYou, setSplitIncludeYou] = useState(true);
  const [splitMode, setSplitMode] = useState<PaymentMode>('UPI');
  const [splitAccountId, setSplitAccountId] = useState<number | null>(
    (accounts.find((a) => a.kind === 'bank') ?? accounts[0])?.id ?? null
  );
  const [splitCategoryId, setSplitCategoryId] = useState<number>(categories[0]?.id ?? 1);
  const [splitGroupId, setSplitGroupId] = useState<number | null>(groups[0]?.id ?? null);
  const [groupModal, setGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');

  const [addPersonModal, setAddPersonModal] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');

  const [entryModal, setEntryModal] = useState<KhataDirection | null>(null);
  const [entryAmt, setEntryAmt] = useState('');
  const [entryMode, setEntryMode] = useState<PaymentMode>('UPI');
  const [entryAccountId, setEntryAccountId] = useState<number | null>(
    (accounts.find((a) => a.kind === 'bank') ?? accounts[0])?.id ?? null
  );
  const [entryNote, setEntryNote] = useState('');

  const selectedPerson = useMemo(
    () => people.find((p) => p.id === selectedPersonId) ?? null,
    [people, selectedPersonId]
  );

  const { totalReceivePaise, totalPayPaise } = useMemo(() => {
    let rec = 0;
    let pay = 0;
    for (const p of people) {
      if (p.netBalancePaise > 0) rec += p.netBalancePaise;
      else if (p.netBalancePaise < 0) pay += Math.abs(p.netBalancePaise);
    }
    return { totalReceivePaise: rec, totalPayPaise: pay };
  }, [people]);

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    return people.filter((p) => {
      if (filter === 'active' && p.netBalancePaise === 0) return false;
      if (filter === 'settled' && p.netBalancePaise !== 0) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.phone.includes(q)) return false;
      return true;
    });
  }, [people, filter, search]);

  const openPerson = async (person: KhataPerson) => {
    setSelectedPersonId(person.id);
    const list = await onLoadEntries(person.id);
    setEntries(list);
  };

  const handleSaveEntry = async () => {
    if (!selectedPerson || !entryModal) return;
    const amt = parseFloat(entryAmt) || 0;
    if (amt <= 0) return;
    await onAddEntry({
      workspaceId,
      personId: selectedPerson.id,
      direction: entryModal,
      amountRupees: amt,
      paymentMode: entryMode,
      accountId: entryAccountId,
      note: entryNote.trim(),
    });
    const list = await onLoadEntries(selectedPerson.id);
    setEntries(list);
    setEntryAmt('');
    setEntryNote('');
    setEntryModal(null);
  };

  const shareStatement = async () => {
    if (!selectedPerson) return;
    const bal = selectedPerson.netBalancePaise;
    const msg =
      bal > 0
        ? `Hello ${selectedPerson.name}, ${formatPaise(bal, currency)} is pending to receive. Please settle when convenient. - TrackExpenses`
        : bal < 0
        ? `Hello ${selectedPerson.name}, I need to pay you ${formatPaise(Math.abs(bal), currency)}. - TrackExpenses`
        : `Hello ${selectedPerson.name}, our Khata balance is settled (${currency}0).`;
    await Share.share({ message: msg }).catch(() => {});
  };

  if (selectedPerson) {
    const bal = selectedPerson.netBalancePaise;
    return (
      <View style={styles.container}>
        <View style={styles.topHeader}>
          <Pressable
            onPress={() => setSelectedPersonId(null)}
            style={[
              styles.backBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
            <Text style={[styles.backText, { color: theme.textPrimary }]}>
              Khata
            </Text>
          </Pressable>
          <View style={styles.rowBetween}>
            <View>
              <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
                {selectedPerson.name}
              </Text>
              {selectedPerson.phone ? (
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {selectedPerson.phone}
                </Text>
              ) : null}
            </View>
            <Pressable
              onPress={shareStatement}
              style={[
                styles.shareBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="share-social-outline" size={16} color={theme.mainComp} />
              <Text style={[styles.backText, { color: theme.mainComp }]}>Remind</Text>
            </Pressable>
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
          {(
            [
              { dir: 'you_gave', label: 'You gave', color: theme.expense },
              { dir: 'you_received', label: 'Received', color: theme.income },
              { dir: 'you_borrowed', label: 'Borrowed', color: theme.expense },
              { dir: 'you_repaid', label: 'Repaid', color: theme.income },
            ] as Array<{ dir: KhataDirection; label: string; color: string }>
          ).map((b) => (
            <Pressable
              key={b.dir}
              onPress={() => setEntryModal(b.dir)}
              style={[
                styles.dirBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Text style={[styles.dirBtnText, { color: b.color }]}>{b.label}</Text>
            </Pressable>
          ))}
        </View>

        <View
          style={[
            styles.card,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Ledger History ({entries.length})
          </Text>
          {entries.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
              No entries yet. Tap "You gave" or "Received" above to record.
            </Text>
          ) : (
            entries.map((e, idx) => {
              const positiveForYou =
                e.direction === 'you_gave' || e.direction === 'you_repaid';
              const label =
                e.direction === 'you_gave'
                  ? 'You gave'
                  : e.direction === 'you_received'
                  ? 'You received'
                  : e.direction === 'you_borrowed'
                  ? 'You borrowed'
                  : 'You repaid';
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
                      { color: positiveForYou ? theme.income : theme.expense },
                    ]}
                  >
                    {formatPaise(e.amountPaise, currency)}
                  </Text>
                </View>
              );
            })
          )}
        </View>

        {/* Add Khata Entry Modal */}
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
                {entryModal === 'you_gave'
                  ? `You gave to ${selectedPerson.name}`
                  : entryModal === 'you_received'
                  ? `Received from ${selectedPerson.name}`
                  : entryModal === 'you_borrowed'
                  ? `Borrowed from ${selectedPerson.name}`
                  : `Repaid to ${selectedPerson.name}`}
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
              {accounts.length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {accounts.map((acc) => {
                    const active = entryAccountId === acc.id;
                    return (
                      <Pressable
                        key={`ea-${acc.id}`}
                        onPress={() => {
                          setEntryAccountId(acc.id);
                          setEntryMode(
                            acc.kind === 'cash' ? 'Cash' : acc.kind === 'credit_card' ? 'Card' : 'UPI'
                          );
                        }}
                        style={[
                          styles.modeChip,
                          {
                            flex: 0,
                            paddingHorizontal: 10,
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
                          {acc.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              ) : (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  {(['UPI', 'Cash', 'Card'] as PaymentMode[]).map((m) => (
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
              )}
              <TextInput
                value={entryNote}
                onChangeText={setEntryNote}
                placeholder="Note (optional)"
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
                  onPress={handleSaveEntry}
                  style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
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
      <View style={styles.topHeader}>
        <Pressable
          onPress={onBack}
          style={[
            styles.backBtn,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
          <Text style={[styles.backText, { color: theme.textPrimary }]}>Home</Text>
        </Pressable>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>My Khata</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {people.length > 0 && onRecordSplit && (
              <Pressable
                onPress={() => {
                  setSplitSelectedIds([]);
                  setSplitMethod('equal');
                  setSplitValues({});
                  setSplitError('');
                  setSplitTitle('');
                  setSplitAmt('');
                  setSplitModal(true);
                }}
                style={[
                  styles.shareBtn,
                  { backgroundColor: theme.bgCard, borderColor: theme.border },
                ]}
              >
                <Ionicons name="git-branch-outline" size={14} color={theme.mainComp} />
                <Text style={[styles.addBtnText, { color: theme.mainComp }]}>
                  Split Bill
                </Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => setAddPersonModal(true)}
              style={[
                styles.addBtn,
                { backgroundColor: theme.mainComp },
              ]}
            >
              <Ionicons name="person-add-outline" size={14} color={theme.mainCompText} />
              <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
                Add Person
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Summary Hero */}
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
      </View>

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder="Search friends or phone..."
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
        ]}
      />

      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['all', 'active', 'settled'] as const).map((f) => (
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
              {f === 'all' ? 'All' : f === 'active' ? 'Outstanding' : 'Settled'}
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
        {filteredPeople.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No people yet. Tap "Add Person" to track money lent or borrowed.
          </Text>
        ) : (
          filteredPeople.map((p, idx) => (
            <Pressable
              key={p.id}
              onPress={() => openPerson(p)}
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
                  {p.netBalancePaise > 0
                    ? 'You will receive'
                    : p.netBalancePaise < 0
                    ? 'You will pay'
                    : 'Settled'}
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

      {/* Add Person Modal */}
      <Modal
        visible={addPersonModal}
        transparent
        animationType="fade"
        onRequestClose={() => setAddPersonModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add Person to Khata
            </Text>
            <TextInput
              value={personName}
              onChangeText={setPersonName}
              autoFocus
              placeholder="Name (e.g. Rahul Patel)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={personPhone}
              onChangeText={setPersonPhone}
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
                onPress={() => setAddPersonModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!personName.trim()) return;
                  const created = await onAddPerson({
                    workspaceId,
                    name: personName.trim(),
                    phone: personPhone.trim(),
                  });
                  setPersonName('');
                  setPersonPhone('');
                  setAddPersonModal(false);
                  openPerson(created);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Add</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Split Bill Modal */}
      <Modal
        visible={splitModal}
        transparent
        animationType="fade"
        onRequestClose={() => setSplitModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Split Expense
              </Text>
              {onCreateGroup && (
                <Pressable onPress={() => setGroupModal(true)}>
                  <Text style={[styles.backText, { color: theme.mainComp }]}>
                    + New Group
                  </Text>
                </Pressable>
              )}
            </View>

            <ScrollView
              style={{ maxHeight: 420 }}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ gap: 10, paddingBottom: 4 }}
            >
            <TextInput
              value={splitTitle}
              onChangeText={setSplitTitle}
              placeholder="Title (e.g. Dinner, Trip)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={splitAmt}
              onChangeText={(t) => setSplitAmt(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Total paid by you (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />

            {groups.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                <Pressable
                  onPress={() => setSplitGroupId(null)}
                  style={[
                    styles.modeChip,
                    {
                      flex: 0,
                      paddingHorizontal: 10,
                      backgroundColor: splitGroupId === null ? theme.mainComp : theme.bgSubtle,
                      borderColor: splitGroupId === null ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.modeText, { color: splitGroupId === null ? theme.mainCompText : theme.textPrimary }]}>
                    No Group
                  </Text>
                </Pressable>
                {groups.map((g) => {
                  const active = splitGroupId === g.id;
                  return (
                    <Pressable
                      key={`sg-${g.id}`}
                      onPress={() => setSplitGroupId(g.id)}
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 10,
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {g.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            {accounts.length > 0 ? (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {accounts.map((acc) => {
                  const active = splitAccountId === acc.id;
                  return (
                    <Pressable
                      key={`sa-${acc.id}`}
                      onPress={() => {
                        setSplitAccountId(acc.id);
                        setSplitMode(
                          acc.kind === 'cash' ? 'Cash' : acc.kind === 'credit_card' ? 'Card' : 'UPI'
                        );
                      }}
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 10,
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {acc.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            ) : (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {(['UPI', 'Cash', 'Card'] as PaymentMode[]).map((m) => {
                  const active = splitMode === m;
                  return (
                    <Pressable
                      key={`sm-${m}`}
                      onPress={() => setSplitMode(m)}
                      style={[
                        styles.modeChip,
                        {
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {m}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {categories.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {categories.map((c) => {
                  const active = splitCategoryId === c.id;
                  return (
                    <Pressable
                      key={`sc-${c.id}`}
                      onPress={() => setSplitCategoryId(c.id)}
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 10,
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {c.emoji} {c.name}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}

            <Pressable
              onPress={() => setSplitIncludeYou((v) => !v)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
            >
              <Ionicons
                name={splitIncludeYou ? 'checkbox' : 'square-outline'}
                size={18}
                color={splitIncludeYou ? theme.mainComp : theme.textSecondary}
              />
              <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
                Include yourself in split
              </Text>
            </Pressable>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {people.map((p) => {
                const selected = splitSelectedIds.includes(p.id);
                return (
                  <Pressable
                    key={`split-${p.id}`}
                    onPress={() =>
                      setSplitSelectedIds((prev) =>
                        selected ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                      )
                    }
                    style={[
                      styles.modeChip,
                      {
                        flex: 0,
                        paddingHorizontal: 10,
                        backgroundColor: selected ? theme.mainComp : theme.bgSubtle,
                        borderColor: selected ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.modeText,
                        { color: selected ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {p.name}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  { id: 'equal', label: 'Equal' },
                  { id: 'exact', label: 'Exact ₹' },
                  { id: 'percentage', label: '%' },
                  { id: 'shares', label: 'Shares' },
                ] as Array<{ id: SplitMethod; label: string }>
              ).map((m) => (
                <Pressable
                  key={m.id}
                  onPress={() => {
                    setSplitError('');
                    setSplitMethod(m.id);
                  }}
                  style={[
                    styles.modeChip,
                    {
                      backgroundColor: splitMethod === m.id ? theme.mainComp : theme.bgSubtle,
                      borderColor: splitMethod === m.id ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.modeText,
                      { color: splitMethod === m.id ? theme.mainCompText : theme.textPrimary },
                    ]}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {splitMethod !== 'equal' && (
              <View style={{ gap: 6 }}>
                {splitIncludeYou && (
                  <View style={styles.rowBetween}>
                    <Text style={[styles.itemSub, { color: theme.textPrimary }]}>You</Text>
                    <TextInput
                      value={splitValues.you ?? ''}
                      onChangeText={(t) => {
                        setSplitError('');
                        setSplitValues((prev) => ({ ...prev, you: sanitizeAmountInput(t) }));
                      }}
                      keyboardType="numeric"
                      placeholder={splitMethod === 'percentage' ? '%' : splitMethod === 'shares' ? 'Shares' : currency}
                      placeholderTextColor={theme.textSecondary}
                      style={[
                        styles.input,
                        { width: 110, paddingVertical: 6, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                      ]}
                    />
                  </View>
                )}
                {people
                  .filter((p) => splitSelectedIds.includes(p.id))
                  .map((p) => {
                    const key = `person:${p.id}`;
                    return (
                      <View key={`val-${p.id}`} style={styles.rowBetween}>
                        <Text style={[styles.itemSub, { color: theme.textPrimary }]}>{p.name}</Text>
                        <TextInput
                          value={splitValues[key] ?? ''}
                          onChangeText={(t) => {
                            setSplitError('');
                            setSplitValues((prev) => ({ ...prev, [key]: sanitizeAmountInput(t) }));
                          }}
                          keyboardType="numeric"
                          placeholder={splitMethod === 'percentage' ? '%' : splitMethod === 'shares' ? 'Shares' : currency}
                          placeholderTextColor={theme.textSecondary}
                          style={[
                            styles.input,
                            { width: 110, paddingVertical: 6, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                          ]}
                        />
                      </View>
                    );
                  })}
              </View>
            )}

            {(() => {
              const totalPaise = toPaise(parseFloat(splitAmt) || 0);
              const selectedPeople = people.filter((p) => splitSelectedIds.includes(p.id));
              if (totalPaise <= 0 || selectedPeople.length === 0) return null;
              const toVal = (raw: string | undefined) => {
                const n = parseFloat(raw ?? '') || 0;
                return splitMethod === 'exact' ? toPaise(n) : n;
              };
              try {
                const preview = calculateSplitBreakdown({
                  totalPaise,
                  method: splitMethod,
                  participants: [
                    ...(splitIncludeYou
                      ? [{ participantId: 'you', name: 'You', isYou: true, value: toVal(splitValues.you) }]
                      : []),
                    ...selectedPeople.map((p) => ({
                      participantId: `person:${p.id}`,
                      name: p.name,
                      isYou: false,
                      value: toVal(splitValues[`person:${p.id}`]),
                    })),
                  ],
                });
                return (
                  <Text style={[styles.itemSub, { color: theme.income }]}>
                    Your expense: {formatPaise(preview.yourExpensePaise, currency)} • You will receive:{' '}
                    {formatPaise(preview.totalReceivablePaise, currency)}
                  </Text>
                );
              } catch (err: any) {
                return (
                  <Text style={[styles.itemSub, { color: theme.expense }]}>
                    {err?.message || 'Check split values.'}
                  </Text>
                );
              }
            })()}

            {splitError ? (
              <Text style={[styles.itemSub, { color: theme.expense }]}>{splitError}</Text>
            ) : null}
            </ScrollView>

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setSplitModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const totalRupees = parseFloat(splitAmt) || 0;
                  const selectedPeople = people.filter((p) => splitSelectedIds.includes(p.id));
                  if (totalRupees <= 0) {
                    setSplitError('Please enter an amount greater than 0.');
                    return;
                  }
                  if (selectedPeople.length === 0) {
                    setSplitError('Select at least one person to split with.');
                    return;
                  }
                  if (!onRecordSplit) return;
                  setSplitError('');
                  const toVal = (raw: string | undefined) => {
                    const n = parseFloat(raw ?? '') || 0;
                    return splitMethod === 'exact' ? toPaise(n) : n;
                  };
                  try {
                    await onRecordSplit({
                      workspaceId,
                      groupId: splitGroupId,
                      title: splitTitle.trim() || 'Shared Expense',
                      totalRupees,
                      method: splitMethod,
                      includeYou: splitIncludeYou,
                      yourValue: splitMethod === 'equal' ? undefined : toVal(splitValues.you),
                      participants: selectedPeople.map((p) => ({
                        personId: p.id,
                        name: p.name,
                        value: splitMethod === 'equal' ? undefined : toVal(splitValues[`person:${p.id}`]),
                      })),
                      categoryId: splitCategoryId,
                      paymentMode: splitMode,
                      accountId: splitAccountId,
                    });
                    setSplitModal(false);
                  } catch (err: any) {
                    setSplitError(err?.message || 'Invalid split values.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save Split</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* New Group Modal */}
      <Modal
        visible={groupModal}
        transparent
        animationType="fade"
        onRequestClose={() => setGroupModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              New Split Group
            </Text>
            <TextInput
              value={groupName}
              onChangeText={setGroupName}
              autoFocus
              placeholder="Group name (e.g. Goa Trip, Flatmates)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setGroupModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!groupName.trim() || !onCreateGroup) return;
                  const g = await onCreateGroup({ workspaceId, name: groupName.trim() });
                  setSplitGroupId(g.id);
                  setGroupName('');
                  setGroupModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Create</Text>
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
