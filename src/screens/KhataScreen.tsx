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
import {
  Account,
  Category,
  KhataDirection,
  KhataEntry,
  KhataPerson,
  PaymentMode,
  SplitGroup,
  Transaction,
} from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, fromPaise, parseStrictRupeesToPaise, toPaise } from '../domain/money';
import { calculateSplitBreakdown, SplitMethod } from '../domain/splitting';
import {
  buildShareInviteMessage,
  formatPublicCode,
  generatePublicCode,
  normalizeHandle,
  parseTrackerQrOrLink,
} from '../domain/identity';
import { QrMatrixSvg } from '../components/QrMatrixSvg';
import { lookupTrackerIdentity } from '../services/synchronisation/supabaseAdapter';
import { formatTime, sanitizeAmountInput } from '../utils/format';

interface KhataScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  userName?: string;
  userHandle?: string;
  publicCode?: string;
  people: KhataPerson[];
  groups?: SplitGroup[];
  categories?: Category[];
  accounts?: Account[];
  recentExpenses?: Transaction[];
  onLoadEntries: (personId: number) => Promise<KhataEntry[]>;
  onAddPerson: (input: {
    workspaceId: number;
    name: string;
    phone?: string;
    handle?: string;
    publicCode?: string;
    isGuest?: boolean;
  }) => Promise<KhataPerson>;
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
  onConvertTransactionToSplit?: (input: {
    workspaceId: number;
    transactionId: number;
    groupId?: number | null;
    title?: string;
    method: SplitMethod;
    includeYou: boolean;
    yourValue?: number;
    participants: Array<{ personId: number; name: string; value?: number }>;
  }) => Promise<void>;
  onUpdateIdentity?: (input: { userHandle: string; publicCode: string }) => Promise<void>;
  onBack: () => void;
}

