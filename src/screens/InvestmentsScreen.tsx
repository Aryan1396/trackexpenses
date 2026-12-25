import React, { useMemo, useState } from 'react';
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
import {
  Account,
  InvestmentDisposal,
  InvestmentLot,
  InvestmentMandate,
} from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import {
  formatPaise,
  fromPaise,
  parseStrictRupeesToPaise,
  parseStrictUnits,
} from '../domain/money';
import { summarizePortfolio } from '../domain/investments';

interface InvestmentsScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  accounts: Account[];
  mandates: InvestmentMandate[];
  lots: InvestmentLot[];
  disposals: InvestmentDisposal[];
  brokerCashPaise: number;
  brokerCashByBroker?: Record<string, number>;
  onApplyIpo: (input: {
    workspaceId: number;
    symbol: string;
    broker?: string;
    accountId: number | null;
    blockedRupees: number;
  }) => Promise<void>;
  onUpdateAllotment: (input: {
    mandateId: number;
    action?: 'allot' | 'no_allotment';
    allottedRupees: number;
    unitsAllotted: number;
  }) => Promise<void>;
  onBuyLot: (input: {
    workspaceId: number;
    symbol: string;
    broker?: string;
    units: number;
    totalCostRupees: number;
    feesRupees?: number;
    fundingSource: 'bank' | 'broker_cash';
    accountId?: number | null;
  }) => Promise<void>;
  onSellUnits: (input: {
    workspaceId: number;
    symbol: string;
    broker?: string;
    unitsToSell: number;
    grossProceedsRupees: number;
    sellFeesRupees?: number;
  }) => Promise<void>;
  onTransferBrokerCash: (input: {
    workspaceId: number;
    direction: 'deposit' | 'withdraw';
    amountRupees: number;
    accountId: number;
    broker?: string;
  }) => Promise<void>;
  onBack: () => void;
}

const DEFAULT_BROKERS = ['Groww', 'Zerodha', 'Upstox', 'Angel One'];

