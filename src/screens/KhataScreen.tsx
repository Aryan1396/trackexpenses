import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  Linking,
  Modal,
  PermissionsAndroid,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Contacts from 'expo-contacts';
import { getNativeDeviceContacts } from '../native/tackerGesture';
import {
  Account,
  Category,
  KhataDirection,
  KhataEntry,
  KhataPerson,
  LocalChatMessage,
  PaymentMode,
  SplitExpense,
  SplitGroup,
  Transaction,
} from '../types';
import { addLocalChatMessage, getLocalChatMessages, getSettings, getSplitExpenses, updateSettings } from '../db/database';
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
  onDeletePerson?: (personId: number) => Promise<void>;
  onDeleteGroup?: (groupId: number) => Promise<void>;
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
  onDeletePerson,
  onDeleteGroup,
  mode = 'split',
  initialSplitTxn,
  onConsumeInitialSplitTxn,
  onBack,
}: KhataScreenProps) {
  const { height: winHeight } = useWindowDimensions();
  const chatBoxHeight = Math.max(380, winHeight - 310);
  const [splitOnlyIds, setSplitOnlyIds] = useState<number[]>([]);
  const [invitedIds, setInvitedIds] = useState<Record<number, boolean>>({});
  const [groupTab, setGroupTab] = useState<'chat' | 'expenses'>('chat');
  const [filter, setFilter] = useState<'all' | 'active' | 'settled'>('all');
  const [search, setSearch] = useState('');
  const [selectedPersonId, setSelectedPersonId] = useState<number | null>(null);
  const [entries, setEntries] = useState<KhataEntry[]>([]);

  const [splitModal, setSplitModal] = useState(false);
  const [splitStep, setSplitStep] = useState<1 | 2 | 3>(1);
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
  const [groupExpenses, setGroupExpenses] = useState<SplitExpense[]>([]);
  const [groupSubTab, setGroupSubTab] = useState<'chat' | 'expenses'>('chat');
  const [giveBorrowMenuOpen, setGiveBorrowMenuOpen] = useState(false);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (contactPickerOpen) {
        setContactPickerOpen(false);
        return true;
      }
      if (groupModal) {
        setGroupModal(false);
        return true;
      }
      if (splitModal) {
        setSplitModal(false);
        return true;
      }
      if (groupChatGroup) {
        setGroupChatGroup(null);
        return true;
      }
      if (selectedPersonId !== null) {
        setSelectedPersonId(null);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [contactPickerOpen, groupModal, splitModal, groupChatGroup, selectedPersonId]);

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

  useEffect(() => {
    getSettings()
      .then((cfg) => {
        if (Array.isArray(cfg.splitOnlyPersonIds)) {
          setSplitOnlyIds(cfg.splitOnlyPersonIds);
        }
      })
      .catch(() => {});
  }, []);

  const markSplitOnlyPerson = async (personId: number) => {
    setSplitOnlyIds((prev) => {
      if (prev.includes(personId)) return prev;
      const next = [...prev, personId];
      updateSettings({ splitOnlyPersonIds: next }).catch(() => {});
      return next;
    });
  };

  const unmarkSplitOnlyPerson = async (personId: number) => {
    setSplitOnlyIds((prev) => {
      if (!prev.includes(personId)) return prev;
      const next = prev.filter((id) => id !== personId);
      updateSettings({ splitOnlyPersonIds: next }).catch(() => {});
      return next;
    });
  };

  const filteredPeople = useMemo(() => {
    const q = search.trim().toLowerCase();
    const splitSet = new Set(splitOnlyIds);
    return people.filter((p) => {
      if (splitSet.has(p.id)) return false;
      if (filter === 'active' && p.netBalancePaise === 0) return false;
      if (filter === 'settled' && p.netBalancePaise !== 0) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.phone.includes(q)) return false;
      return true;
    });
  }, [people, filter, search, splitOnlyIds]);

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
    setGroupSubTab('chat');
    setGroupChatInput('');
    const [msgs, exps] = await Promise.all([
      getLocalChatMessages('split_group', group.id).catch(() => []),
      getSplitExpenses(workspaceId, group.id).catch(() => []),
    ]);
    setGroupChatMessages(msgs);
    setGroupExpenses(exps);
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
    await markSplitOnlyPerson(created.id);
    setSplitSelectedIds((prev) => [...prev, created.id]);
    setSplitMemberInput('');
    setSplitInvitePendingName(remote ? '' : label);
  };

  const openContactsPicker = async (target: 'split' | 'group' | 'khata' = 'split') => {
    try {
      setSplitError('');
      setPersonError('');
      setContactsDeniedForever(false);

      let granted = false;
      let canAskAgain = true;
      if (Platform.OS === 'android') {
        const res = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_CONTACTS);
        granted = res === PermissionsAndroid.RESULTS.GRANTED;
        canAskAgain = res !== PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN;
      }
      if (!granted) {
        const perm = await Contacts.requestPermissionsAsync();
        granted = perm.status === 'granted';
        canAskAgain = perm.canAskAgain;
      }
      if (!granted) {
        setContactsDeniedForever(!canAskAgain);
        const msg = 'Contacts permission denied. Allow Contacts access in Settings to pick friends.';
        setSplitError(msg);
        setPersonError(msg);
        Alert.alert('Contacts Permission Required', msg, [
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
          { text: 'Cancel', style: 'cancel' },
        ]);
        return;
      }

      const list: Array<{ id: string; name: string; phone: string }> = [];
      const seen = new Set<string>();

      const nativeContacts = await getNativeDeviceContacts();
      if (nativeContacts && nativeContacts.length > 0) {
        for (let i = 0; i < nativeContacts.length; i++) {
          const nc = nativeContacts[i];
          const digits = (nc.phone || '').replace(/\D+/g, '');
          if (digits.length < 7) continue;
          const normalized = normalizePhone10(nc.phone) || digits.slice(-10);
          if (seen.has(normalized)) continue;
          seen.add(normalized);
          list.push({
            id: `nc-${i}-${normalized}`,
            name: (nc.name || normalized).trim(),
            phone: normalized,
          });
        }
      }

      if (list.length === 0) {
        const res = await Contacts.getContactsAsync({
          fields: [Contacts.Fields.Name, Contacts.Fields.PhoneNumbers],
        });
        for (const c of res.data || []) {
          const phoneList = c.phoneNumbers || [];
          for (const ph of phoneList) {
            const num = ph?.number;
            if (!num) continue;
            const digits = num.replace(/\D+/g, '');
            if (digits.length < 7) continue;
            const normalized = normalizePhone10(num) || digits.slice(-10);
            if (seen.has(normalized)) continue;
            seen.add(normalized);
            list.push({
              id: `${c.id || normalized}-${normalized}`,
              name: (c.name || normalized).trim(),
              phone: normalized,
            });
            break;
          }
        }
      }

      list.sort((a, b) => a.name.localeCompare(b.name));
      if (list.length === 0) {
        const msg = 'No contacts with valid phone numbers found on device.';
        setSplitError(msg);
        setPersonError(msg);
        Alert.alert('No Contacts Found', msg);
        return;
      }
      setDeviceContacts(list);
      setContactQuery('');
      setMultiSelectedContacts({});
      setContactPickerTarget(target);
      setAddPersonModal(false);
      setGroupModal(false);
      setContactPickerOpen(true);
    } catch (err: any) {
      const msg = err?.message || 'Unable to load contacts on this device.';
      setSplitError(msg);
      setPersonError(msg);
      Alert.alert('Contacts Error', msg);
    }
  };

  if (contactPickerOpen) {
    const filteredContacts = deviceContacts
      .filter((c) => {
        const q = contactQuery.trim().toLowerCase();
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || c.phone.includes(q);
      })
      .slice(0, 100);
    return (
      <View style={styles.container}>
        <View style={styles.rowBetween}>
          <Pressable
            onPress={() => setContactPickerOpen(false)}
            style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
            <Text style={[styles.backText, { color: theme.textPrimary }]}>Back</Text>
          </Pressable>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            {contactPickerTarget === 'khata' ? 'Pick Contact' : 'Select Friends'}
          </Text>
        </View>

        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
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
          {contactPickerTarget !== 'khata' && Object.keys(multiSelectedContacts).length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 4 }}
            >
              {Object.values(multiSelectedContacts).map((m) => (
                <Pressable
                  key={`picked-${m.phone}`}
                  onPress={() =>
                    setMultiSelectedContacts((prev) => {
                      const next = { ...prev };
                      delete next[m.phone];
                      return next;
                    })
                  }
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 6,
                    backgroundColor: theme.mainComp,
                    paddingHorizontal: 10,
                    paddingVertical: 6,
                    borderRadius: 999,
                  }}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: theme.mainCompText }}>
                    {m.name.split(' ')[0]} ✕
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          {filteredContacts.length === 0 ? (
            <Text style={[styles.itemSub, { color: theme.textSecondary, paddingVertical: 14 }]}>
              No matching contacts found.
            </Text>
          ) : (
            filteredContacts.map((c) => {
              const checked = Boolean(multiSelectedContacts[c.phone]);
              return (
                <Pressable
                  key={c.id}
                  onPress={async () => {
                    if (contactPickerTarget === 'khata') {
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
                      await unmarkSplitOnlyPerson(created.id);
                      setPersonName('');
                      setPersonPhone('');
                      openPerson(created);
                      return;
                    }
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
                  {contactPickerTarget === 'khata' ? (
                    <Ionicons name="add-circle-outline" size={20} color={theme.mainComp} />
                  ) : (
                    <Ionicons
                      name={checked ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={checked ? theme.mainComp : theme.textSecondary}
                    />
                  )}
                </Pressable>
              );
            })
          )}
          {contactPickerTarget !== 'khata' && (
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
                    setGroupModal(true);
                  } else {
                    for (const p of picked) {
                      await addPhoneMember(p.name, p.phone);
                    }
                    if (picked.length >= 2 && !autoGroupName.trim()) {
                      setAutoGroupName(`${picked[0].name.split(' ')[0]} & ${picked.length - 1} more`);
                    }
                    setSplitModal(true);
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>
                  Add Selected ({Object.keys(multiSelectedContacts).length})
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    );
  }

  if (selectedPerson) {
    const bal = selectedPerson.netBalancePaise;
    const timeline = [
      ...entries.map((e) => ({ kind: 'entry' as const, createdAt: e.createdAt, entry: e })),
      ...chatMessages.map((m) => ({ kind: 'msg' as const, createdAt: m.createdAt, msg: m })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return (
      <View style={[styles.container, { gap: 12 }]}>
        {/* Google Pay-style Friend Header */}
        <View style={styles.rowBetween}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
            <Pressable
              onPress={() => setSelectedPersonId(null)}
              style={[
                styles.backBtn,
                { backgroundColor: theme.bgCard, borderColor: theme.border, paddingHorizontal: 10 },
              ]}
            >
              <Ionicons name="arrow-back" size={18} color={theme.textPrimary} />
            </Pressable>
            <View style={[styles.avatarCircle, { backgroundColor: `${theme.mainComp}22`, borderColor: theme.border }]}>
              <Text style={[styles.avatarText, { color: theme.mainComp }]}>
                {selectedPerson.name.trim().charAt(0).toUpperCase() || '?'}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.itemTitle, { color: theme.textPrimary, fontSize: 16 }]} numberOfLines={1}>
                {selectedPerson.name}
              </Text>
              {selectedPerson.phone ? (
                <Text style={[styles.itemSub, { color: theme.textSecondary }]} numberOfLines={1}>
                  {selectedPerson.phone}
                </Text>
              ) : null}
            </View>
          </View>
          <Pressable
            onPress={shareStatement}
            style={[
              styles.shareBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Ionicons name="share-social-outline" size={15} color={theme.mainComp} />
            <Text style={[styles.backText, { color: theme.mainComp }]}>Remind</Text>
          </Pressable>
        </View>

        {/* Unified Chronological Chat + Transaction Timeline */}
        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, height: chatBoxHeight, padding: 12 }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, flexGrow: 1 }}>
          {timeline.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary, paddingVertical: 30 }]}>
              No transactions or messages yet. Tap "Give / Borrow" or write a message below.
            </Text>
          ) : (
            timeline.map((item) => {
              if (item.kind === 'msg') {
                const m = item.msg;
                return (
                  <View
                    key={`kmsg-${m.id}`}
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '82%',
                      backgroundColor: theme.mainComp,
                      borderRadius: 16,
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontFamily: FONTS.semiBold, color: theme.mainCompText }}>
                      {m.message}
                    </Text>
                    <Text style={{ fontSize: 10, fontFamily: FONTS.medium, color: theme.mainCompText, opacity: 0.78, marginTop: 2, alignSelf: 'flex-end' }}>
                      {formatTime(m.createdAt)}
                    </Text>
                  </View>
                );
              }
              const e = item.entry;
              const isOutgoing = e.direction === 'you_gave' || e.direction === 'you_repaid';
              const cardTitle =
                e.direction === 'you_gave'
                  ? `You gave ${selectedPerson.name.split(' ')[0]}`
                  : e.direction === 'you_received'
                  ? `${selectedPerson.name.split(' ')[0]} paid you`
                  : e.direction === 'you_borrowed'
                  ? `Borrowed from ${selectedPerson.name.split(' ')[0]}`
                  : `Repaid ${selectedPerson.name.split(' ')[0]}`;
              return (
                <View
                  key={`kentry-${e.id}`}
                  style={{
                    alignSelf: isOutgoing ? 'flex-end' : 'flex-start',
                    width: '78%',
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 13, fontFamily: FONTS.bold, color: theme.textPrimary }}>
                    {cardTitle}
                  </Text>
                  {e.note ? (
                    <Text style={{ fontSize: 12, fontFamily: FONTS.medium, color: theme.textSecondary }}>
                      {e.note}
                    </Text>
                  ) : null}
                  <Text style={{ fontSize: 22, fontFamily: FONTS.extraBold, color: theme.textPrimary, marginVertical: 2 }}>
                    {formatPaise(e.amountPaise, currency)}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Ionicons
                      name="checkmark-circle"
                      size={14}
                      color={isOutgoing ? theme.income : '#D97706'}
                    />
                    <Text style={{ fontSize: 11, fontFamily: FONTS.semiBold, color: theme.textSecondary }}>
                      {e.paymentMode === 'UPI' ? 'Bank' : e.paymentMode} • {e.date}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
          </ScrollView>
        </View>

        {/* Google Pay-style Bottom Bar: [Give / Borrow] [Message... ▷] */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable
            onPress={() => setGiveBorrowMenuOpen(true)}
            style={{
              backgroundColor: theme.mainComp,
              borderRadius: 22,
              paddingHorizontal: 14,
              paddingVertical: 11,
            }}
          >
            <Text style={{ fontSize: 13, fontFamily: FONTS.bold, color: theme.mainCompText }}>
              Give / Borrow
            </Text>
          </Pressable>
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: theme.bgCard,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 22,
              paddingHorizontal: 14,
              paddingVertical: 4,
              gap: 6,
            }}
          >
            <TextInput
              value={chatInput}
              onChangeText={setChatInput}
              placeholder="Message..."
              placeholderTextColor={theme.textSecondary}
              style={{ flex: 1, fontSize: 13, fontFamily: FONTS.medium, color: theme.textPrimary, paddingVertical: 6 }}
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
              hitSlop={8}
            >
              <Ionicons name="send" size={18} color={theme.mainComp} />
            </Pressable>
          </View>
        </View>

        {/* Give / Borrow Action Picker Modal */}
        <Modal
          visible={giveBorrowMenuOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setGiveBorrowMenuOpen(false)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Record with {selectedPerson.name}
              </Text>
              {(
                [
                  { dir: 'you_gave', label: 'You gave money', color: theme.expense },
                  { dir: 'you_received', label: 'You received payment', color: theme.income },
                  { dir: 'you_borrowed', label: 'You borrowed money', color: theme.expense },
                  { dir: 'you_repaid', label: 'You repaid loan', color: theme.income },
                ] as Array<{ dir: KhataDirection; label: string; color: string }>
              ).map((opt) => (
                <Pressable
                  key={opt.dir}
                  onPress={() => {
                    setGiveBorrowMenuOpen(false);
                    setEntryModal(opt.dir);
                  }}
                  style={[styles.rowBetween, { paddingVertical: 12, borderTopWidth: 1, borderTopColor: theme.border }]}
                >
                  <Text style={[styles.itemTitle, { color: opt.color }]}>{opt.label}</Text>
                  <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                </Pressable>
              ))}
              <Pressable
                onPress={() => setGiveBorrowMenuOpen(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border, flex: 0 }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
            </View>
          </View>
        </Modal>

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

  if (groupChatGroup && !splitModal) {
    const grpTimeline = [
      ...groupExpenses.map((se) => ({ kind: 'split' as const, createdAt: se.createdAt, split: se })),
      ...groupChatMessages.map((m) => ({ kind: 'msg' as const, createdAt: m.createdAt, msg: m })),
    ].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    return (
      <View style={[styles.container, { gap: 12 }]}>
        {/* Google Pay-style Group Header */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable
            onPress={() => setGroupChatGroup(null)}
            style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border, paddingHorizontal: 10 }]}
          >
            <Ionicons name="arrow-back" size={18} color={theme.textPrimary} />
          </Pressable>
          <View style={[styles.avatarCircle, { backgroundColor: `${theme.mainComp}22`, borderColor: theme.border }]}>
            <Text style={[styles.avatarText, { color: theme.mainComp }]}>
              {groupChatGroup.name.trim().charAt(0).toUpperCase() || 'G'}
            </Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.itemTitle, { color: theme.textPrimary, fontSize: 16 }]} numberOfLines={1}>
              {groupChatGroup.name}
            </Text>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Split Group • {groupExpenses.length} expense{groupExpenses.length === 1 ? '' : 's'}
            </Text>
          </View>
          {onDeleteGroup && (
            <Pressable
              onPress={() => {
                Alert.alert('Delete Group', `Delete "${groupChatGroup.name}"?`, [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Delete',
                    style: 'destructive',
                    onPress: async () => {
                      const gid = groupChatGroup.id;
                      setGroupChatGroup(null);
                      await onDeleteGroup(gid);
                    },
                  },
                ]);
              }}
              hitSlop={8}
            >
              <Ionicons name="trash-outline" size={18} color={theme.expense} />
            </Pressable>
          )}
        </View>

        {/* Chat | Expenses Tabs */}
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: theme.border }}>
          {(['chat', 'expenses'] as const).map((tab) => {
            const active = groupTab === tab;
            return (
              <Pressable
                key={tab}
                onPress={() => setGroupTab(tab)}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  alignItems: 'center',
                  borderBottomWidth: 2.5,
                  borderBottomColor: active ? theme.mainComp : 'transparent',
                }}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontFamily: active ? FONTS.extraBold : FONTS.semiBold,
                    color: active ? theme.textPrimary : theme.textSecondary,
                  }}
                >
                  {tab === 'chat' ? 'Chat' : 'Expenses'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {groupTab === 'expenses' ? (
          <View style={{ flex: 1, gap: 12 }}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: theme.bgCard,
                  borderColor: theme.border,
                  flexDirection: 'row',
                  paddingVertical: 16,
                },
              ]}
            >
              <View style={{ flex: 1, alignItems: 'center', borderRightWidth: 1, borderRightColor: theme.border }}>
                <Text style={{ fontSize: 22, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                  {formatPaise(0, currency)}
                </Text>
                <Text style={{ fontSize: 11, fontFamily: FONTS.medium, color: theme.textSecondary, marginTop: 2 }}>
                  Owed by you
                </Text>
              </View>
              <View style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 22, fontFamily: FONTS.extraBold, color: theme.income }}>
                  {formatPaise(
                    groupExpenses.reduce((s, se) => s + Math.max(0, se.totalPaise - se.yourSharePaise), 0),
                    currency
                  )}
                </Text>
                <Text style={{ fontSize: 11, fontFamily: FONTS.medium, color: theme.textSecondary, marginTop: 2 }}>
                  Owed to you
                </Text>
              </View>
            </View>

            <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, minHeight: Math.max(260, chatBoxHeight - 110) }]}>
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                {groupExpenses.length === 0 ? (
                  <Text style={[styles.emptyText, { color: theme.textSecondary, paddingVertical: 24 }]}>
                    No expenses in this group yet.
                  </Text>
                ) : (
                  groupExpenses.map((se, idx) => (
                    <View
                      key={`gexp-${se.id}`}
                      style={[
                        styles.itemRow,
                        idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>{se.title}</Text>
                        <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                          Total {formatPaise(se.totalPaise, currency)} • Your share {formatPaise(se.yourSharePaise, currency)} • {se.method}
                        </Text>
                      </View>
                      <Text style={[styles.itemAmt, { color: theme.income }]}>
                        {formatPaise(Math.max(0, se.totalPaise - se.yourSharePaise), currency)}
                      </Text>
                    </View>
                  ))
                )}
              </ScrollView>
            </View>
          </View>
        ) : (
        /* Unified Split Requests + Text Chat Timeline */
        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, height: chatBoxHeight, padding: 12 }]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10, flexGrow: 1 }}>
          {grpTimeline.length === 0 ? (
            <Text style={[styles.emptyText, { color: theme.textSecondary, paddingVertical: 30 }]}>
              No split requests or messages yet. Tap "Split expense" or send a message below.
            </Text>
          ) : (
            grpTimeline.map((item) => {
              if (item.kind === 'msg') {
                const m = item.msg;
                return (
                  <View
                    key={`gmsg-${m.id}`}
                    style={{
                      alignSelf: 'flex-end',
                      maxWidth: '82%',
                      backgroundColor: theme.mainComp,
                      borderRadius: 16,
                      paddingHorizontal: 14,
                      paddingVertical: 9,
                    }}
                  >
                    <Text style={{ fontSize: 13, fontFamily: FONTS.semiBold, color: theme.mainCompText }}>
                      {m.message}
                    </Text>
                    <Text style={{ fontSize: 10, fontFamily: FONTS.medium, color: theme.mainCompText, opacity: 0.78, marginTop: 2, alignSelf: 'flex-end' }}>
                      {formatTime(m.createdAt)}
                    </Text>
                  </View>
                );
              }
              const se = item.split;
              return (
                <View
                  key={`gsp-${se.id}`}
                  style={{
                    alignSelf: 'flex-start',
                    width: '82%',
                    backgroundColor: theme.bgSubtle,
                    borderColor: theme.border,
                    borderWidth: 1,
                    borderRadius: 18,
                    padding: 14,
                    gap: 4,
                  }}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: theme.textSecondary }}>
                    Split request • {se.title}
                  </Text>
                  <Text style={{ fontSize: 22, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                    {formatPaise(se.totalPaise, currency)}
                  </Text>
                  <Text style={{ fontSize: 11, fontFamily: FONTS.semiBold, color: theme.textSecondary }}>
                    Your share: {formatPaise(se.yourSharePaise, currency)} • {se.method}
                  </Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 }}>
                    <Ionicons name="checkmark-circle" size={14} color={theme.income} />
                    <Text style={{ fontSize: 11, fontFamily: FONTS.semiBold, color: theme.textSecondary }}>
                      Split • {se.date}
                    </Text>
                  </View>
                </View>
              );
            })
          )}
          </ScrollView>
        </View>
        )}

        {/* Google Pay-style Bottom Bar: [Split expense] [Message... ▷] */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          {onRecordSplit && (
            <Pressable
              onPress={() => {
                setSplitTxnId(null);
                setSplitGroupId(groupChatGroup.id);
                setSplitSelectedIds([]);
                setSplitMemberInput('');
                setSplitInvitePendingName('');
                setSplitMethod('equal');
                setSplitValues({});
                setSplitError('');
                setSplitTitle('');
                setSplitAmt('');
                setSplitStep(1);
                setSplitModal(true);
              }}
              style={{
                backgroundColor: theme.mainComp,
                borderRadius: 22,
                paddingHorizontal: 14,
                paddingVertical: 11,
              }}
            >
              <Text style={{ fontSize: 13, fontFamily: FONTS.bold, color: theme.mainCompText }}>
                Split expense
              </Text>
            </Pressable>
          )}
          <View
            style={{
              flex: 1,
              flexDirection: 'row',
              alignItems: 'center',
              backgroundColor: theme.bgCard,
              borderColor: theme.border,
              borderWidth: 1,
              borderRadius: 22,
              paddingHorizontal: 14,
              paddingVertical: 4,
              gap: 6,
            }}
          >
            <TextInput
              value={groupChatInput}
              onChangeText={setGroupChatInput}
              placeholder="Message..."
              placeholderTextColor={theme.textSecondary}
              style={{ flex: 1, fontSize: 13, fontFamily: FONTS.medium, color: theme.textPrimary, paddingVertical: 6 }}
            />
            <Pressable
              onPress={async () => {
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
              hitSlop={8}
            >
              <Ionicons name="send" size={18} color={theme.mainComp} />
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  if (splitModal) {
    const selectedPeople = verifiedPeople.filter((p) => splitSelectedIds.includes(p.id));
    let parsedTotalPaise = 0;
    try {
      parsedTotalPaise = parseStrictRupeesToPaise(splitAmt, 'Total');
    } catch {
      parsedTotalPaise = 0;
    }
    const toVal = (raw: string | undefined) => {
      const n = parseFloat(raw ?? '') || 0;
      return splitMethod === 'exact' ? toPaise(n) : n;
    };
    let livePreview: ReturnType<typeof calculateSplitBreakdown> | null = null;
    if (parsedTotalPaise > 0 && selectedPeople.length > 0) {
      try {
        livePreview = calculateSplitBreakdown({
          totalPaise: parsedTotalPaise,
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
      } catch {
        livePreview = null;
      }
    }

    const handleSaveSplit = async () => {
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
      if (resolvedGroupId == null && selectedPeople.length >= 1 && onCreateGroup) {
        const fallbackGrpName =
          autoGroupName.trim() ||
          splitTitle.trim() ||
          selectedPeople.map((p) => p.name.split(' ')[0]).join(' & ');
        const createdGrp = await onCreateGroup({
          workspaceId,
          name: fallbackGrpName,
        });
        resolvedGroupId = createdGrp.id;
        setSplitGroupId(createdGrp.id);
        setAutoGroupName('');
      }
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
        const guestNames = selectedPeople.filter((p) => p.isGuest).map((p) => p.name);
        const titleLabel = splitTitle.trim() || 'Shared Expense';
        setSplitTxnId(null);
        setSplitModal(false);
        setSplitStep(1);
        if (guestNames.length > 0) {
          Alert.alert(
            'Split Request Sent!',
            `${guestNames.join(', ')} ${guestNames.length === 1 ? 'is' : 'are'} not on Tracker yet. Share via WhatsApp?`,
            [
              { text: 'Done', style: 'cancel' },
              {
                text: 'Share on WhatsApp',
                onPress: () => {
                  Share.share({
                    message: buildShareInviteMessage({
                      inviterName: userHandle ? `@${userHandle}` : 'Your friend',
                      handle: userHandle,
                      publicCode,
                      contextLabel: `${titleLabel} (${formatPaise(totalPaise, currency)})`,
                    }),
                  }).catch(() => {});
                },
              },
            ]
          );
        }
      } catch (err: any) {
        setSplitError(err?.message || 'Invalid split values.');
      }
    };

    return (
      <View style={[styles.container, { gap: 14 }]}>
        <View style={styles.rowBetween}>
          <Pressable
            onPress={() => {
              setSplitError('');
              if (splitStep > 1) {
                setSplitStep((s) => (s === 3 ? 2 : 1));
              } else {
                setSplitTxnId(null);
                setSplitModal(false);
              }
            }}
            style={[styles.backBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
          >
            <Ionicons name="arrow-back" size={16} color={theme.textPrimary} />
            <Text style={[styles.backText, { color: theme.textPrimary }]}>
              {splitStep > 1 ? 'Back' : 'Cancel'}
            </Text>
          </Pressable>
          <Text style={[styles.itemSub, { color: theme.textSecondary, fontFamily: FONTS.bold }]}>
            Step {splitStep} of 3
          </Text>
        </View>

        {splitStep === 1 ? (
          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, padding: 22, gap: 18, alignItems: 'center' }]}>
            <Text style={[styles.itemSub, { color: theme.textSecondary, fontFamily: FONTS.bold }]}>
              Enter amount to split
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
              <Text style={{ fontSize: 32, fontFamily: FONTS.extraBold, color: theme.textSecondary }}>
                {currency}
              </Text>
              <TextInput
                value={splitAmt}
                onChangeText={(t) => {
                  setSplitError('');
                  setSplitAmt(sanitizeAmountInput(t));
                }}
                keyboardType="numeric"
                placeholder="0"
                placeholderTextColor={theme.textSecondary}
                style={{
                  fontSize: 40,
                  fontFamily: FONTS.extraBold,
                  color: theme.textPrimary,
                  minWidth: 110,
                  textAlign: 'center',
                }}
              />
            </View>
            <TextInput
              value={splitTitle}
              onChangeText={setSplitTitle}
              placeholder="What's this for? (e.g. Dinner, Trip)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { width: '100%', textAlign: 'center', backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            {splitError ? (
              <Text style={[styles.errorText, { color: theme.expense }]}>{splitError}</Text>
            ) : null}
            <Pressable
              onPress={() => {
                if (parsedTotalPaise <= 0) {
                  setSplitError('Please enter an amount greater than 0.');
                  return;
                }
                setSplitError('');
                setSplitStep(2);
              }}
              style={[styles.addBtn, { width: '100%', justifyContent: 'center', paddingVertical: 13, backgroundColor: theme.mainComp }]}
            >
              <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>Next →</Text>
            </Pressable>
          </View>
        ) : splitStep === 2 ? (
          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, padding: 18, gap: 16 }]}>
            <Text style={[styles.pageTitle, { color: theme.textPrimary, fontSize: 18 }]}>
              Select members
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
                  paddingVertical: 12,
                  backgroundColor: theme.bgSubtle,
                  borderWidth: 1,
                  borderColor: theme.mainComp,
                },
              ]}
            >
              <Ionicons name="people-outline" size={18} color={theme.mainComp} />
              <Text style={[styles.modalBtnText, { color: theme.mainComp }]}>
                + Pick from Contacts
              </Text>
            </Pressable>

            {selectedPeople.length > 0 && (
              <View style={{ gap: 8 }}>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {selectedPeople.length + 1} members (You + {selectedPeople.length})
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
                  <View style={{ alignItems: 'center', gap: 4 }}>
                    <View style={[styles.avatarCircle, { backgroundColor: theme.mainComp }]}>
                      <Text style={[styles.avatarText, { color: theme.mainCompText }]}>Y</Text>
                    </View>
                    <Text style={{ fontSize: 11, fontFamily: FONTS.semiBold, color: theme.textPrimary }}>You</Text>
                  </View>
                  {selectedPeople.map((p) => (
                    <Pressable
                      key={`sel-av-${p.id}`}
                      onPress={() => setSplitSelectedIds((prev) => prev.filter((id) => id !== p.id))}
                      style={{ alignItems: 'center', gap: 4 }}
                    >
                      <View style={[styles.avatarCircle, { backgroundColor: `${theme.mainComp}22`, borderColor: theme.border }]}>
                        <Text style={[styles.avatarText, { color: theme.mainComp }]}>
                          {(p.name.trim()[0] || '?').toUpperCase()}
                        </Text>
                      </View>
                      <Text style={{ fontSize: 11, fontFamily: FONTS.semiBold, color: theme.textPrimary }}>
                        {p.name.split(' ')[0]} ✕
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              </View>
            )}

            <TextInput
              value={autoGroupName}
              onChangeText={setAutoGroupName}
              placeholder="Name your group (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />

            {splitError ? (
              <Text style={[styles.errorText, { color: theme.expense }]}>{splitError}</Text>
            ) : null}

            <Pressable
              onPress={() => {
                if (selectedPeople.length === 0) {
                  setSplitError('Pick at least one friend from Contacts.');
                  return;
                }
                setSplitError('');
                setSplitStep(3);
              }}
              style={[styles.addBtn, { width: '100%', justifyContent: 'center', paddingVertical: 13, backgroundColor: theme.mainComp }]}
            >
              <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>Next →</Text>
            </Pressable>
          </View>
        ) : (
          <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border, padding: 18, gap: 14 }]}>
            <View style={{ alignItems: 'center', gap: 6 }}>
              <Text style={[styles.itemSub, { color: theme.textSecondary }]}>Enter amount to split</Text>
              <Text style={{ fontSize: 30, fontFamily: FONTS.extraBold, color: theme.textPrimary }}>
                {formatPaise(parsedTotalPaise, currency)}
              </Text>
              {splitTitle.trim() ? (
                <View style={{ backgroundColor: theme.bgSubtle, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999 }}>
                  <Text style={{ fontSize: 12, fontFamily: FONTS.semiBold, color: theme.textPrimary }}>
                    {splitTitle.trim()}
                  </Text>
                </View>
              ) : null}
            </View>

            <View style={{ flexDirection: 'row', gap: 6 }}>
              {(
                [
                  { id: 'equal', label: 'Equally' },
                  { id: 'exact', label: '123' },
                  { id: 'shares', label: 'Shares' },
                  { id: 'percentage', label: '%' },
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

            <View style={{ gap: 10 }}>
              <Pressable
                onPress={() => setSplitIncludeYou((v) => !v)}
                style={styles.rowBetween}
              >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons
                    name={splitIncludeYou ? 'checkbox' : 'square-outline'}
                    size={20}
                    color={splitIncludeYou ? theme.mainComp : theme.textSecondary}
                  />
                  <View style={[styles.avatarCircle, { width: 32, height: 32, borderRadius: 16, backgroundColor: theme.mainComp }]}>
                    <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: theme.mainCompText }}>Y</Text>
                  </View>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>You</Text>
                </View>
                {splitMethod === 'equal' ? (
                  <Text style={[styles.itemAmt, { color: theme.textPrimary }]}>
                    {livePreview ? formatPaise(livePreview.yourExpensePaise, currency) : `${currency}0`}
                  </Text>
                ) : (
                  <TextInput
                    value={splitValues.you ?? ''}
                    onChangeText={(t) => {
                      setSplitError('');
                      setSplitValues((prev) => ({ ...prev, you: sanitizeAmountInput(t) }));
                    }}
                    keyboardType="numeric"
                    placeholder={splitMethod === 'percentage' ? '%' : splitMethod === 'shares' ? '1' : `${currency} 0`}
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { width: 96, paddingVertical: 6, textAlign: 'right', backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                )}
              </Pressable>

              {selectedPeople.map((p) => {
                const key = `person:${p.id}`;
                const shareRow = livePreview?.allocations.find((s) => s.participantId === key);
                return (
                  <View key={`row-${p.id}`} style={styles.rowBetween}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
                      <Ionicons name="checkbox" size={20} color={theme.mainComp} />
                      <View style={[styles.avatarCircle, { width: 32, height: 32, borderRadius: 16, backgroundColor: `${theme.mainComp}22`, borderColor: theme.border }]}>
                        <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: theme.mainComp }}>
                          {(p.name.trim()[0] || '?').toUpperCase()}
                        </Text>
                      </View>
                      <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                        {p.name}
                      </Text>
                    </View>
                    {splitMethod === 'equal' ? (
                      <Text style={[styles.itemAmt, { color: theme.textPrimary }]}>
                        {shareRow ? formatPaise(shareRow.sharePaise, currency) : `${currency}0`}
                      </Text>
                    ) : (
                      <TextInput
                        value={splitValues[key] ?? ''}
                        onChangeText={(t) => {
                          setSplitError('');
                          setSplitValues((prev) => ({ ...prev, [key]: sanitizeAmountInput(t) }));
                        }}
                        keyboardType="numeric"
                        placeholder={splitMethod === 'percentage' ? '%' : splitMethod === 'shares' ? '1' : `${currency} 0`}
                        placeholderTextColor={theme.textSecondary}
                        style={[
                          styles.input,
                          { width: 96, paddingVertical: 6, textAlign: 'right', backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                        ]}
                      />
                    )}
                  </View>
                );
              })}
            </View>

            {splitError ? (
              <Text style={[styles.errorText, { color: theme.expense }]}>{splitError}</Text>
            ) : null}

            <Pressable
              onPress={handleSaveSplit}
              style={[styles.addBtn, { width: '100%', justifyContent: 'center', paddingVertical: 13, backgroundColor: theme.mainComp }]}
            >
              <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>Send request</Text>
            </Pressable>
          </View>
        )}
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
        {mode === 'split' ? (
          <Pressable
            onPress={() => {
              setSplitTxnId(null);
              setSplitGroupId(null);
              setSplitSelectedIds([]);
              setSplitMemberInput('');
              setSplitInvitePendingName('');
              setSplitMethod('equal');
              setSplitValues({});
              setSplitError('');
              setSplitTitle('');
              setSplitAmt('');
              setAutoGroupName('');
              setSplitStep(1);
              setSplitModal(true);
            }}
            style={[
              styles.addBtn,
              { flex: 1, justifyContent: 'center', paddingVertical: 12, backgroundColor: theme.mainComp },
            ]}
          >
            <Ionicons name="add-circle-outline" size={16} color={theme.mainCompText} />
            <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
              + New Split
            </Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => openContactsPicker('khata')}
            style={[
              styles.addBtn,
              { flex: 1, justifyContent: 'center', paddingVertical: 12, backgroundColor: theme.mainComp },
            ]}
          >
            <Ionicons name="person-add-outline" size={16} color={theme.mainCompText} />
            <Text style={[styles.addBtnText, { color: theme.mainCompText }]}>
              + Add Friend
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

      <TextInput
        value={search}
        onChangeText={setSearch}
        placeholder={mode === 'split' ? 'Search split groups...' : 'Search friends or phone...'}
        placeholderTextColor={theme.textSecondary}
        style={[
          styles.input,
          { backgroundColor: theme.bgCard, borderColor: theme.border, color: theme.textPrimary },
        ]}
      />

      {mode === 'khata' && (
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
      )}

      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        {mode === 'split' ? (
          (() => {
            const q = search.trim().toLowerCase();
            const filteredGroups = q
              ? groups.filter((g) => g.name.toLowerCase().includes(q))
              : groups;
            if (filteredGroups.length === 0) {
              return (
                <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
                  No split groups yet. Tap "+ Add Friend & Split" to create a group.
                </Text>
              );
            }
            return filteredGroups.map((g, idx) => (
              <Pressable
                key={`split-grp-${g.id}`}
                onPress={() => openGroupChat(g)}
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
                      {(g.name.trim()[0] || 'G').toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                      {g.name}
                    </Text>
                    <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                      Split Group • Tap to open chat
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Ionicons name="chevron-forward" size={16} color={theme.textSecondary} />
                  {onDeleteGroup && (
                    <Pressable
                      onPress={() => {
                        Alert.alert('Delete Group', `Delete "${g.name}"?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => onDeleteGroup(g.id),
                          },
                        ]);
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={16} color={theme.textSecondary} />
                    </Pressable>
                  )}
                </View>
              </Pressable>
            ));
          })()
        ) : filteredPeople.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No friends yet. Tap "+ Add Friend" to start a Khata chat.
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
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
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
                  {onDeletePerson && (
                    <Pressable
                      onPress={() => {
                        Alert.alert('Delete Contact', `Remove ${p.name} and their history?`, [
                          { text: 'Cancel', style: 'cancel' },
                          {
                            text: 'Delete',
                            style: 'destructive',
                            onPress: () => onDeletePerson(p.id),
                          },
                        ]);
                      }}
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={16} color={theme.textSecondary} />
                    </Pressable>
                  )}
                </View>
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
              onPress={() => openContactsPicker('khata')}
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
