import React, { useEffect, useMemo, useState } from 'react';
import {
  Linking,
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
import * as Contacts from 'expo-contacts';
import {
  Account,
  Category,
  KhataDirection,
  KhataEntry,
  KhataPerson,
  LocalChatMessage,
  PaymentMode,
  SplitGroup,
  Transaction,
} from '../types';
import { addLocalChatMessage, getLocalChatMessages } from '../db/database';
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
import { normalizePhoneE164 } from '../domain/phone';
import { PhoneNumberInput } from '../components/PhoneNumberInput';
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
  mode?: 'split' | 'khata';
  initialSplitTxn?: Transaction | null;
  onConsumeInitialSplitTxn?: () => void;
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
  mode = 'split',
  initialSplitTxn,
  onConsumeInitialSplitTxn,
  onBack,
}: KhataScreenProps) {
  const [invitedIds, setInvitedIds] = useState<Record<number, boolean>>({});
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

  useEffect(() => {
    if (mode === 'split' && initialSplitTxn) {
      setSplitTxnId(initialSplitTxn.id);
      setSplitTitle(initialSplitTxn.note || 'Shared Expense');
      setSplitAmt(String(initialSplitTxn.amount));
      setSplitMode(initialSplitTxn.paymentMode);
      setSplitCategoryId(initialSplitTxn.categoryId);
      if (initialSplitTxn.accountId) setSplitAccountId(initialSplitTxn.accountId);
      setSplitSelectedIds([]);
      setSplitMemberInput('');
      setSplitInvitePendingName('');
      setSplitMethod('equal');
      setSplitValues({});
      setSplitError('');
      setSplitModal(true);
      onConsumeInitialSplitTxn?.();
    }
  }, [mode, initialSplitTxn, onConsumeInitialSplitTxn]);
  const [splitMemberInput, setSplitMemberInput] = useState('');
  const [splitInvitePendingName, setSplitInvitePendingName] = useState('');
  const [contactPickerOpen, setContactPickerOpen] = useState(false);
  const [contactPickerTarget, setContactPickerTarget] = useState<'split' | 'group' | 'khata'>('split');
  const [deviceContacts, setDeviceContacts] = useState<Array<{ id: string; name: string; phone: string }>>([]);
  const [contactQuery, setContactQuery] = useState('');
  const [multiSelectedContacts, setMultiSelectedContacts] = useState<Record<string, { name: string; phone: string }>>({});
  const [contactsDeniedForever, setContactsDeniedForever] = useState(false);
  const [autoGroupName, setAutoGroupName] = useState('');
  const [groupModal, setGroupModal] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDraftMembers, setGroupDraftMembers] = useState<Array<{ name: string; phone: string }>>([]);
  const [khataTab, setKhataTab] = useState<'ledger' | 'chat'>('ledger');
  const [chatMessages, setChatMessages] = useState<LocalChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [groupChatGroup, setGroupChatGroup] = useState<SplitGroup | null>(null);
  const [groupChatMessages, setGroupChatMessages] = useState<LocalChatMessage[]>([]);
  const [groupChatInput, setGroupChatInput] = useState('');

  const [addPersonModal, setAddPersonModal] = useState(false);
  const [personName, setPersonName] = useState('');
  const [personCountryCode, setPersonCountryCode] = useState('+91');
  const [personPhone, setPersonPhone] = useState('');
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
    setKhataTab('ledger');
    setChatInput('');
    const [list, msgs] = await Promise.all([
      onLoadEntries(person.id),
      getLocalChatMessages('khata', person.id).catch(() => []),
    ]);
    setEntries(list);
    setChatMessages(msgs);
  };

  const openGroupChat = async (group: SplitGroup) => {
    setGroupChatGroup(group);
    setGroupChatInput('');
    const msgs = await getLocalChatMessages('split_group', group.id).catch(() => []);
    setGroupChatMessages(msgs);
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

  const verifiedPeople = people.filter((p) => Boolean(p.phone?.trim() || p.handle || p.publicCode));
  const normalizePhone10 = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.startsWith('+')) {
      const d = trimmed.slice(1).replace(/\D+/g, '');
      return d.length >= 7 ? `+${d}` : '';
    }
    const d = trimmed.replace(/\D+/g, '').replace(/^0+/, '');
    return d.length >= 7 ? d : '';
  };

  const addPhoneMember = async (memberName: string, rawPhone: string) => {
    const phone10 = normalizePhone10(rawPhone);
    if (phone10.replace(/\D+/g, '').length < 7) {
      setSplitError('Enter a valid phone number (7–15 digits, include +country code if international).');
      return;
    }
    setSplitError('');
    const existing = verifiedPeople.find((p) => normalizePhone10(p.phone || '') === phone10);
    if (existing) {
      setSplitSelectedIds((prev) => (prev.includes(existing.id) ? prev : [...prev, existing.id]));
      setSplitMemberInput('');
      if (existing.isGuest && !invitedIds[existing.id]) {
        setSplitInvitePendingName(existing.name);
      } else {
        setSplitInvitePendingName('');
      }
      return;
    }
    const remote = await lookupTrackerIdentity({ phone10 });
    const label = remote?.displayName || memberName.trim() || `Friend •••• ${phone10.slice(-4)}`;
    const created = await onAddPerson({
      workspaceId,
      name: label,
      phone: phone10,
      handle: remote?.userHandle || '',
      publicCode: remote?.publicCode || '',
      isGuest: !remote,
    });
    setSplitSelectedIds((prev) => [...prev, created.id]);
    setSplitMemberInput('');
    setSplitInvitePendingName(remote ? '' : label);
  };

  const openContactsPicker = async (target: 'split' | 'group' | 'khata' = 'split') => {
    try {
      setSplitError('');
      setContactsDeniedForever(false);
      const perm = await Contacts.requestPermissionsAsync();
      if (perm.status !== 'granted') {
        setContactsDeniedForever(!perm.canAskAgain);
        setSplitError('Contacts permission denied. Allow Contacts access to pick friends.');
        return;
      }
      const res = await Contacts.getContactsAsync({
        fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
      });
      const list: Array<{ id: string; name: string; phone: string }> = [];
      const seen = new Set<string>();
      for (const c of res.data || []) {
        const num = c.phoneNumbers?.[0]?.number;
        if (!num) continue;
        const digits = num.replace(/\D+/g, '');
        if (digits.length < 7) continue;
        const normalized = normalizePhone10(num) || digits.slice(-10);
        if (seen.has(normalized)) continue;
        seen.add(normalized);
        list.push({
          id: c.id || normalized,
          name: c.name || normalized,
          phone: normalized,
        });
      }
      list.sort((a, b) => a.name.localeCompare(b.name));
      if (list.length === 0) {
        setSplitError('No contacts with valid phone numbers found on device.');
        return;
      }
      setDeviceContacts(list);
      setContactQuery('');
      setMultiSelectedContacts({});
      setContactPickerTarget(target);
      setTimeout(() => setContactPickerOpen(true), 160);
    } catch {
      setSplitError('Unable to load contacts on this device.');
    }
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

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['ledger', 'chat'] as const).map((tabId) => {
            const active = khataTab === tabId;
            return (
              <Pressable
                key={tabId}
                onPress={() => setKhataTab(tabId)}
                style={[
                  styles.modeChip,
                  {
                    backgroundColor: active ? theme.mainComp : theme.bgCard,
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
                  {tabId === 'ledger' ? `Ledger (${entries.length})` : `Chat (${chatMessages.length})`}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {khataTab === 'chat' ? (
          <View
            style={[
              styles.card,
              { backgroundColor: theme.bgCard, borderColor: theme.border, gap: 10 },
            ]}
          >
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Text-only notes &amp; chat • Stored locally on your device
            </Text>
            <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 8 }}>
              {chatMessages.length === 0 ? (
                <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                  No messages yet. Send a quick note below.
                </Text>
              ) : (
                chatMessages.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '85%',
                      backgroundColor: theme.bgSubtle,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontFamily: FONTS.semiBold, color: theme.textPrimary }}>
                      {m.message}
                    </Text>
                    <Text style={{ fontSize: 10, fontFamily: FONTS.medium, color: theme.textSecondary, marginTop: 2 }}>
                      {formatTime(m.createdAt)}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={chatInput}
                onChangeText={setChatInput}
                placeholder="Write a text message..."
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <Pressable
                onPress={async () => {
                  const text = chatInput.trim();
                  if (!text) return;
                  await addLocalChatMessage({
                    workspaceId,
                    channelType: 'khata',
                    channelId: selectedPerson.id,
                    senderName: userName || 'You',
                    message: text,
                  });
                  setChatInput('');
                  const msgs = await getLocalChatMessages('khata', selectedPerson.id).catch(() => []);
                  setChatMessages(msgs);
                }}
                style={[styles.saveHandleBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Send</Text>
              </Pressable>
            </View>
          </View>
        ) : (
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
        )}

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
              {accounts.filter((a) => a.name.trim().toLowerCase() !== 'bank / upi').length > 0 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {accounts
                    .filter((a) => a.name.trim().toLowerCase() !== 'bank / upi')
                    .map((acc) => {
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
                  {(
                    [
                      { id: 'Cash' as PaymentMode, label: 'Cash' },
                      { id: 'UPI' as PaymentMode, label: 'Bank' },
                    ]
                  ).map((m) => (
                    <Pressable
                      key={m.id}
                      onPress={() => setEntryMode(m.id)}
                      style={[
                        styles.modeChip,
                        {
                          backgroundColor: entryMode === m.id ? theme.mainComp : theme.bgSubtle,
                          borderColor: entryMode === m.id ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.modeText,
                          { color: entryMode === m.id ? theme.mainCompText : theme.textPrimary },
                        ]}
                      >
                        {m.label}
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

        {/* New Split Group Modal (mounted inside Split Expense) */}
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
              <Pressable
                onPress={() => {
                  setGroupModal(false);
                  openContactsPicker('group');
                }}
                style={[
                  styles.saveHandleBtn,
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 10,
                    backgroundColor: theme.bgSubtle,
                    borderWidth: 1,
                    borderColor: theme.mainComp,
                  },
                ]}
              >
                <Ionicons name="people-outline" size={16} color={theme.mainComp} />
                <Text style={[styles.modalBtnText, { color: theme.mainComp }]}>
                  + Add Members from Contacts
                </Text>
              </Pressable>
              {groupDraftMembers.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {groupDraftMembers.map((m) => (
                    <Pressable
                      key={`gm-${m.phone}`}
                      onPress={() =>
                        setGroupDraftMembers((prev) => prev.filter((x) => x.phone !== m.phone))
                      }
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 10,
                          backgroundColor: theme.mainComp,
                          borderColor: theme.mainComp,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: theme.mainCompText }]}>
                        {m.name} ✕
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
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
                    for (const m of groupDraftMembers) {
                      await addPhoneMember(m.name, m.phone);
                    }
                    setGroupName('');
                    setGroupDraftMembers([]);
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

  if (splitModal) {
    return (
      <View style={styles.container}>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Split Expense</Text>
          {onCreateGroup && (
            <Pressable
              onPress={() => {
                setGroupName('');
                setGroupDraftMembers([]);
                setGroupModal(true);
              }}
              style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
            >
              <Text style={[styles.backText, { color: theme.mainComp }]}>+ Group</Text>
            </Pressable>
          )}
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

          {/* Pick Friends directly from Contacts */}
          <View style={{ gap: 8 }}>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              SPLIT WITH FRIENDS
            </Text>
            <Pressable
              onPress={() => openContactsPicker('split')}
              style={[
                styles.saveHandleBtn,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 11,
                  paddingHorizontal: 14,
                  backgroundColor: theme.bgSubtle,
                  borderWidth: 1,
                  borderColor: theme.mainComp,
                },
              ]}
            >
              <Ionicons name="people-outline" size={16} color={theme.mainComp} />
              <Text style={[styles.modalBtnText, { color: theme.mainComp }]}>
                + Pick from Contacts
              </Text>
            </Pressable>
            {contactsDeniedForever ? (
              <Pressable
                onPress={() => Linking.openSettings()}
                style={[styles.modeChip, { flex: 0, alignSelf: 'flex-start', paddingHorizontal: 12, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modeText, { color: theme.mainComp }]}>
                  Open App Settings for Contacts
                </Text>
              </Pressable>
            ) : null}
          </View>

          {splitInvitePendingName ? (
            <View style={[styles.sharePreviewBox, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
              <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
                {splitInvitePendingName} is not on Tracker yet. Invite them first so they can see this split when they join:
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
                  const nextInv: Record<number, boolean> = { ...invitedIds };
                  for (const id of splitSelectedIds) nextInv[id] = true;
                  setInvitedIds(nextInv);
                  setSplitInvitePendingName('');
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp, flex: 0 }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Invite {splitInvitePendingName} First
                </Text>
              </Pressable>
            </View>
          ) : null}

          {verifiedPeople.length > 0 && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {verifiedPeople.map((p) => {
                const selected = splitSelectedIds.includes(p.id);
                const tag = p.phone ? `•••• ${p.phone.slice(-4)}` : p.handle ? `@${p.handle}` : '';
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

          {splitSelectedIds.length >= 2 && onCreateGroup && (
            <TextInput
              value={autoGroupName}
              onChangeText={setAutoGroupName}
              placeholder="Group name (optional — auto-creates group)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
          )}

          {splitTxnId === null && groups.length > 0 && (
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

          {splitTxnId === null && accounts.filter((a) => a.name.trim().toLowerCase() !== 'bank / upi').length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {accounts
                .filter((a) => a.name.trim().toLowerCase() !== 'bank / upi')
                .map((acc) => {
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

          {splitTxnId === null && categories.length > 0 && (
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
                  setSplitError('Pick at least one friend from Contacts.');
                  return;
                }
                if (splitTxnId !== null && !onConvertTransactionToSplit) return;
                if (splitTxnId === null && !onRecordSplit) return;
                setSplitError('');
                let resolvedGroupId = splitGroupId;
                if (
                  selectedPeople.length >= 2 &&
                  autoGroupName.trim() &&
                  onCreateGroup
                ) {
                  const createdGrp = await onCreateGroup({
                    workspaceId,
                    name: autoGroupName.trim(),
                  });
                  resolvedGroupId = createdGrp.id;
                  setSplitGroupId(createdGrp.id);
                  setAutoGroupName('');
                }
                const toVal = (raw: string | undefined) => {
                  const n = parseFloat(raw ?? '') || 0;
                  return splitMethod === 'exact' ? toPaise(n) : n;
                };
                try {
                  if (splitTxnId !== null && onConvertTransactionToSplit) {
                    await onConvertTransactionToSplit({
                      workspaceId,
                      transactionId: splitTxnId,
                      groupId: resolvedGroupId,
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
                      groupId: resolvedGroupId,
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

        {/* Phone Contacts Picker Modal */}
        <Modal
          visible={contactPickerOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setContactPickerOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: '75%' }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Pick Contact</Text>
                <Pressable onPress={() => setContactPickerOpen(false)}>
                  <Ionicons name="close" size={20} color={theme.textSecondary} />
                </Pressable>
              </View>
              <TextInput
                value={contactQuery}
                onChangeText={setContactQuery}
                placeholder="Search name or phone..."
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <ScrollView style={{ maxHeight: 300 }}>
                {deviceContacts
                  .filter((c) => {
                    const q = contactQuery.trim().toLowerCase();
                    if (!q) return true;
                    return c.name.toLowerCase().includes(q) || c.phone.includes(q);
                  })
                  .slice(0, 80)
                  .map((c) => {
                    const checked = Boolean(multiSelectedContacts[c.phone]);
                    return (
                      <Pressable
                        key={c.id}
                        onPress={() => {
                          setMultiSelectedContacts((prev) => {
                            const next = { ...prev };
                            if (next[c.phone]) delete next[c.phone];
                            else next[c.phone] = { name: c.name, phone: c.phone };
                            return next;
                          });
                        }}
                        style={[styles.rowBetween, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.border }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{c.name}</Text>
                          <Text style={[styles.itemSub, { color: theme.textSecondary }]}>•••• {c.phone.slice(-4)}</Text>
                        </View>
                        <Ionicons
                          name={checked ? 'checkbox' : 'square-outline'}
                          size={22}
                          color={checked ? theme.mainComp : theme.textSecondary}
                        />
                      </Pressable>
                    );
                  })}
              </ScrollView>
              <View style={styles.modalActions}>
                <Pressable
                  onPress={() => setContactPickerOpen(false)}
                  style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
                </Pressable>
                <Pressable
                  onPress={async () => {
                    const picked = Object.values(multiSelectedContacts);
                    setContactPickerOpen(false);
                    if (picked.length === 0) return;
                    if (contactPickerTarget === 'group') {
                      setGroupDraftMembers((prev) => {
                        const existingPhones = new Set(prev.map((m) => m.phone));
                        const merged = [...prev];
                        for (const p of picked) {
                          if (!existingPhones.has(p.phone)) merged.push(p);
                        }
                        return merged;
                      });
                      setTimeout(() => setGroupModal(true), 160);
                    } else {
                      for (const p of picked) {
                        await addPhoneMember(p.name, p.phone);
                      }
                      if (picked.length >= 2 && !autoGroupName.trim()) {
                        setAutoGroupName(`${picked[0].name.split(' ')[0]} & ${picked.length - 1} more`);
                      }
                    }
                  }}
                  style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
                >
                  <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                    Add Selected ({Object.keys(multiSelectedContacts).length})
                  </Text>
                </Pressable>
              </View>
            </View>
          </View>
        </Modal>

        {/* New Split Group Modal (mounted inside Split Expense) */}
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
              <Pressable
                onPress={() => {
                  setGroupModal(false);
                  openContactsPicker('group');
                }}
                style={[
                  styles.saveHandleBtn,
                  {
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 8,
                    paddingVertical: 10,
                    backgroundColor: theme.bgSubtle,
                    borderWidth: 1,
                    borderColor: theme.mainComp,
                  },
                ]}
              >
                <Ionicons name="people-outline" size={16} color={theme.mainComp} />
                <Text style={[styles.modalBtnText, { color: theme.mainComp }]}>
                  + Add Members from Contacts
                </Text>
              </Pressable>
              {groupDraftMembers.length > 0 && (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {groupDraftMembers.map((m) => (
                    <Pressable
                      key={`gm-${m.phone}`}
                      onPress={() =>
                        setGroupDraftMembers((prev) => prev.filter((x) => x.phone !== m.phone))
                      }
                      style={[
                        styles.modeChip,
                        {
                          flex: 0,
                          paddingHorizontal: 10,
                          backgroundColor: theme.mainComp,
                          borderColor: theme.mainComp,
                        },
                      ]}
                    >
                      <Text style={[styles.modeText, { color: theme.mainCompText }]}>
                        {m.name} ✕
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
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
                    for (const m of groupDraftMembers) {
                      await addPhoneMember(m.name, m.phone);
                    }
                    setGroupName('');
                    setGroupDraftMembers([]);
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

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            {mode === 'khata' ? 'Khata' : 'Split'}
          </Text>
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

      {/* Section-Specific Primary Actions (Split and Khata kept strictly separate) */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {mode === 'split' && onRecordSplit && (
          <Pressable
            onPress={() => {
              setSplitTxnId(null);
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
        {mode === 'khata' && (
          <Pressable
            onPress={() => setLendBorrowModal(true)}
            style={[
              styles.addBtn,
              { flex: 1, justifyContent: 'center', paddingVertical: 12, backgroundColor: theme.mainComp },
            ]}
          >
            <Ionicons name="swap-horizontal-outline" size={15} color={theme.mainCompText} />
            <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
              Give / Borrow
            </Text>
          </Pressable>
        )}
        {mode === 'split' && (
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
        )}
      </View>

      {mode === 'split' && groups.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {groups.map((g) => (
            <Pressable
              key={`grp-chat-${g.id}`}
              onPress={() => openGroupChat(g)}
              style={[
                styles.modeChip,
                {
                  flex: 0,
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 6,
                  paddingHorizontal: 12,
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                },
              ]}
            >
              <Ionicons name="chatbubbles-outline" size={14} color={theme.mainComp} />
              <Text style={[styles.modeText, { color: theme.textPrimary }]}>
                {g.name} • Chat
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {mode === 'split' && people.length > 0 && (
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
              Give / Borrow
            </Text>
          </View>
          <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
            Open →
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
              Add Friend from Contacts
            </Text>
            <Pressable
              onPress={async () => {
                try {
                  const perm = await Contacts.requestPermissionsAsync();
                  if (perm.status !== 'granted') {
                    setPersonError('Contacts permission denied. Please allow Contacts access.');
                    return;
                  }
                  const res = await Contacts.getContactsAsync({
                    fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
                  });
                  const list: Array<{ id: string; name: string; phone: string }> = [];
                  const seen = new Set<string>();
                  for (const c of res.data || []) {
                    const num = c.phoneNumbers?.[0]?.number;
                    if (!num) continue;
                    const digits = num.replace(/\D+/g, '');
                    if (digits.length < 7) continue;
                    const norm = normalizePhoneE164(num, personCountryCode) || digits.slice(-10);
                    if (seen.has(norm)) continue;
                    seen.add(norm);
                    list.push({
                      id: c.id || norm,
                      name: c.name || 'Contact',
                      phone: norm,
                    });
                  }
                  list.sort((a, b) => a.name.localeCompare(b.name));
                  if (list.length === 0) {
                    setPersonError('No contacts with phone numbers found.');
                    return;
                  }
                  setDeviceContacts(list);
                  setContactQuery('');
                  setContactPickerTarget('khata');
                  setAddPersonModal(false);
                  setTimeout(() => setContactPickerOpen(true), 180);
                } catch {
                  setPersonError('Unable to open Contacts.');
                }
              }}
              style={[
                styles.saveHandleBtn,
                {
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  paddingVertical: 12,
                  backgroundColor: theme.mainComp,
                },
              ]}
            >
              <Ionicons name="people-outline" size={16} color={theme.mainCompText} />
              <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                Pick Contact
              </Text>
            </Pressable>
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
            </View>
          </View>
        </View>
      </Modal>

      {/* Shared Contacts Picker Modal for Khata */}
      <Modal
        visible={contactPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setContactPickerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: '75%' }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Pick Contact</Text>
              <Pressable onPress={() => setContactPickerOpen(false)}>
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>
            <TextInput
              value={contactQuery}
              onChangeText={setContactQuery}
              placeholder="Search name or phone..."
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <ScrollView style={{ maxHeight: 320 }}>
              {deviceContacts
                .filter((c) => {
                  const q = contactQuery.trim().toLowerCase();
                  if (!q) return true;
                  return c.name.toLowerCase().includes(q) || c.phone.includes(q);
                })
                .slice(0, 80)
                .map((c) => (
                  <Pressable
                    key={`khata-c-${c.id}`}
                    onPress={async () => {
                      setContactPickerOpen(false);
                      const cleanPhone = normalizePhoneE164(c.phone, personCountryCode) || c.phone;
                      const remote = await lookupTrackerIdentity({
                        phone10: cleanPhone.replace(/\D+/g, '').slice(-10),
                      });
                      const created = await onAddPerson({
                        workspaceId,
                        name: c.name.trim(),
                        phone: cleanPhone,
                        handle: remote?.userHandle || '',
                        publicCode: remote?.publicCode || '',
                        isGuest: !remote,
                      });
                      setPersonName('');
                      setPersonPhone('');
                      openPerson(created);
                    }}
                    style={[styles.rowBetween, { paddingVertical: 10, borderTopWidth: 1, borderTopColor: theme.border }]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{c.name}</Text>
                      <Text style={[styles.itemSub, { color: theme.textSecondary }]}>•••• {c.phone.slice(-4)}</Text>
                    </View>
                    <Ionicons name="add-circle-outline" size={20} color={theme.mainComp} />
                  </Pressable>
                ))}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Split Group Local Text Chat Modal */}
      <Modal
        visible={groupChatGroup !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setGroupChatGroup(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: '78%' }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                {groupChatGroup?.name || 'Group'} Chat
              </Text>
              <Pressable onPress={() => setGroupChatGroup(null)}>
                <Ionicons name="close" size={20} color={theme.textSecondary} />
              </Pressable>
            </View>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Text-only • Stored locally on your device
            </Text>
            <ScrollView style={{ maxHeight: 280 }} contentContainerStyle={{ gap: 8 }}>
              {groupChatMessages.length === 0 ? (
                <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                  No messages in this group yet.
                </Text>
              ) : (
                groupChatMessages.map((m) => (
                  <View
                    key={m.id}
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '85%',
                      backgroundColor: theme.bgSubtle,
                      borderRadius: 14,
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontFamily: FONTS.semiBold, color: theme.textPrimary }}>
                      {m.message}
                    </Text>
                    <Text style={{ fontSize: 10, fontFamily: FONTS.medium, color: theme.textSecondary, marginTop: 2 }}>
                      {m.senderName} • {formatTime(m.createdAt)}
                    </Text>
                  </View>
                ))
              )}
            </ScrollView>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <TextInput
                value={groupChatInput}
                onChangeText={setGroupChatInput}
                placeholder="Write a message..."
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />
              <Pressable
                onPress={async () => {
                  if (!groupChatGroup) return;
                  const text = groupChatInput.trim();
                  if (!text) return;
                  await addLocalChatMessage({
                    workspaceId,
                    channelType: 'split_group',
                    channelId: groupChatGroup.id,
                    senderName: userName || 'You',
                    message: text,
                  });
                  setGroupChatInput('');
                  const msgs = await getLocalChatMessages('split_group', groupChatGroup.id).catch(() => []);
                  setGroupChatMessages(msgs);
                }}
                style={[styles.saveHandleBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Send</Text>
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
              Give or Borrow
            </Text>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Pick a friend or add a new one by phone number.
            </Text>
            <ScrollView style={{ maxHeight: 240 }} contentContainerStyle={{ gap: 8 }}>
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
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setLendBorrowModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Close</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setLendBorrowModal(false);
                  setAddPersonModal(true);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>+ Add Friend</Text>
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
