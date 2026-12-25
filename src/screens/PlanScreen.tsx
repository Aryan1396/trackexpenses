import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RecurringBill, SavingsGoal, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, fromPaise, toPaise } from '../domain/money';
import { computeFinancialSummary } from '../domain/financialSummary';
import {
  BUDGET_TEMPLATES,
  BudgetTemplateId,
  calculateSafeToSpend,
  clampPaydayDay,
  getSalaryCycleRange,
  SalaryPlanConfig,
  validateSalaryPercentages,
} from '../domain/salaryPlan';
import { sanitizeAmountInput } from '../utils/format';

interface PlanScreenProps {
  theme: ThemePalette;
  currency: string;
  workspaceId: number;
  salaryPlan: SalaryPlanConfig | null;
  goals: SavingsGoal[];
  bills: RecurringBill[];
  transactions: Transaction[];
  monthlyBudget?: number;
  availableCashPaise?: number;
  onSaveSalaryPlan: (input: {
    workspaceId: number;
    takeHomeRupees: number;
    paydayDay: number;
    templateId: BudgetTemplateId;
    needsPct: number;
    wantsPct: number;
    savingsPct: number;
  }) => Promise<void>;
  onAddGoal: (input: {
    workspaceId: number;
    name: string;
    targetRupees: number;
    targetDate?: string;
  }) => Promise<void>;
  onContributeGoal: (goalId: number, amountRupees: number) => Promise<void>;
  onAddBill: (input: {
    workspaceId: number;
    title: string;
    amountRupees: number;
    dueDay: number;
  }) => Promise<void>;
  onToggleBillPaid: (billId: number, cycleKey: string, markPaid: boolean) => Promise<void>;
  onBack: () => void;
}