export function KhataScreen({
  theme,
  currency,
  workspaceId,
  userName = 'You',
  userHandle = '',
  publicCode = '',
  people,
  groups = [],
  categories = [],
  accounts = [],
  recentExpenses = [],
  onLoadEntries,
  onAddPerson,
  onAddEntry,
  onCreateGroup,
  onRecordSplit,
  onConvertTransactionToSplit,
  onUpdateIdentity,
  onBack,
}: KhataScreenProps) {
  const [filter, setFilter] = useState<'all' | 'active' | 'settled'>('all');
  const [search, setSearch] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [entries, setEntries] = useState<KhataEntry[]>([]);

  const [splitModal, setSplitModal] = useState(false);
  const [splitTxnId, setSplitTxnId] = useState<number | null>(null);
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
  const [splitMemberInput, setSplitMemberInput] = useState('');
  const [splitInvitePendingName, setSplitInvitePendingName] = useState('');
  const [groupModal, setGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');

  const [addPersonModal, setAddPersonModal] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personPhone, setPersonPhone] = useState('');
  const [personIdInput, setPersonIdInput] = useState('');
  const [personError, setPersonError] = useState('');

  const [qrModal, setQrModal] = useState(false);
  const [handleInput, setHandleInput] = useState(userHandle);
  const [handleError, setHandleError] = useState('');
  const [sharePreviewOpen, setSharePreviewOpen] = useState(false);
  const [lendBorrowModal, setLendBorrowModal] = useState(false);

  const effectivePublicCode = publicCode;

  const [entryModal, setEntryModal] = useState<KhataDirection | null>(null);
  const [entryAmt, setEntryAmt] = useState('');
  const [entryMode, setEntryMode] = useState<PaymentMode>('UPI');
  const [entryAccountId, setEntryAccountId] = useState<number | null>(
    (accounts.find((a) => a.kind === 'bank') ?? accounts[0])?.id ?? null
  );
  const [entryNote, setEntryNote] = useState('');
  const [entryError, setEntryError] = useState('');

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
    if (amt <= 0) {
      setEntryError('Enter an amount greater than 0.');
      return;
    }
    try {
      setEntryError('');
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
      setEntryError('');
      setEntryModal(null);
    } catch (e: any) {
      setEntryError(e?.message || 'Could not save entry.');
    }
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
              {entryError ? (
                <Text style={[styles.errorText, { color: theme.expense }]}>
                  {entryError}
                </Text>
              ) : null}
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

  if (splitModal) {
    const verifiedPeople = people.filter((p) => !p.isGuest && (p.handle || p.publicCode));
    const handleAddMemberInline = async () => {
      const raw = splitMemberInput.trim();
      if (!raw) {
        setSplitError('Enter a @username or 8-digit Tracker ID.');
        return;
      }
      const parsed = parseTrackerQrOrLink(raw);
      if (parsed.kind === 'upi_rejected') {
        setSplitError(parsed.message);
        return;
      }
      if (parsed.kind === 'invalid') {
        setSplitInvitePendingName(raw);
        setSplitError(
          `"${raw}" does not have a Tracker ID or @username yet. Share an invite link first so they can join Tracker.`
        );
        return;
      }
      if (
        (parsed.kind === 'tracker_handle' && userHandle && parsed.handle === userHandle.toLowerCase()) ||
        (parsed.kind === 'tracker_code' && effectivePublicCode && parsed.publicCode === effectivePublicCode)
      ) {
        setSplitError('You cannot add your own Tracker ID as another member.');
        return;
      }
      setSplitInvitePendingName('');
      setSplitError('');
      const match = verifiedPeople.find(
        (p) =>
          (parsed.kind === 'tracker_handle' && p.handle === parsed.handle) ||
          (parsed.kind === 'tracker_code' && p.publicCode === parsed.publicCode)
      );
      if (match) {
        setSplitSelectedIds((prev) => (prev.includes(match.id) ? prev : [...prev, match.id]));
        setSplitMemberInput('');
        return;
      }
      // Verify the Tracker ID / @username actually exists on Tracker before adding
      const remote = await lookupTrackerIdentity(
        parsed.kind === 'tracker_handle'
          ? { handle: parsed.handle }
          : { publicCode: parsed.publicCode }
      );
      if (!remote) {
        setSplitInvitePendingName(raw);
        setSplitError(
          `No Tracker user found with "${raw}". Check the ID or invite them to Tracker first.`
        );
        return;
      }
      const created = await onAddPerson({
        workspaceId,
        name: remote.displayName,
        handle: remote.userHandle,
        publicCode: remote.publicCode,
        isGuest: false,
      });
      setSplitSelectedIds((prev) => [...prev, created.id]);
      setSplitMemberInput('');
    };

    return (
      <View style={styles.container}>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Split Expense</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {onCreateGroup && (
              <Pressable
                onPress={() => setGroupModal(true)}
                style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
              >
                <Text style={[styles.backText, { color: theme.mainComp }]}>+ Group</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => setSplitModal(false)}
              style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
            >
              <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
              <Text style={[styles.backText, { color: theme.textPrimary }]}>Back</Text>
            </Pressable>
          </View>
        </View>

        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          {recentExpenses.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                SPLIT A RECENT PAYMENT OR ENTER MANUALLY
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                <Pressable
                  onPress={() => {
                    setSplitTxnId(null);
                    setSplitError('');
                  }}
                  style={[
                    styles.modeChip,
                    {
                      flex: 0,
                      paddingHorizontal: 12,
                      backgroundColor: splitTxnId === null ? theme.mainComp : theme.bgSubtle,
                      borderColor: splitTxnId === null ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.modeText, { color: splitTxnId === null ? theme.mainCompText : theme.textPrimary }]}>
                    + Enter manually
                  </Text>
                </Pressable>
                {recentExpenses.slice(0, 8).map((tx) => {
                  const active = splitTxnId === tx.id;
                  return (
                    <Pressable
                      key={tx.id}
                      onPress={() => {
                        setSplitTxnId(tx.id);
                        setSplitTitle(tx.note || 'Shared Expense');
                        setSplitAmt(String(tx.amount));
                        setSplitMode(tx.paymentMode);
                        setSplitCategoryId(tx.categoryId);
                        if (tx.accountId) setSplitAccountId(tx.accountId);
                        setSplitError('');
                      }}
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 12,
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {(tx.note || 'Payment').slice(0, 16)} • {currency}{tx.amount}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </View>
          )}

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
            editable={splitTxnId === null}
            onChangeText={(t) => {
              setSplitAmt(t);
              setSplitError('');
            }}
            keyboardType="numeric"
            placeholder={`Total paid by you (${currency})`}
            placeholderTextColor={theme.textSecondary}
            style={[
              styles.input,
              { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
            ]}
          />

          {/* Inline Member Input + Add Member Button */}
          <View style={{ gap: 6 }}>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              SPLIT WITH (TRACKER @USERNAME OR 8-DIGIT ID)
            </Text>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={splitMemberInput}
                onChangeText={(t) => {
                  setSplitMemberInput(t);
                  setSplitInvitePendingName('');
                  setSplitError('');
                }}
                autoCapitalize="none"
                placeholder="@username or 5826 1409"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <Pressable
                onPress={handleAddMemberInline}
                style={[styles.saveHandleBtn, { paddingVertical: 12, backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>+ Add member</Text>
              </Pressable>
            </View>
          </View>

          {splitInvitePendingName ? (
            <View style={[styles.sharePreviewBox, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
              <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
                {splitInvitePendingName} needs a Tracker ID or @username before splitting. Share your invite link first:
              </Text>
              <Pressable
                onPress={async () => {
                  await Share.share({
                    message: buildShareInviteMessage({
                      inviterName: userName,
                      handle: userHandle || undefined,
                      publicCode: effectivePublicCode || undefined,
                      contextLabel: splitTitle.trim() || 'Shared Expense',
                    }),
                  }).catch(() => {});
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp, flex: 0 }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Share Invite Link
                </Text>
              </Pressable>
            </View>
          ) : null}

          {verifiedPeople.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {verifiedPeople.map((p) => {
                const selected = splitSelectedIds.includes(p.id);
                const tag = p.handle ? `@${p.handle}` : p.publicCode ? formatPublicCode(p.publicCode) : '';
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
                      {p.name} ({tag})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}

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

          {accounts.length > 0 && (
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
              {verifiedPeople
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
            let totalPaise = 0;
            try {
              totalPaise = parseStrictRupeesToPaise(splitAmt, 'Total');
            } catch {
              return null;
            }
            const selectedPeople = verifiedPeople.filter((p) => splitSelectedIds.includes(p.id));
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
                  Your expense: {formatPaise(preview.yourExpensePaise, currency)} • Friends owe:{' '}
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
            <Text style={[styles.errorText, { color: theme.expense }]}>{splitError}</Text>
          ) : null}

          <View style={styles.modalActions}>
            <Pressable
              onPress={() => setSplitModal(false)}
              style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
            >
              <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
            </Pressable>
            <Pressable
              onPress={async () => {
                const selectedPeople = verifiedPeople.filter((p) => splitSelectedIds.includes(p.id));
                let totalPaise = 0;
                try {
                  totalPaise = parseStrictRupeesToPaise(splitAmt, 'Total');
                } catch (err: any) {
                  setSplitError(err?.message || 'Enter a valid amount greater than 0.');
                  return;
                }
                if (totalPaise <= 0) {
                  setSplitError('Please enter an amount greater than 0.');
                  return;
                }
                if (selectedPeople.length === 0) {
                  setSplitError('Add at least one friend with a Tracker ID or @username.');
                  return;
                }
                if (splitTxnId !== null && !onConvertTransactionToSplit) return;
                if (splitTxnId === null && !onRecordSplit) return;
                setSplitError('');
                const toVal = (raw: string | undefined) => {
                  const n = parseFloat(raw ?? '') || 0;
                  return splitMethod === 'exact' ? toPaise(n) : n;
                };
                try {
                  if (splitTxnId !== null && onConvertTransactionToSplit) {
                    await onConvertTransactionToSplit({
                      workspaceId,
                      transactionId: splitTxnId,
                      groupId: splitGroupId,
                      title: splitTitle.trim() || 'Shared Expense',
                      method: splitMethod,
                      includeYou: splitIncludeYou,
                      yourValue: splitMethod === 'equal' ? undefined : toVal(splitValues.you),
                      participants: selectedPeople.map((p) => ({
                        personId: p.id,
                        name: p.name,
                        value: splitMethod === 'equal' ? undefined : toVal(splitValues[`person:${p.id}`]),
                      })),
                    });
                  } else if (onRecordSplit) {
                    await onRecordSplit({
                      workspaceId,
                      groupId: splitGroupId,
                      title: splitTitle.trim() || 'Shared Expense',
                      totalRupees: fromPaise(totalPaise),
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
                  }
                  setSplitTxnId(null);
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
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Split</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              onPress={() => {
                setHandleInput(userHandle);
                setHandleError('');
                setSharePreviewOpen(false);
                setQrModal(true);
              }}
              style={[
                styles.backBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border },
              ]}
            >
              <Ionicons name="qr-code-outline" size={15} color={theme.mainComp} />
              <Text style={[styles.backText, { color: theme.mainComp }]}>My QR</Text>
            </Pressable>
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
              Friends owe you
            </Text>
            <Text style={[styles.allocVal, { color: '#8EE2B7' }]}>
              {formatPaise(totalReceivePaise, currency)}
            </Text>
          </View>
          <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.allocLbl, { color: theme.heroSub }]}>
              You owe
            </Text>
            <Text style={[styles.allocVal, { color: '#FFA6A8' }]}>
              {formatPaise(totalPayPaise, currency)}
            </Text>
          </View>
        </View>
      </View>

      {/* Equal-width Primary Split Actions */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {onRecordSplit && (
          <Pressable
            onPress={() => {
              setSplitSelectedIds([]);
              setSplitMemberInput('');
              setSplitInvitePendingName('');
              setSplitMethod('equal');
              setSplitValues({});
              setSplitError('');
              setSplitTitle('');
              setSplitAmt('');
              setSplitModal(true);
            }}
            style={[
              styles.addBtn,
              { flex: 1, justifyContent: 'center', paddingVertical: 11, backgroundColor: theme.mainComp },
            ]}
          >
            <Ionicons name="git-branch-outline" size={15} color={theme.mainCompText} />
            <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
              Split a bill
            </Text>
          </Pressable>
        )}
        <Pressable
          onPress={() => setAddPersonModal(true)}
          style={[
            styles.addBtn,
            {
              flex: 1,
              justifyContent: 'center',
              paddingVertical: 11,
              backgroundColor: theme.bgCard,
              borderWidth: 1,
              borderColor: theme.border,
            },
          ]}
        >
          <Ionicons name="person-add-outline" size={15} color={theme.textPrimary} />
          <Text style={[styles.addBtnText, { color: theme.textPrimary }]}>
            Add friend
          </Text>
        </Pressable>
      </View>

      {people.length > 0 && (
        <Pressable
          onPress={() => setLendBorrowModal(true)}
          style={[
            styles.secondaryActionRow,
            { backgroundColor: theme.bgCard, borderColor: theme.border },
          ]}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Ionicons name="swap-horizontal-outline" size={16} color={theme.mainComp} />
            <Text style={[styles.secondaryActionText, { color: theme.textPrimary }]}>
              Lend or borrow
            </Text>
          </View>
          <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
            Record 1-on-1 loan →
          </Text>
        </Pressable>
      )}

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
            No friends yet. Tap "Add friend" to track bills, loans, or repayments.
          </Text>
        ) : (
          filteredPeople.map((p, idx) => {
            const initial = (p.name.trim()[0] || '?').toUpperCase();
            const identityLabel = p.handle
              ? `@${p.handle}`
              : p.publicCode
              ? `ID ${formatPublicCode(p.publicCode)}`
              : 'Guest';
            return (
              <Pressable
                key={p.id}
                onPress={() => openPerson(p)}
                style={[
                  styles.itemRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                ]}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                  <View
                    style={[
                      styles.avatarCircle,
                      { backgroundColor: `${theme.mainComp}18`, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.avatarText, { color: theme.mainComp }]}>
                      {initial}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                        {p.name}
                      </Text>
                      <View
                        style={[
                          styles.idBadge,
                          {
                            backgroundColor: p.handle || p.publicCode
                              ? `${theme.mainComp}16`
                              : theme.bgSubtle,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.idBadgeText,
                            {
                              color:
                                p.handle || p.publicCode
                                  ? theme.mainComp
                                  : theme.textSecondary,
                            },
                          ]}
                        >
                          {identityLabel}
                        </Text>
                      </View>
                    </View>
                    <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                      {p.netBalancePaise > 0
                        ? 'Owes you'
                        : p.netBalancePaise < 0
                        ? 'You owe'
                        : 'Settled'}
                    </Text>
                  </View>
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
            );
          })
        )}
      </View>

      {/* Add Friend Modal */}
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
              Add Friend or Guest
            </Text>
            <TextInput
              value={personName}
              onChangeText={(t) => {
                setPersonName(t);
                setPersonError('');
              }}
              autoFocus
              placeholder="Display name (e.g. Rahul Patel)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={personIdInput}
              onChangeText={(t) => {
                setPersonIdInput(t);
                setPersonError('');
              }}
              autoCapitalize="none"
              placeholder="@handle, 8-digit Tracker ID, or leave blank for Guest"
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
              placeholder="Phone note (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            {personError ? (
              <Text style={[styles.errorText, { color: theme.expense }]}>
                {personError}
              </Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => {
                  setPersonError('');
                  setAddPersonModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!personName.trim()) {
                    setPersonError('Enter a name first.');
                    return;
                  }
                  let handle = '';
                  let code = '';
                  let isGuest = true;
                  if (personIdInput.trim()) {
                    const parsed = parseTrackerQrOrLink(personIdInput);
                    if (parsed.kind === 'upi_rejected' || parsed.kind === 'invalid') {
                      setPersonError(parsed.message);
                      return;
                    }
                    if (parsed.kind === 'tracker_handle') {
                      handle = parsed.handle;
                      isGuest = false;
                    } else if (parsed.kind === 'tracker_code') {
                      code = parsed.publicCode;
                      isGuest = false;
                    }
                  }
                  const created = await onAddPerson({
                    workspaceId,
                    name: personName.trim(),
                    phone: personPhone.trim(),
                    handle,
                    publicCode: code,
                    isGuest,
                  });
                  setPersonName('');
                  setPersonPhone('');
                  setPersonIdInput('');
                  setPersonError('');
                  setAddPersonModal(false);
                  openPerson(created);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  {personIdInput.trim() ? 'Add Friend' : 'Add Guest'}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* My QR & Identity Modal */}
      <Modal
        visible={qrModal}
        transparent
        animationType="fade"
        onRequestClose={() => setQrModal(false)}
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
                My Tracker ID & QR
              </Text>
              <Pressable onPress={() => setQrModal(false)} hitSlop={8}>
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>

            <View
              style={[
                styles.qrCard,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border },
              ]}
            >
              <View style={[styles.qrIconBox, { backgroundColor: '#FFFFFF', borderColor: theme.border }]}>
                {userHandle || effectivePublicCode ? (
                  <QrMatrixSvg
                    value={
                      userHandle
                        ? `https://tracker.app/u/@${userHandle}`
                        : `tracker://u/${effectivePublicCode}`
                    }
                    size={124}
                    fgColor="#181411"
                    bgColor="#FFFFFF"
                  />
                ) : (
                  <Text style={[styles.itemSub, { color: theme.textSecondary, padding: 18 }]}>
                    Claim a @handle below to generate your QR code.
                  </Text>
                )}
              </View>
              <Text style={[styles.itemTitle, { color: theme.textPrimary, fontSize: 16 }]}>
                {userName}
              </Text>
              <Text style={[styles.itemSub, { color: theme.mainComp, fontFamily: FONTS.extraBold }]}>
                {userHandle ? `@${userHandle}` : 'No @handle claimed yet'} •{' '}
                {effectivePublicCode ? `ID ${formatPublicCode(effectivePublicCode)}` : 'ID pending'}
              </Text>
              <Text style={[styles.itemSub, { color: theme.textSecondary, textAlign: 'center' }]}>
                Share your Tracker ID so friends can find you. Never used for UPI payments.
              </Text>
            </View>

            {onUpdateIdentity && (
              <View style={{ gap: 6 }}>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  CLAIM OR UPDATE @HANDLE
                </Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={handleInput}
                    onChangeText={(t) => {
                      setHandleInput(t);
                      setHandleError('');
                    }}
                    autoCapitalize="none"
                    placeholder="@yourhandle"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                  <Pressable
                    onPress={async () => {
                      const norm = normalizeHandle(handleInput);
                      if (!norm.ok) {
                        setHandleError(norm.error ?? 'Invalid handle.');
                        return;
                      }
                      await onUpdateIdentity({
                        userHandle: norm.handle,
                        publicCode: effectivePublicCode,
                      });
                      setHandleInput(norm.handle);
                      setHandleError('');
                    }}
                    style={[
                      styles.saveHandleBtn,
                      { backgroundColor: theme.mainComp },
                    ]}
                  >
                    <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                      Save
                    </Text>
                  </Pressable>
                </View>
                {handleError ? (
                  <Text style={[styles.errorText, { color: theme.expense }]}>
                    {handleError}
                  </Text>
                ) : null}
              </View>
            )}

            {sharePreviewOpen ? (
              <View
                style={[
                  styles.sharePreviewBox,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                ]}
              >
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  SHARE PREVIEW (NO PRIVATE AMOUNTS)
                </Text>
                <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
                  {buildShareInviteMessage({
                    inviterName: userName,
                    handle: userHandle || handleInput.replace(/^@+/, ''),
                    publicCode: effectivePublicCode,
                  })}
                </Text>
                <View style={styles.modalActions}>
                  <Pressable
                    onPress={() => setSharePreviewOpen(false)}
                    style={[styles.modalBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
                  >
                    <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Back</Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      await Share.share({
                        message: buildShareInviteMessage({
                          inviterName: userName,
                          handle: userHandle || handleInput.replace(/^@+/, ''),
                          publicCode: effectivePublicCode,
                        }),
                      }).catch(() => {});
                    }}
                    style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
                  >
                    <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                      Open Share Sheet
                    </Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                onPress={() => setSharePreviewOpen(true)}
                style={[
                  styles.modalBtn,
                  { backgroundColor: theme.mainComp, borderColor: theme.mainComp, flex: 0 },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Share invite link
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>

      {/* Lend or Borrow Friend Picker Modal */}
      <Modal
        visible={lendBorrowModal}
        transparent
        animationType="fade"
        onRequestClose={() => setLendBorrowModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Lend or Borrow
            </Text>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Pick a friend to record a loan, borrowing, or repayment.
            </Text>
            <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 8 }}>
              {people.map((p) => (
                <Pressable
                  key={`lb-${p.id}`}
                  onPress={() => {
                    setLendBorrowModal(false);
                    openPerson(p);
                  }}
                  style={[
                    styles.itemRow,
                    {
                      backgroundColor: theme.bgSubtle,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                    },
                  ]}
                >
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                    {p.name}
                  </Text>
                  <Text style={[styles.itemSub, { color: theme.mainComp }]}>
                    Open →
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Pressable
              onPress={() => setLendBorrowModal(false)}
              style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border, flex: 0 }]}
            >
              <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Close</Text>
            </Pressable>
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
  secondaryActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  secondaryActionText: { fontSize: 13, fontFamily: FONTS.bold },
  avatarCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontSize: 14, fontFamily: FONTS.extraBold },
  idBadge: {
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  idBadgeText: { fontSize: 10, fontFamily: FONTS.bold },
  errorText: { fontSize: 12, fontFamily: FONTS.bold },
  qrCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    alignItems: 'center',
    gap: 8,
  },
  qrIconBox: {
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  saveHandleBtn: {
    borderRadius: 14,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  sharePreviewBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
});