export function InvestmentsScreen({
  theme,
  currency,
  workspaceId,
  accounts,
  mandates,
  lots,
  disposals,
  brokerCashPaise,
  brokerCashByBroker = {},
  onApplyIpo,
  onUpdateAllotment,
  onBuyLot,
  onSellUnits,
  onTransferBrokerCash,
  onBack,
}: InvestmentsScreenProps) {
  const bankAccounts = useMemo(
    () =>
      accounts.filter(
        (a) => !a.isArchived && a.kind !== 'credit_card' && a.kind !== 'cash'
      ),
    [accounts]
  );
  const defaultAccountId = bankAccounts[0]?.id ?? null;

  const summary = useMemo(
    () => summarizePortfolio({ lots, mandates, disposals, brokerCashPaise }),
    [lots, mandates, disposals, brokerCashPaise]
  );

  const activeMandates = useMemo(
    () => mandates.filter((m) => m.status === 'blocked'),
    [mandates]
  );
  const activeLots = useMemo(
    () => lots.filter((l) => l.remainingUnits > 0),
    [lots]
  );
  const activeHoldingsKeys = useMemo(() => {
    const map = new Map<string, { symbol: string; broker: string; units: number }>();
    for (const l of activeLots) {
      const key = `${l.symbol}::${l.broker}`;
      const cur = map.get(key) ?? { symbol: l.symbol, broker: l.broker, units: 0 };
      cur.units += l.remainingUnits;
      map.set(key, cur);
    }
    return Array.from(map.values());
  }, [activeLots]);

  const brokerOptions = useMemo(() => {
    const set = new Set<string>(DEFAULT_BROKERS);
    for (const m of mandates) if (m.broker) set.add(m.broker);
    for (const l of lots) if (l.broker) set.add(l.broker);
    for (const b of Object.keys(brokerCashByBroker)) if (b) set.add(b);
    return Array.from(set);
  }, [mandates, lots, brokerCashByBroker]);

  const [ipoModal, setIpoModal] = useState(false);
  const [ipoSymbol, setIpoSymbol] = useState('');
  const [ipoBroker, setIpoBroker] = useState('Groww');
  const [ipoAmount, setIpoAmount] = useState('');
  const [ipoAccountId, setIpoAccountId] = useState<number | null>(defaultAccountId);

  const [allotMandate, setAllotMandate] = useState<InvestmentMandate | null>(null);
  const [allotAmount, setAllotAmount] = useState('');
  const [allotUnits, setAllotUnits] = useState('');

  const [buyModal, setBuyModal] = useState(false);
  const [buySymbol, setBuySymbol] = useState('');
  const [buyBroker, setBuyBroker] = useState('Groww');
  const [buyUnits, setBuyUnits] = useState('');
  const [buyCost, setBuyCost] = useState('');
  const [buyFees, setBuyFees] = useState('');
  const [buySource, setBuySource] = useState<'bank' | 'broker_cash'>('bank');
  const [buyAccountId, setBuyAccountId] = useState<number | null>(defaultAccountId);

  const [sellModal, setSellModal] = useState(false);
  const [sellSymbol, setSellSymbol] = useState('');
  const [sellBroker, setSellBroker] = useState('Groww');
  const [sellUnits, setSellUnits] = useState('');
  const [sellProceeds, setSellProceeds] = useState('');
  const [sellFees, setSellFees] = useState('');

  const [cashModal, setCashModal] = useState(false);
  const [cashDir, setCashDir] = useState<'deposit' | 'withdraw'>('deposit');
  const [cashBroker, setCashBroker] = useState('Groww');
  const [cashAmt, setCashAmt] = useState('');
  const [cashAccountId, setCashAccountId] = useState<number | null>(defaultAccountId);

  const [errorMsg, setErrorMsg] = useState('');

  return (
    <View style={styles.container}>
      <View style={styles.rowBetween}>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>Investments</Text>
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

      {/* Portfolio Hero */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
          INVESTED AT COST ({summary.activeUnits} UNITS)
        </Text>
        <Text style={[styles.heroAmount, { color: theme.heroText }]}>
          {formatPaise(summary.totalInvestedCostPaise, currency)}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
          <View style={[styles.statBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.statLbl, { color: theme.heroSub }]}>IPO Blocked</Text>
            <Text style={[styles.statVal, { color: theme.heroText }]}>
              {formatPaise(summary.activeBlockedPaise, currency)}
            </Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.statLbl, { color: theme.heroSub }]}>Broker Cash</Text>
            <Text style={[styles.statVal, { color: theme.heroText }]}>
              {formatPaise(summary.brokerCashPaise, currency)}
            </Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: theme.heroChip }]}>
            <Text style={[styles.statLbl, { color: theme.heroSub }]}>Realised P&L</Text>
            <Text
              style={[
                styles.statVal,
                {
                  color:
                    summary.realisedGainPaise > 0
                      ? '#8EE2B7'
                      : summary.realisedGainPaise < 0
                      ? '#FFA6A8'
                      : theme.heroText,
                },
              ]}
            >
              {summary.realisedGainPaise > 0 ? '+' : ''}
              {formatPaise(summary.realisedGainPaise, currency)}
            </Text>
          </View>
        </View>
      </View>

      {/* Action Buttons */}
      <View style={styles.actionsRow}>
        <Pressable
          onPress={() => {
            setErrorMsg('');
            setIpoSymbol('');
            setIpoAmount('');
            setIpoAccountId(defaultAccountId);
            setIpoModal(true);
          }}
          style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Ionicons name="lock-closed-outline" size={16} color={theme.mainComp} />
          <Text style={[styles.actionText, { color: theme.textPrimary }]}>Apply IPO</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setErrorMsg('');
            setBuySymbol('');
            setBuyUnits('');
            setBuyCost('');
            setBuyFees('');
            setBuyAccountId(defaultAccountId);
            setBuyModal(true);
          }}
          style={[styles.actionBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
        >
          <Ionicons name="add-circle-outline" size={16} color={theme.mainCompText} />
          <Text style={[styles.actionText, { color: theme.mainCompText }]}>Buy</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setErrorMsg('');
            const first = activeHoldingsKeys[0];
            setSellSymbol(first?.symbol ?? '');
            setSellBroker(first?.broker ?? 'Groww');
            setSellUnits('');
            setSellProceeds('');
            setSellFees('');
            setSellModal(true);
          }}
          style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Ionicons name="trending-up-outline" size={16} color={theme.income} />
          <Text style={[styles.actionText, { color: theme.textPrimary }]}>Sell</Text>
        </Pressable>
        <Pressable
          onPress={() => {
            setErrorMsg('');
            setCashAmt('');
            setCashAccountId(defaultAccountId);
            setCashModal(true);
          }}
          style={[styles.actionBtn, { backgroundColor: theme.bgCard, borderColor: theme.border }]}
        >
          <Ionicons name="swap-horizontal-outline" size={16} color={theme.mainComp} />
          <Text style={[styles.actionText, { color: theme.textPrimary }]}>Cash</Text>
        </Pressable>
      </View>

      {/* Active IPO Mandates */}
      {activeMandates.length > 0 && (
        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            IPO Mandates (Blocked)
          </Text>
          {activeMandates.map((m, idx) => (
            <View
              key={m.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {m.symbol} • {m.broker}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  Blocked {formatPaise(m.blockedPaise, currency)}
                </Text>
              </View>
              <Pressable
                onPress={() => {
                  setErrorMsg('');
                  setAllotMandate(m);
                  setAllotAmount(String(m.blockedPaise / 100));
                  setAllotUnits('');
                }}
                style={[styles.smallBtn, { backgroundColor: theme.mainComp }]}
              >
                <Text style={[styles.smallBtnText, { color: theme.mainCompText }]}>
                  Allotment
                </Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Active Holdings */}
      <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
          Holdings ({activeLots.length})
        </Text>
        {activeLots.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            No active holdings. Use Buy or Apply IPO above to track investments at cost.
          </Text>
        ) : (
          activeLots.map((lot, idx) => (
            <View
              key={lot.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  {lot.symbol} ({lot.remainingUnits} units)
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {lot.origin.toUpperCase()} • {lot.broker} • {lot.tradeDate}
                </Text>
              </View>
              <Text style={[styles.itemAmt, { color: theme.textPrimary }]}>
                {formatPaise(lot.remainingCostPaise, currency)}
              </Text>
            </View>
          ))
        )}
      </View>

      {/* Realised Disposals */}
      {disposals.length > 0 && (
        <View style={[styles.card, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Realised Sales ({disposals.length})
          </Text>
          {disposals.map((d, idx) => (
            <View
              key={d.id}
              style={[
                styles.itemRow,
                idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                  Sold {d.unitsSold} {d.symbol}
                </Text>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  Proceeds {formatPaise(d.netProceedsPaise, currency)} • Cost{' '}
                  {formatPaise(d.costReleasedPaise, currency)}
                </Text>
              </View>
              <Text
                style={[
                  styles.itemAmt,
                  { color: d.realisedGainPaise >= 0 ? theme.income : theme.expense },
                ]}
              >
                {d.realisedGainPaise >= 0 ? '+' : ''}
                {formatPaise(d.realisedGainPaise, currency)}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* Apply IPO Modal */}
      <Modal visible={ipoModal} transparent animationType="fade" onRequestClose={() => setIpoModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Apply for IPO (Mandate Block)</Text>
            <TextInput
              value={ipoSymbol}
              onChangeText={setIpoSymbol}
              autoCapitalize="characters"
              placeholder="Symbol (e.g. SWIGGY)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <TextInput
              value={ipoAmount}
              onChangeText={setIpoAmount}
              keyboardType="numeric"
              placeholder={`Blocked amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <TextInput
              value={ipoBroker}
              onChangeText={setIpoBroker}
              placeholder="Broker (e.g. Groww, Zerodha)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            {bankAccounts.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {bankAccounts.map((acc) => (
                  <Pressable
                    key={`ipo-acc-${acc.id}`}
                    onPress={() => setIpoAccountId(acc.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: ipoAccountId === acc.id ? theme.mainComp : theme.bgSubtle,
                        borderColor: ipoAccountId === acc.id ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: ipoAccountId === acc.id ? theme.mainCompText : theme.textPrimary }}>
                      {acc.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {errorMsg ? <Text style={[styles.errorText, { color: theme.expense }]}>{errorMsg}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setIpoModal(false)} style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  try {
                    const blockedPaise = parseStrictRupeesToPaise(ipoAmount, 'Blocked amount');
                    await onApplyIpo({
                      workspaceId,
                      symbol: ipoSymbol,
                      broker: ipoBroker,
                      accountId: ipoAccountId,
                      blockedRupees: fromPaise(blockedPaise),
                    });
                    setIpoModal(false);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Failed to block IPO mandate.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Block Mandate</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Update IPO Allotment Modal */}
      <Modal visible={Boolean(allotMandate)} transparent animationType="fade" onRequestClose={() => setAllotMandate(null)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Update Allotment • {allotMandate?.symbol}
            </Text>
            <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
              Enter allotted amount and units, or choose No Allotment to release blocked funds.
            </Text>
            <TextInput
              value={allotAmount}
              onChangeText={setAllotAmount}
              keyboardType="numeric"
              placeholder={`Allotted amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <TextInput
              value={allotUnits}
              onChangeText={setAllotUnits}
              keyboardType="decimal-pad"
              placeholder="Allotted units (e.g. 38)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            {errorMsg ? <Text style={[styles.errorText, { color: theme.expense }]}>{errorMsg}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setAllotMandate(null)} style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!allotMandate) return;
                  try {
                    await onUpdateAllotment({
                      mandateId: allotMandate.id,
                      action: 'no_allotment',
                      allottedRupees: 0,
                      unitsAllotted: 0,
                    });
                    setAllotMandate(null);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Failed to release mandate.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.expense }]}>No Allotment</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!allotMandate) return;
                  try {
                    const allottedPaise = parseStrictRupeesToPaise(allotAmount, 'Allotted amount');
                    const units = parseStrictUnits(allotUnits, { integerOnly: true, label: 'Allotted units' });
                    await onUpdateAllotment({
                      mandateId: allotMandate.id,
                      action: 'allot',
                      allottedRupees: fromPaise(allottedPaise),
                      unitsAllotted: units,
                    });
                    setAllotMandate(null);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Failed to update allotment.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Confirm</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Buy Lot Modal */}
      <Modal visible={buyModal} transparent animationType="fade" onRequestClose={() => setBuyModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Buy Investment</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['bank', 'broker_cash'] as const).map((src) => (
                <Pressable
                  key={src}
                  onPress={() => setBuySource(src)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: buySource === src ? theme.mainComp : theme.bgSubtle,
                      borderColor: buySource === src ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: buySource === src ? theme.mainCompText : theme.textPrimary }}>
                    {src === 'bank' ? 'From Bank' : 'From Broker Cash'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {brokerOptions.map((b) => (
                <Pressable
                  key={`buy-br-${b}`}
                  onPress={() => setBuyBroker(b)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: buyBroker === b ? theme.mainComp : theme.bgSubtle,
                      borderColor: buyBroker === b ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: buyBroker === b ? theme.mainCompText : theme.textPrimary }}>
                    {b}
                    {buySource === 'broker_cash' && brokerCashByBroker[b] !== undefined
                      ? ` (${formatPaise(brokerCashByBroker[b], currency)})`
                      : ''}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              value={buySymbol}
              onChangeText={setBuySymbol}
              autoCapitalize="characters"
              placeholder="Symbol (e.g. NIFTYBEES, TCS)"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={buyUnits}
                onChangeText={setBuyUnits}
                keyboardType="decimal-pad"
                placeholder="Units"
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
              />
              <TextInput
                value={buyCost}
                onChangeText={setBuyCost}
                keyboardType="numeric"
                placeholder={`Total (${currency})`}
                placeholderTextColor={theme.textSecondary}
                style={[styles.input, { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
              />
            </View>
            <TextInput
              value={buyFees}
              onChangeText={setBuyFees}
              keyboardType="numeric"
              placeholder={`Brokerage & taxes (${currency}, optional)`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            {buySource === 'bank' && bankAccounts.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {bankAccounts.map((acc) => (
                  <Pressable
                    key={`buy-acc-${acc.id}`}
                    onPress={() => setBuyAccountId(acc.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: buyAccountId === acc.id ? theme.mainComp : theme.bgSubtle,
                        borderColor: buyAccountId === acc.id ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: buyAccountId === acc.id ? theme.mainCompText : theme.textPrimary }}>
                      {acc.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {(() => {
              let previewCostPaise = 0;
              let previewFeesPaise = 0;
              let previewUnits = 0;
              try {
                previewCostPaise = parseStrictRupeesToPaise(buyCost, 'Purchase price');
                previewFeesPaise = buyFees.trim()
                  ? parseStrictRupeesToPaise(buyFees, 'Brokerage')
                  : 0;
                previewUnits = parseStrictUnits(buyUnits, { maxDecimals: 4, label: 'Units' });
              } catch {
                return null;
              }
              const totalInvPaise = previewCostPaise + previewFeesPaise;
              const selectedBank = bankAccounts.find((a) => a.id === buyAccountId);
              if (totalInvPaise <= 0 || previewUnits <= 0) return null;
              return (
                <View style={[styles.previewBox, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                  <Text style={{ fontSize: 11, fontFamily: FONTS.bold, color: theme.textPrimary }}>
                    {buySymbol.trim().toUpperCase() || 'STOCK'} • {buyBroker} • {previewUnits} units
                  </Text>
                  <Text style={{ fontSize: 11, fontFamily: FONTS.medium, color: theme.textSecondary }}>
                    Total investment: {formatPaise(totalInvPaise, currency)}
                    {buySource === 'bank' && selectedBank
                      ? ` • Bank after: ${formatPaise(selectedBank.currentBalancePaise - totalInvPaise, currency)}`
                      : ''}
                  </Text>
                </View>
              );
            })()}
            {errorMsg ? <Text style={[styles.errorText, { color: theme.expense }]}>{errorMsg}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setBuyModal(false)} style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  try {
                    const units = parseStrictUnits(buyUnits, { maxDecimals: 4, label: 'Units' });
                    const costPaise = parseStrictRupeesToPaise(buyCost, 'Purchase price');
                    const feesPaise = buyFees.trim()
                      ? parseStrictRupeesToPaise(buyFees, 'Brokerage')
                      : 0;
                    await onBuyLot({
                      workspaceId,
                      symbol: buySymbol,
                      broker: buyBroker,
                      units,
                      totalCostRupees: fromPaise(costPaise),
                      feesRupees: fromPaise(feesPaise),
                      fundingSource: buySource,
                      accountId: buyAccountId,
                    });
                    setBuyModal(false);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Failed to record purchase.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Buy</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Sell Units Modal */}
      <Modal visible={sellModal} transparent animationType="fade" onRequestClose={() => setSellModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Sell Holding (FIFO)</Text>
            {activeHoldingsKeys.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {activeHoldingsKeys.map((h) => {
                  const active = sellSymbol === h.symbol && sellBroker === h.broker;
                  return (
                    <Pressable
                      key={`sym-${h.symbol}-${h.broker}`}
                      onPress={() => {
                        setSellSymbol(h.symbol);
                        setSellBroker(h.broker);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: active ? theme.mainCompText : theme.textPrimary }}>
                        {h.symbol} • {h.broker} ({h.units})
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
            <TextInput
              value={sellUnits}
              onChangeText={setSellUnits}
              keyboardType="decimal-pad"
              placeholder="Units to sell"
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <TextInput
              value={sellProceeds}
              onChangeText={setSellProceeds}
              keyboardType="numeric"
              placeholder={`Gross sale proceeds (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            <TextInput
              value={sellFees}
              onChangeText={setSellFees}
              keyboardType="numeric"
              placeholder={`Sell fees / STT (${currency}, optional)`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            {errorMsg ? <Text style={[styles.errorText, { color: theme.expense }]}>{errorMsg}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setSellModal(false)} style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  try {
                    const unitsToSell = parseStrictUnits(sellUnits, { maxDecimals: 4, label: 'Units to sell' });
                    const grossPaise = parseStrictRupeesToPaise(sellProceeds, 'Gross sale proceeds');
                    const feesPaise = sellFees.trim()
                      ? parseStrictRupeesToPaise(sellFees, 'Sell fees')
                      : 0;
                    await onSellUnits({
                      workspaceId,
                      symbol: sellSymbol,
                      broker: sellBroker,
                      unitsToSell,
                      grossProceedsRupees: fromPaise(grossPaise),
                      sellFeesRupees: fromPaise(feesPaise),
                    });
                    setSellModal(false);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Failed to record sale.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Confirm Sale</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Broker Cash Transfer Modal */}
      <Modal visible={cashModal} transparent animationType="fade" onRequestClose={() => setCashModal(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>Broker Cash Transfer</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['deposit', 'withdraw'] as const).map((dir) => (
                <Pressable
                  key={dir}
                  onPress={() => setCashDir(dir)}
                  style={[
                    styles.chip,
                    {
                      flex: 1,
                      alignItems: 'center',
                      backgroundColor: cashDir === dir ? theme.mainComp : theme.bgSubtle,
                      borderColor: cashDir === dir ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: cashDir === dir ? theme.mainCompText : theme.textPrimary }}>
                    {dir === 'deposit' ? 'Bank → Broker' : 'Broker → Bank'}
                  </Text>
                </Pressable>
              ))}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {brokerOptions.map((b) => (
                <Pressable
                  key={`cash-br-${b}`}
                  onPress={() => setCashBroker(b)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: cashBroker === b ? theme.mainComp : theme.bgSubtle,
                      borderColor: cashBroker === b ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: cashBroker === b ? theme.mainCompText : theme.textPrimary }}>
                    {b} ({formatPaise(brokerCashByBroker[b] ?? 0, currency)})
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <TextInput
              value={cashAmt}
              onChangeText={setCashAmt}
              keyboardType="numeric"
              placeholder={`Amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[styles.input, { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary }]}
            />
            {bankAccounts.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                {bankAccounts.map((acc) => (
                  <Pressable
                    key={`cash-acc-${acc.id}`}
                    onPress={() => setCashAccountId(acc.id)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: cashAccountId === acc.id ? theme.mainComp : theme.bgSubtle,
                        borderColor: cashAccountId === acc.id ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontFamily: FONTS.bold, color: cashAccountId === acc.id ? theme.mainCompText : theme.textPrimary }}>
                      {acc.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {errorMsg ? <Text style={[styles.errorText, { color: theme.expense }]}>{errorMsg}</Text> : null}
            <View style={styles.modalActions}>
              <Pressable onPress={() => setCashModal(false)} style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!cashAccountId) {
                    setErrorMsg('Select a bank account first.');
                    return;
                  }
                  try {
                    const amtPaise = parseStrictRupeesToPaise(cashAmt, 'Transfer amount');
                    await onTransferBrokerCash({
                      workspaceId,
                      direction: cashDir,
                      amountRupees: fromPaise(amtPaise),
                      accountId: cashAccountId,
                      broker: cashBroker,
                    });
                    setCashModal(false);
                  } catch (e: any) {
                    setErrorMsg(e?.message || 'Transfer failed.');
                  }
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Transfer</Text>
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
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  pageTitle: { fontSize: 22, fontFamily: FONTS.extraBold },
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
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 16,
    gap: 8,
  },
  heroLabel: { fontSize: 11, fontFamily: FONTS.extraBold, letterSpacing: 0.8 },
  heroAmount: { fontSize: 30, fontFamily: FONTS.extraBold },
  statBox: { flex: 1, borderRadius: 12, padding: 10, gap: 2 },
  statLbl: { fontSize: 10, fontFamily: FONTS.medium },
  statVal: { fontSize: 13, fontFamily: FONTS.extraBold },
  actionsRow: { flexDirection: 'row', gap: 8 },
  actionBtn: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 10,
    alignItems: 'center',
    gap: 4,
  },
  actionText: { fontSize: 11, fontFamily: FONTS.bold },
  card: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 10 },
  cardTitle: { fontSize: 15, fontFamily: FONTS.extraBold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  itemTitle: { fontSize: 14, fontFamily: FONTS.bold },
  itemSub: { fontSize: 11, fontFamily: FONTS.medium },
  itemAmt: { fontSize: 14, fontFamily: FONTS.extraBold },
  smallBtn: { borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
  smallBtnText: { fontSize: 11, fontFamily: FONTS.extraBold },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: { borderRadius: 24, borderWidth: 1, padding: 18, gap: 10 },
  modalTitle: { fontSize: 17, fontFamily: FONTS.extraBold },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    fontFamily: FONTS.semiBold,
  },
  chip: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 8 },
  errorText: { fontSize: 12, fontFamily: FONTS.bold },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 11,
    alignItems: 'center',
  },
  modalBtnText: { fontSize: 13, fontFamily: FONTS.bold },
  previewBox: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 10,
    gap: 3,
  },
});