export function PlanScreen({
  theme,
  currency,
  workspaceId,
  salaryPlan,
  goals,
  bills,
  transactions,
  monthlyBudget = 0,
  availableCashPaise,
  onSaveSalaryPlan,
  onAddGoal,
  onContributeGoal,
  onAddBill,
  onToggleBillPaid,
  onBack,
}: PlanScreenProps) {
  const now = useMemo(() => new Date(), []);
  const currentCycleKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;

  const [salaryModal, setSalaryModal] = useState(false);
  const [takeHomeText, setTakeHomeText] = useState(
    salaryPlan && salaryPlan.takeHomePaise > 0
      ? String(fromPaise(salaryPlan.takeHomePaise))
      : ''
  );
  const [paydayText, setPaydayText] = useState(String(salaryPlan?.paydayDay ?? 1));
  const [templateId, setTemplateId] = useState<BudgetTemplateId>(
    salaryPlan?.templateId ?? '50_30_20'
  );
  const [needsPctText, setNeedsPctText] = useState(String(salaryPlan?.needsPct ?? 50));
  const [wantsPctText, setWantsPctText] = useState(String(salaryPlan?.wantsPct ?? 30));
  const [savingsPctText, setSavingsPctText] = useState(String(salaryPlan?.savingsPct ?? 20));
  const [planError, setPlanError] = useState('');

  const [billModal, setBillModal] = useState(false);
  const [billTitle, setBillTitle] = useState('');
  const [billAmt, setBillAmt] = useState('');
  const [billDay, setBillDay] = useState('10');
  const [contribGoalId, setContribGoalId] = useState<number | null>(null);
  const [contribAmt, setContribAmt] = useState('500');

  const [goalModal, setGoalModal] = useState(false);
  const [goalName, setGoalName] = useState('');
  const [goalTarget, setGoalTarget] = useState('');

  const cycleRange = useMemo(
    () => getSalaryCycleRange(salaryPlan?.paydayDay ?? 1, now),
    [salaryPlan?.paydayDay, now]
  );

  const spentThisCyclePaise = useMemo(() => {
    const cycleTxns = transactions.filter(
      (t) => t.date >= cycleRange.cycleStart && t.date <= cycleRange.cycleEnd
    );
    return computeFinancialSummary(cycleTxns).netExpensePaise;
  }, [transactions, cycleRange]);

  const unpaidBillsPaise = useMemo(
    () =>
      bills
        .filter((b) => b.paidCycleKey !== currentCycleKey)
        .reduce((sum, b) => sum + b.amountPaise, 0),
    [bills, currentCycleKey]
  );

  const safeStats = useMemo(
    () =>
      calculateSafeToSpend({
        takeHomePaise: salaryPlan?.takeHomePaise ?? 0,
        paydayDay: salaryPlan?.paydayDay ?? 1,
        needsPct: salaryPlan?.needsPct ?? 50,
        wantsPct: salaryPlan?.wantsPct ?? 30,
        savingsPct: salaryPlan?.savingsPct ?? 20,
        unpaidBillsPaise,
        spentThisCyclePaise,
        monthlyBudgetPaise: monthlyBudget > 0 ? toPaise(monthlyBudget) : undefined,
        availableCashAfterReservesPaise: availableCashPaise,
        now,
      }),
    [salaryPlan, unpaidBillsPaise, spentThisCyclePaise, monthlyBudget, availableCashPaise, now]
  );

  const handleSavePlan = async () => {
    const needsPct = parseFloat(needsPctText) || 0;
    const wantsPct = parseFloat(wantsPctText) || 0;
    const savingsPct = parseFloat(savingsPctText) || 0;
    try {
      validateSalaryPercentages(needsPct, wantsPct, savingsPct);
      setPlanError('');
      await onSaveSalaryPlan({
        workspaceId,
        takeHomeRupees: parseFloat(takeHomeText) || 0,
        paydayDay: clampPaydayDay(parseInt(paydayText, 10) || 1),
        templateId,
        needsPct,
        wantsPct,
        savingsPct,
      });
      setSalaryModal(false);
    } catch (err: any) {
      setPlanError(err?.message || 'Percentages must total 100%.');
    }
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
          <Text style={[styles.backText, { color: theme.textPrimary }]}>Home</Text>
        </Pressable>
        <Text style={[styles.pageTitle, { color: theme.textPrimary }]}>My Plan</Text>
      </View>

      {/* Safe to Spend Hero */}
      <View
        style={[
          styles.heroCard,
          { backgroundColor: theme.heroBg, borderColor: theme.heroOutline },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.heroLabel, { color: theme.heroSub }]}>
            {safeStats.configured ? 'SAFE TO SPEND' : 'SALARY PLAN'}
          </Text>
          <Pressable
            onPress={() => setSalaryModal(true)}
            style={[styles.heroPill, { backgroundColor: theme.heroChip }]}
          >
            <Text style={[styles.heroPillText, { color: theme.heroText }]}>
              {safeStats.configured ? 'Edit Plan' : 'Set Up'}
            </Text>
          </Pressable>
        </View>

        {safeStats.configured ? (
          <>
            <Text style={[styles.heroAmount, { color: theme.heroText }]}>
              {formatPaise(safeStats.safeToSpendPaise, currency)}
            </Text>
            {safeStats.shortfallPaise > 0 ? (
              <Text style={[styles.heroSubline, { color: '#FFA6A8' }]}>
                Budget shortfall {formatPaise(safeStats.shortfallPaise, currency)} • Daily allowance {formatPaise(0, currency)}
              </Text>
            ) : (
              <Text style={[styles.heroSubline, { color: theme.heroSub }]}>
                {formatPaise(safeStats.dailySafePaise, currency)}/day •{' '}
                {safeStats.daysUntilPayday} days until payday
              </Text>
            )}

            <View style={[styles.allocGrid, { borderTopColor: theme.heroDivider }]}>
              <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Needs</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(safeStats.needsBudgetPaise, currency)}
                </Text>
              </View>
              <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Wants</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(safeStats.wantsBudgetPaise, currency)}
                </Text>
              </View>
              <View style={[styles.allocBox, { backgroundColor: theme.heroChip }]}>
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Savings</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(safeStats.savingsTargetPaise, currency)}
                </Text>
              </View>
            </View>
          </>
        ) : (
          <Text style={[styles.heroSubline, { color: theme.heroSub }]}>
            Add your monthly take-home salary and payday to unlock daily safe-to-spend tracking.
          </Text>
        )}
      </View>

      {/* Upcoming Bills */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Upcoming Bills
          </Text>
          <Pressable onPress={() => setBillModal(true)}>
            <Text style={[styles.linkText, { color: theme.mainComp }]}>+ Add Bill</Text>
          </Pressable>
        </View>

        {bills.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Add rent, EMI, electricity, or subscriptions to reserve them before payday.
          </Text>
        ) : (
          bills.map((b, idx) => {
            const paid = b.paidCycleKey === currentCycleKey;
            return (
              <View
                key={b.id}
                style={[
                  styles.itemRow,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                    {b.title}
                  </Text>
                  <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                    Due {b.dueDay}th • {formatPaise(b.amountPaise, currency)}
                  </Text>
                </View>
                <Pressable
                  onPress={() => onToggleBillPaid(b.id, currentCycleKey, !paid)}
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor: paid ? `${theme.income}18` : theme.bgSubtle,
                      borderColor: paid ? theme.income : theme.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusChipText,
                      { color: paid ? theme.income : theme.textPrimary },
                    ]}
                  >
                    {paid ? 'Paid ✓' : 'Mark Paid'}
                  </Text>
                </Pressable>
              </View>
            );
          })
        )}
      </View>

      {/* Savings Goals */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Savings Goals
          </Text>
          <Pressable onPress={() => setGoalModal(true)}>
            <Text style={[styles.linkText, { color: theme.mainComp }]}>+ Add Goal</Text>
          </Pressable>
        </View>

        {goals.length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Create an emergency fund, vacation, or purchase goal.
          </Text>
        ) : (
          goals.map((g, idx) => {
            const pct =
              g.targetPaise > 0
                ? Math.min(100, Math.round((g.currentPaise / g.targetPaise) * 100))
                : 0;
            return (
              <View
                key={g.id}
                style={[
                  styles.goalBlock,
                  idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12 },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text style={[styles.itemTitle, { color: theme.textPrimary }]}>
                    {g.name}
                  </Text>
                  <Pressable
                    onPress={() => {
                      setContribAmt('500');
                      setContribGoalId(g.id);
                    }}
                    style={[
                      styles.statusChip,
                      { backgroundColor: theme.bgSubtle, borderColor: theme.border },
                    ]}
                  >
                    <Text style={[styles.statusChipText, { color: theme.mainComp }]}>
                      + Contribute
                    </Text>
                  </Pressable>
                </View>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  {formatPaise(g.currentPaise, currency)} of{' '}
                  {formatPaise(g.targetPaise, currency)} ({pct}%)
                </Text>
                <View style={[styles.track, { backgroundColor: theme.bgSubtle }]}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${pct}%`, backgroundColor: theme.income },
                    ]}
                  />
                </View>
              </View>
            );
          })
        )}
      </View>

      {/* Salary Modal */}
      <Modal
        visible={salaryModal}
        transparent
        animationType="fade"
        onRequestClose={() => setSalaryModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Salary Plan Setup
            </Text>
            <TextInput
              value={takeHomeText}
              onChangeText={(t) => setTakeHomeText(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Monthly take-home salary (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={paydayText}
              onChangeText={(t) => setPaydayText(t.replace(/[^0-9]/g, '').slice(0, 2))}
              keyboardType="numeric"
              placeholder="Payday day of month (1-31)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['50_30_20', '60_20_20', 'custom'] as BudgetTemplateId[]).map((id) => {
                const active = templateId === id;
                return (
                  <Pressable
                    key={id}
                    onPress={() => {
                      setPlanError('');
                      setTemplateId(id);
                      if (id !== 'custom') {
                        const tpl = BUDGET_TEMPLATES[id];
                        setNeedsPctText(String(tpl.needsPct));
                        setWantsPctText(String(tpl.wantsPct));
                        setSavingsPctText(String(tpl.savingsPct));
                      }
                    }}
                    style={[
                      styles.tplChip,
                      {
                        backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                        borderColor: active ? theme.mainComp : theme.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.tplText,
                        { color: active ? theme.mainCompText : theme.textPrimary },
                      ]}
                    >
                      {BUDGET_TEMPLATES[id].label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            {templateId === 'custom' && (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput
                  value={needsPctText}
                  onChangeText={(t) => {
                    setPlanError('');
                    setNeedsPctText(sanitizeAmountInput(t));
                  }}
                  keyboardType="numeric"
                  placeholder="Needs %"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                />
                <TextInput
                  value={wantsPctText}
                  onChangeText={(t) => {
                    setPlanError('');
                    setWantsPctText(sanitizeAmountInput(t));
                  }}
                  keyboardType="numeric"
                  placeholder="Wants %"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                />
                <TextInput
                  value={savingsPctText}
                  onChangeText={(t) => {
                    setPlanError('');
                    setSavingsPctText(sanitizeAmountInput(t));
                  }}
                  keyboardType="numeric"
                  placeholder="Savings %"
                  placeholderTextColor={theme.textSecondary}
                  style={[
                    styles.input,
                    { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                  ]}
                />
              </View>
            )}
            {planError ? (
              <Text style={[styles.itemSub, { color: theme.expense }]}>{planError}</Text>
            ) : null}
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setSalaryModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={handleSavePlan}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save Plan</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Bill Modal */}
      <Modal
        visible={billModal}
        transparent
        animationType="fade"
        onRequestClose={() => setBillModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Add Recurring Bill
            </Text>
            <TextInput
              value={billTitle}
              onChangeText={setBillTitle}
              placeholder="Title (e.g. Rent, Electricity)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={billAmt}
              onChangeText={(t) => setBillAmt(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={billDay}
              onChangeText={(t) => setBillDay(t.replace(/[^0-9]/g, '').slice(0, 2))}
              keyboardType="numeric"
              placeholder="Due day (1-31)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setBillModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const amt = parseFloat(billAmt) || 0;
                  if (!billTitle.trim() || amt <= 0) return;
                  await onAddBill({
                    workspaceId,
                    title: billTitle.trim(),
                    amountRupees: amt,
                    dueDay: parseInt(billDay, 10) || 1,
                  });
                  setBillTitle('');
                  setBillAmt('');
                  setBillModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Goal Modal */}
      <Modal
        visible={goalModal}
        transparent
        animationType="fade"
        onRequestClose={() => setGoalModal(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.bgCard, borderColor: theme.border },
            ]}
          >
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              New Savings Goal
            </Text>
            <TextInput
              value={goalName}
              onChangeText={setGoalName}
              placeholder="Goal name (e.g. Emergency Fund)"
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <TextInput
              value={goalTarget}
              onChangeText={(t) => setGoalTarget(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Target amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setGoalModal(false)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const target = parseFloat(goalTarget) || 0;
                  if (!goalName.trim() || target <= 0) return;
                  await onAddGoal({
                    workspaceId,
                    name: goalName.trim(),
                    targetRupees: target,
                  });
                  setGoalName('');
                  setGoalTarget('');
                  setGoalModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: theme.mainComp, borderColor: theme.mainComp }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.mainCompText }]}>Save</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Contribute to Goal Modal */}
      <Modal
        visible={contribGoalId !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setContribGoalId(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border }]}>
            <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
              Contribute to Goal
            </Text>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {['500', '1000', '2000', '5000'].map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => setContribAmt(preset)}
                  style={[
                    styles.statusChip,
                    {
                      backgroundColor: contribAmt === preset ? theme.mainComp : theme.bgSubtle,
                      borderColor: contribAmt === preset ? theme.mainComp : theme.border,
                    },
                  ]}
                >
                  <Text style={[styles.statusChipText, { color: contribAmt === preset ? theme.mainCompText : theme.textPrimary }]}>
                    {currency}{preset}
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={contribAmt}
              onChangeText={(t) => setContribAmt(sanitizeAmountInput(t))}
              keyboardType="numeric"
              placeholder={`Custom amount (${currency})`}
              placeholderTextColor={theme.textSecondary}
              style={[
                styles.input,
                { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setContribGoalId(null)}
                style={[styles.modalBtn, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}
              >
                <Text style={[styles.modalBtnText, { color: theme.textSecondary }]}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  const amt = parseFloat(contribAmt) || 0;
                  if (contribGoalId && amt > 0) {
                    await onContributeGoal(contribGoalId, amt);
                    setContribGoalId(null);
                  }
                }}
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
  rowBetween: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  heroLabel: {
    fontSize: 11,
    fontFamily: FONTS.extraBold,
    letterSpacing: 0.8,
  },
  heroPill: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 5 },
  heroPillText: { fontSize: 12, fontFamily: FONTS.bold },
  heroAmount: { fontSize: 32, fontFamily: FONTS.extraBold },
  heroSubline: { fontSize: 13, fontFamily: FONTS.medium },
  allocGrid: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    paddingTop: 12,
    marginTop: 4,
  },
  allocBox: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    gap: 2,
  },
  allocLbl: { fontSize: 11, fontFamily: FONTS.medium },
  allocVal: { fontSize: 13, fontFamily: FONTS.extraBold },
  card: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  cardTitle: { fontSize: 16, fontFamily: FONTS.extraBold },
  linkText: { fontSize: 13, fontFamily: FONTS.bold },
  emptyText: { fontSize: 12, fontFamily: FONTS.medium },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  itemTitle: { fontSize: 14, fontFamily: FONTS.bold },
  itemSub: { fontSize: 12, fontFamily: FONTS.medium },
  statusChip: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusChipText: { fontSize: 12, fontFamily: FONTS.bold },
  goalBlock: { gap: 6 },
  track: { height: 8, borderRadius: 999, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 999 },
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
  tplChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    paddingVertical: 9,
    alignItems: 'center',
  },
  tplText: { fontSize: 12, fontFamily: FONTS.bold },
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
