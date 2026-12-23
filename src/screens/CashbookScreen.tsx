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
  BusinessParty,
  BusinessPartyEntry,
  DailyClosing,
  Transaction,
} from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, toPaise } from '../domain/money';
import {
  buildOutstandingPartiesCsv,
  calculateDailyCashSummary,
} from '../domain/cashbook';
import { sanitizeAmountInput, toDateKey } from '../utils/format';

interface CashbookScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  businessName: string;
  openingCashPaise: number;
  transactions: Transaction[];
  parties: BusinessParty[];
  partyEntries: BusinessPartyEntry[];
  closings: DailyClosing[];
  onSaveClosing: (input: {
    workspaceId: number;
    date: string;
    openingCashPaise: number;
    expectedClosingPaise: number;
    countedCashRupees: number;
    note?: string;
  }) => Promise<void>;
  onBack: () => void;
}

export function CashbookScreen({
  theme,
  currency,
  workspaceId,
  businessName,
  openingCashPaise,
  transactions,
  parties,
  partyEntries,
  closings,
  onSaveClosing,
  onBack,
}: CashbookScreenProps) {
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const [closingModal, setClosingModal] = useState(false);
  const [countedText, setCountedText] = useState('');
  const [closingNote, setClosingNote] = useState('');

  const summary = useMemo(
    () =>
      calculateDailyCashSummary({
        date: todayKey,
        openingCashPaise,
        transactions,
        partyEntries,
      }),
    [todayKey, openingCashPaise, transactions, partyEntries]
  );

  const countedPaise = toPaise(parseFloat(countedText) || 0);
  const liveDiffPaise = countedPaise - summary.expectedClosingCashPaise;

  const exportCsv = async () => {
    const csv = buildOutstandingPartiesCsv(businessName, parties);
    await Share.share({ message: csv }).catch(() => {});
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
          <Text style={[styles.backText, { color: theme.textPrimary }]}>
            {businessName}
          </Text>
        </Pressable>
        <View style={styles.rowBetween}>
          <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>
            Cashbook &amp; Closing
          </Text>
          <Pressable
            onPress={exportCsv}
            style={[
              styles.exportBtn,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Ionicons name="download-outline" size={15} color={theme.mainComp} />
            <Text style={[styles.backText, { color: theme.mainComp }]}>CSV</Text>
          </Pressable>
        </View>
      </View>

      {/* Expected Closing Hero */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
            EXPECTED CLOSING CASH ({todayKey})
          </Text>
          <Pressable
            onPress={() => {
              setCountedText(String(summary.expectedClosingCashPaise / 100));
              setClosingNote('');
              setClosingModal(true);
            }}
            style={[styles.heroPill, { backgroundColor: theme.heroChip }]}
          >
            <Text style={[styles.heroPillText, { color: theme.heroText }]}>
              Close Day
            </Text>
          </Pressable>
        </View>
        <Text style={[styles.heroAmount, { color: theme.heroText }]}>
          {formatPaise(summary.expectedClosingCashPaise, currency)}
        </Text>
        <Text style={[styles.itemSub, { color: theme.heroSub }]}>
          Digital Sales: {formatPaise(summary.digitalSalesPaise, currency)} • Digital Collections:{' '}
          {formatPaise(summary.digitalCollectionsPaise, currency)}
        </Text>
      </View>

      {/* Today's Cash Breakdown */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
          Physical Cash Breakdown
        </Text>
        {[
          { label: 'Opening Cash', val: summary.openingCashPaise, color: theme.textPrimary },
          { label: 'Cash Sales (+)', val: summary.cashSalesPaise, color: theme.income },
          { label: 'Cash Collections (+)', val: summary.cashCollectionsPaise, color: theme.income },
          { label: 'Cash Expenses (-)', val: -summary.cashExpensesPaise, color: theme.expense },
          {
            label: 'Cash Supplier Payments (-)',
            val: -summary.cashSupplierPaymentsPaise,
            color: theme.expense,
          },
        ].map((row, idx) => (
          <View
            key={row.label}
            style={[
              styles.itemRow,
              idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
            ]}
          >
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              {row.label}
            </Text>
            <Text style={[styles.itemAmt, { color: row.color }]}>
              {formatPaise(row.val, currency)}
            </Text>
          </View>
        ))}
      </View>

      {/* Daily Closing History */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
          Daily Closing History ({closings.length})
        </Text>
        {closings.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No daily closings saved yet. Tap &quot;Close Day&quot; to reconcile counted cash.
          </Text>
        ) : (
          closings.map((c, idx) => (
            <View
              key={c.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {c.date}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  Counted {formatPaise(c.countedCashPaise, currency)} vs Expected{' '}
                  {formatPaise(c.expectedClosingPaise, currency)}
                  {c.note ? ` • ${c.note}` : ''}
                </Text>
              </View>
              <Text
                style={[
                  styles.itemAmt,
                  {
                    color:
                      c.differencePaise === 0
                        ? theme.income
                        : theme.expense,
                  },
                ]}
              >
                {c.differencePaise >= 0 ? '+' : ''}
                {formatPaise(c.differencePaise, currency)}
              </Text>
            </View>
          ))
        )}
      </View>

      {/* Save Daily Closing Modal */}
      <Modal
        visible={closingModal}
        transparent
        animationType="fade"
        onRequestClose={() => setClosingModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Daily Cash Closing
            </Text>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Expected closing cash: {formatPaise(summary.expectedClosingCashPaise, currency)}
            </Text>
            <TextInput
              value={countedText}
              onChangeText={(t) => setCountedText(sanitizeAmountInput(t))}
              keyboardType="numeric"
              autoFocus
              placeholder={`Actual counted cash (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <Text
              style={[
                styles.itemSub,
                { color: liveDiffPaise === 0 ? theme.income : theme.expense },
              ]}
            >
              Difference: {liveDiffPaise >= 0 ? '+' : ''}
              {formatPaise(liveDiffPaise, currency)}
            </Text>
            <TextInput
              value={closingNote}
              onChangeText={setClosingNote}
              placeholder="Explanation / note (optional)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setClosingModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  await onSaveClosing({
                    workspaceId,
                    date: todayKey,
                    openingCashPaise: summary.openingCashPaise,
                    expectedClosingPaise: summary.expectedClosingCashPaise,
                    countedCashRupees: parseFloat(countedText) || 0,
                    note: closingNote.trim(),
                  });
                  setClosingModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save Closing</Text>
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
  exportBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 18,
    gap: 8,
  },
  heroLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  heroPill: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 6 },
  heroPillText: { fontSize: 12, fontFamily: FONTS.bold },
  heroAmount: { fontSize: 32, fontFamily: FONTS.extraBold },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 6,
  },
  cardTitle: { fontSize: 16, fontFamily: FONTS.extraBold, marginBottom: 4 },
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
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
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
