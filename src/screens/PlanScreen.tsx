import React, { useEffect, useMemo, useState } from 'react';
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
import { Category, RecurringBill, SavingsGoal, Transaction } from '../types';
import { ThemePalette } from '../theme/colors';
import { FONTS } from '../theme/fonts';
import { formatPaise, fromPaise, toPaise } from '../domain/money';
import { computeFinancialSummary, getSpendingContributionPaise } from '../domain/financialSummary';
import { CategoryDonutChart, DonutSlice } from '../components/CategoryDonutChart';
import {
  BUDGET_TEMPLATES,
  BudgetTemplateId,
  calculateSafeToSpend,
  clampPaydayDay,
  classifyTransactionPlanBucket,
  computeEssentialsPersonalSavings,
  formatPlannedItemTitle,
  getDueSoonBills,
  getSalaryCycleRange,
  isPlannedSavingTitle,
  PLANNED_SAVING_PREFIX,
  PlanBucketType,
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
  categories?: Category[];
  monthlyBudget?: number;
  onSaveMonthlyBudget?: (budget: number) => Promise<void>;
  availableCashPaise?: number;
  initialSalaryRupees?: number | null;
  onConsumeInitialSalary?: () => void;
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
  onOpenBucketTransactions?: (bucket: PlanBucketType) => void;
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
  categories = [],
  monthlyBudget = 0,
  onSaveMonthlyBudget,
  availableCashPaise,
  initialSalaryRupees,
  onConsumeInitialSalary,
  onSaveSalaryPlan,
  onAddGoal,
  onContributeGoal,
  onAddBill,
  onToggleBillPaid,
  onOpenBucketTransactions,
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
  const [budgetText, setBudgetText] = useState(
    monthlyBudget > 0 ? String(monthlyBudget) : ''
  );
  const [paydayText, setPaydayText] = useState(String(salaryPlan?.paydayDay ?? 1));
  const [hasFixedExpenses, setHasFixedExpenses] = useState(false);
  const [setupExpTitle, setSetupExpTitle] = useState('');
  const [setupExpAmt, setSetupExpAmt] = useState('');
  const [hasMonthlySavings, setHasMonthlySavings] = useState(false);
  const [setupSipTitle, setSetupSipTitle] = useState('');
  const [setupSipAmt, setSetupSipAmt] = useState('');
  const [repeatMonthly, setRepeatMonthly] = useState(true);
  const [billKind, setBillKind] = useState<'expense' | 'saving'>('expense');
  const [selectedBucket, setSelectedBucket] = useState<PlanBucketType | null>(null);
  const openBucket = (bucket: PlanBucketType) => {
    if (onOpenBucketTransactions) {
      onOpenBucketTransactions(bucket);
    } else {
      setSelectedBucket(bucket);
    }
  };

  useEffect(() => {
    if (initialSalaryRupees && initialSalaryRupees > 0) {
      setTakeHomeText(String(initialSalaryRupees));
      setSalaryModal(true);
      onConsumeInitialSalary?.();
    }
  }, [initialSalaryRupees, onConsumeInitialSalary]);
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
      const parsedIncome = parseFloat(takeHomeText) || 0;
      if (parsedIncome <= 0) {
        setPlanError('Enter your monthly salary / income.');
        return;
      }
      setPlanError('');
      const autoBudget = Math.round(parsedIncome * ((needsPct + wantsPct) / 100));
      if (onSaveMonthlyBudget) {
        await onSaveMonthlyBudget(autoBudget);
      }
      await onSaveSalaryPlan({
        workspaceId,
        takeHomeRupees: parsedIncome,
        paydayDay: clampPaydayDay(parseInt(paydayText, 10) || 1),
        templateId,
        needsPct,
        wantsPct,
        savingsPct,
      });
      if (hasFixedExpenses && setupExpTitle.trim() && (parseFloat(setupExpAmt) || 0) > 0) {
        await onAddBill({
          workspaceId,
          title: setupExpTitle.trim(),
          amountRupees: parseFloat(setupExpAmt) || 0,
          dueDay: 1,
        });
        setSetupExpTitle('');
        setSetupExpAmt('');
      }
      if (hasMonthlySavings && setupSipTitle.trim() && (parseFloat(setupSipAmt) || 0) > 0) {
        await onAddBill({
          workspaceId,
          title: `${PLANNED_SAVING_PREFIX}${setupSipTitle.trim()}`,
          amountRupees: parseFloat(setupSipAmt) || 0,
          dueDay: 5,
        });
        setSetupSipTitle('');
        setSetupSipAmt('');
      }
      setSalaryModal(false);
    } catch (err: any) {
      setPlanError(err?.message || 'Percentages must total 100%.');
    }
  };

  const dueSoonBills = useMemo(
    () => getDueSoonBills(bills, currentCycleKey, now),
    [bills, currentCycleKey, now]
  );

  const buckets = useMemo(
    () =>
      computeEssentialsPersonalSavings({
        takeHomePaise: salaryPlan?.takeHomePaise ?? 0,
        needsBudgetPaise: safeStats.needsBudgetPaise,
        wantsBudgetPaise: safeStats.wantsBudgetPaise,
        savingsTargetPaise: safeStats.savingsTargetPaise,
        bills,
      }),
    [salaryPlan?.takeHomePaise, safeStats, bills]
  );

  const { pieSlices, pieTotal } = useMemo(() => {
    const cycleTxns = transactions.filter(
      (t) => t.date >= cycleRange.cycleStart && t.date <= cycleRange.cycleEnd
    );
    const catById = new Map(categories.map((c) => [c.id, c.name.toLowerCase()]));
    let needsPaise = 0;
    let wantsPaise = 0;
    let savingsPaise = 0;

    for (const t of cycleTxns) {
      const c = getSpendingContributionPaise(t);
      const kind = t.entryKind ?? 'expense';
      const bucket = classifyTransactionPlanBucket(catById.get(t.categoryId) ?? '', kind);
      if (bucket === 'savings') {
        savingsPaise += String(kind).startsWith('investment')
          ? t.amountPaise ?? toPaise(t.amount)
          : Math.max(0, c);
      } else if (c > 0) {
        if (bucket === 'needs') needsPaise += c;
        else wantsPaise += c;
      }
    }

    const combinedSpentSlices: DonutSlice[] = [
      { id: 1, name: 'Needs', emoji: '🏠', color: '#5C3A21', amount: fromPaise(needsPaise) },
      { id: 2, name: 'Wants', emoji: '🛍️', color: '#D97706', amount: fromPaise(wantsPaise) },
      { id: 3, name: 'Savings', emoji: '💰', color: '#059669', amount: fromPaise(savingsPaise) },
    ].filter((s) => s.amount > 0);

    if (combinedSpentSlices.length > 0) {
      return {
        pieSlices: combinedSpentSlices,
        pieTotal: combinedSpentSlices.reduce((s, x) => s + x.amount, 0),
      };
    }
    if (safeStats.configured) {
      const planSlices: DonutSlice[] = [
        { id: 1, name: 'Needs', emoji: '🏠', color: '#5C3A21', amount: fromPaise(buckets.essentialsPaise) },
        { id: 2, name: 'Wants', emoji: '🛍️', color: '#D97706', amount: fromPaise(buckets.personalPaise) },
        { id: 3, name: 'Savings', emoji: '💰', color: '#059669', amount: fromPaise(buckets.savingsPaise) },
      ].filter((s) => s.amount > 0);
      return {
        pieSlices: planSlices,
        pieTotal: planSlices.reduce((s, x) => s + x.amount, 0),
      };
    }
    return { pieSlices: [] as DonutSlice[], pieTotal: 0 };
  }, [transactions, categories, cycleRange, safeStats, buckets]);

  return (
    <View style={styles.container}>
      <View style={styles.topHeader}>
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
              {safeStats.configured ? 'Edit Ratio' : 'Set Up'}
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
              <Pressable
                onPress={() => openBucket('needs')}
                style={[styles.allocBox, { backgroundColor: theme.heroChip }]}
              >
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Essentials ›</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(buckets.essentialsPaise, currency)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openBucket('wants')}
                style={[styles.allocBox, { backgroundColor: theme.heroChip }]}
              >
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Personal ›</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(buckets.personalPaise, currency)}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => openBucket('savings')}
                style={[styles.allocBox, { backgroundColor: theme.heroChip }]}
              >
                <Text style={[styles.allocLbl, { color: theme.heroSub }]}>Savings ›</Text>
                <Text style={[styles.allocVal, { color: theme.heroText }]}>
                  {formatPaise(buckets.savingsPaise, currency)}
                </Text>
              </Pressable>
            </View>
          </>
        ) : (
          <Text style={[styles.heroSubline, { color: theme.heroSub }]}>
            Add your monthly salary to unlock daily safe-to-spend tracking.
          </Text>
        )}
      </View>

      {/* Due Today / Tomorrow Reminders */}
      {dueSoonBills.length > 0 && (
        <View
          style={[
            styles.card,
            { backgroundColor: '#FEF3C7', borderColor: '#F59E0B' },
          ]}
        >
          <Text style={[styles.cardTitle, { color: '#92400E' }]}>
            Upcoming Due Reminder
          </Text>
          {dueSoonBills.map((b) => (
            <View key={b.id} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemTitle, { color: '#78350F' }]}>
                  {formatPlannedItemTitle(b.title)} ({formatPaise(b.amountPaise, currency)})
                </Text>
                <Text style={[styles.itemSub, { color: '#92400E' }]}>
                  Due {b.dueLabel} ({b.dueDay}th)
                </Text>
              </View>
              <Pressable
                onPress={() => onToggleBillPaid(b.id, currentCycleKey, true)}
                style={[styles.statusChip, { backgroundColor: '#92400E', borderColor: '#92400E' }]}
              >
                <Text style={[styles.statusChipText, { color: '#FFFFFF' }]}>Mark Paid</Text>
              </Pressable>
            </View>
          ))}
        </View>
      )}

      {/* Simple Monthly Summary + Where Money Goes Pie Chart */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
          Where Your Money Goes
        </Text>
        <View style={styles.summaryStrip}>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLbl, { color: theme.textSecondary }]}>BUDGET</Text>
            <Text style={[styles.summaryVal, { color: theme.textPrimary }]}>
              {formatPaise(
                monthlyBudget > 0 ? toPaise(monthlyBudget) : (salaryPlan?.takeHomePaise ?? 0),
                currency
              )}
            </Text>
          </View>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLbl, { color: theme.textSecondary }]}>SPENT</Text>
            <Text style={[styles.summaryVal, { color: theme.expense }]}>
              {formatPaise(spentThisCyclePaise, currency)}
            </Text>
          </View>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLbl, { color: theme.textSecondary }]}>UNPAID BILLS</Text>
            <Text style={[styles.summaryVal, { color: '#D97706' }]}>
              {formatPaise(unpaidBillsPaise, currency)}
            </Text>
          </View>
        </View>
        {pieSlices.length > 0 ? (
          <CategoryDonutChart
            slices={pieSlices}
            totalSpent={pieTotal}
            currency={currency}
            theme={theme}
            onSlicePress={(slice) =>
              openBucket(slice.id === 1 ? 'needs' : slice.id === 3 ? 'savings' : 'wants')
            }
          />
        ) : (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Set your salary plan or log expenses to see your money breakdown chart.
          </Text>
        )}
      </View>

      {/* Monthly Fixed Expenses (Rent, Food, Bills) */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={styles.rowBetween}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary }]}>
            Monthly Fixed Expenses
          </Text>
          <Pressable
            onPress={() => {
              setBillKind('expense');
              setBillModal(true);
            }}
          >
            <Text style={[styles.linkText, { color: theme.mainComp }]}>+ Add Expense</Text>
          </Pressable>
        </View>

        {bills.filter((b) => !isPlannedSavingTitle(b.title)).length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Add rent, food, or bills to reserve them before payday.
          </Text>
        ) : (
          bills
            .filter((b) => !isPlannedSavingTitle(b.title))
            .map((b, idx) => {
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
                      {formatPlannedItemTitle(b.title)}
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

      {/* Monthly Savings & SIPs */}
      <View
        style={[
          styles.card,
          { backgroundColor: theme.bgCard, borderColor: theme.border },
        ]}
      >
        <View style={[styles.rowBetween, { gap: 10 }]}>
          <Text style={[styles.cardTitle, { color: theme.textPrimary, flex: 1 }]}>
            Monthly Savings & SIPs
          </Text>
          <Pressable
            onPress={() => {
              setBillKind('saving');
              setBillModal(true);
            }}
          >
            <Text style={[styles.linkText, { color: theme.income }]}>+ Add SIP</Text>
          </Pressable>
        </View>

        {bills.filter((b) => isPlannedSavingTitle(b.title)).length === 0 ? (
          <Text style={[styles.emptyText, { color: theme.textSecondary }]}>
            Add monthly SIPs, Emergency Fund, or RD transfers.
          </Text>
        ) : (
          bills
            .filter((b) => isPlannedSavingTitle(b.title))
            .map((b, idx) => {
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
                      {formatPlannedItemTitle(b.title)}
                    </Text>
                    <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                      {b.dueDay}th • {formatPaise(b.amountPaise, currency)}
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
                      {paid ? 'Invested ✓' : 'Mark Done'}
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

      {/* Salary / Plan Setup Modal */}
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
              { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: '88%' },
            ]}
          >
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>
                Easy Plan Setup
              </Text>

              <Text style={[styles.stepLabel, { color: theme.textSecondary }]}>
                1. MONTHLY SALARY / INCOME
              </Text>
              <TextInput
                value={takeHomeText}
                onChangeText={(t) => setTakeHomeText(sanitizeAmountInput(t))}
                keyboardType="numeric"
                placeholder={`Monthly salary or income (${currency})`}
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
                placeholder="Cycle reset / payday (1-31, optional)"
                placeholderTextColor={theme.textSecondary}
                style={[
                  styles.input,
                  { backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                ]}
              />

              <Text style={[styles.stepLabel, { color: theme.textSecondary }]}>
                2. CHOOSE OR CUSTOMIZE RATIO
              </Text>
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
              <View style={[styles.efBanner, { backgroundColor: theme.bgSubtle, borderColor: theme.border }]}>
                <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                  • <Text style={{ fontFamily: FONTS.bold, color: theme.textPrimary }}>Needs ({needsPctText || 0}%):</Text> Rent/EMI, groceries, bills, health, commute.{'\n'}
                  • <Text style={{ fontFamily: FONTS.bold, color: theme.textPrimary }}>Wants ({wantsPctText || 0}%):</Text> Dining out, OTT, shopping, hobbies, travel.{'\n'}
                  • <Text style={{ fontFamily: FONTS.bold, color: theme.income }}>Savings & Emergency ({savingsPctText || 0}%):</Text> 3–6 mo emergency fund, SIPs/MF, PPF/NPS.
                </Text>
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
              <Text style={[styles.stepLabel, { color: theme.textSecondary }]}>
                3. ADD MONTHLY EXPENSE OR SAVING?
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                {(
                  [
                    { key: 'none', label: 'None' },
                    { key: 'expense', label: 'Fixed Expense' },
                    { key: 'saving', label: 'Saving / SIP' },
                  ] as const
                ).map((opt) => {
                  const active =
                    (opt.key === 'none' && !hasFixedExpenses && !hasMonthlySavings) ||
                    (opt.key === 'expense' && hasFixedExpenses) ||
                    (opt.key === 'saving' && hasMonthlySavings);
                  return (
                    <Pressable
                      key={opt.key}
                      onPress={() => {
                        setHasFixedExpenses(opt.key === 'expense');
                        setHasMonthlySavings(opt.key === 'saving');
                      }}
                      style={[
                        styles.tplChip,
                        {
                          backgroundColor: active ? theme.mainComp : theme.bgSubtle,
                          borderColor: active ? theme.mainComp : theme.border,
                        },
                      ]}
                    >
                      <Text style={[styles.tplText, { color: active ? theme.mainCompText : theme.textPrimary }]}>
                        {opt.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
              {hasFixedExpenses && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={setupExpTitle}
                    onChangeText={setSetupExpTitle}
                    placeholder="e.g. Rent"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { flex: 1.4, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                  <TextInput
                    value={setupExpAmt}
                    onChangeText={(t) => setSetupExpAmt(sanitizeAmountInput(t))}
                    keyboardType="numeric"
                    placeholder={`${currency} Amount`}
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                </View>
              )}
              {hasMonthlySavings && (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput
                    value={setupSipTitle}
                    onChangeText={setSetupSipTitle}
                    placeholder="e.g. Mutual Fund SIP"
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { flex: 1.4, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                  <TextInput
                    value={setupSipAmt}
                    onChangeText={(t) => setSetupSipAmt(sanitizeAmountInput(t))}
                    keyboardType="numeric"
                    placeholder={`${currency} Amount`}
                    placeholderTextColor={theme.textSecondary}
                    style={[
                      styles.input,
                      { flex: 1, backgroundColor: theme.bgSubtle, borderColor: theme.border, color: theme.textPrimary },
                    ]}
                  />
                </View>
              )}

              <Pressable
                onPress={() => setRepeatMonthly((v) => !v)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
              >
                <Ionicons
                  name={repeatMonthly ? 'checkbox' : 'square-outline'}
                  size={18}
                  color={repeatMonthly ? theme.mainComp : theme.textSecondary}
                />
                <Text style={[styles.itemSub, { color: theme.textPrimary }]}>
                  Repeat every month
                </Text>
              </Pressable>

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
            </ScrollView>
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
              {billKind === 'saving' ? 'Add Monthly SIP / Saving' : 'Add Monthly Fixed Expense'}
            </Text>
            <TextInput
              value={billTitle}
              onChangeText={setBillTitle}
              placeholder={billKind === 'saving' ? 'Name (e.g. Nifty 50 SIP, Emergency Fund)' : 'Name (e.g. Rent, Food, Wi-Fi)'}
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
                    title: billKind === 'saving' ? `${PLANNED_SAVING_PREFIX}${billTitle.trim()}` : billTitle.trim(),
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
      {/* Bucket Transactions Modal */}
      <Modal
        visible={selectedBucket !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedBucket(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: theme.bgCard, borderColor: theme.border, maxHeight: '75%' }]}>
            {(() => {
              const catById = new Map(categories.map((c) => [c.id, c]));
              const cycleTxns = transactions.filter(
                (t) => t.date >= cycleRange.cycleStart && t.date <= cycleRange.cycleEnd
              );
              const bucketTxns = cycleTxns.filter((t) => {
                const catName = (catById.get(t.categoryId)?.name ?? '').toLowerCase();
                const kind = t.entryKind ?? 'expense';
                const isSaving =
                  String(kind).startsWith('investment') ||
                  /(invest|groww|sip|mutual|saving|ppf|nps|fd|rd|emergency)/i.test(catName);
                const isNeed =
                  !isSaving &&
                  /(food|grocer|bill|utilit|rent|transport|fuel|health|medic|educat|emi)/i.test(catName);
                if (selectedBucket === 'savings') return isSaving;
                if (selectedBucket === 'needs') return isNeed && getSpendingContributionPaise(t) > 0;
                return !isSaving && !isNeed && getSpendingContributionPaise(t) > 0;
              });
              const title =
                selectedBucket === 'needs'
                  ? '🏠 Essentials / Needs'
                  : selectedBucket === 'savings'
                  ? '💰 Savings & Investments'
                  : '🛍️ Personal / Wants';
              return (
                <>
                  <View style={styles.rowBetween}>
                    <Text style={[styles.modalTitle, { color: theme.textPrimary }]}>{title}</Text>
                    <Pressable onPress={() => setSelectedBucket(null)}>
                      <Ionicons name="close" size={20} color={theme.textSecondary} />
                    </Pressable>
                  </View>
                  <ScrollView style={{ maxHeight: 340 }}>
                    {bucketTxns.length === 0 ? (
                      <Text style={[styles.emptyText, { color: theme.textSecondary, paddingVertical: 14 }]}>
                        No transactions in this bucket this cycle yet.
                      </Text>
                    ) : (
                      bucketTxns.map((tx, idx) => {
                        const cat = catById.get(tx.categoryId);
                        return (
                          <View
                            key={tx.id}
                            style={[
                              styles.itemRow,
                              idx > 0 && { borderTopWidth: 1, borderTopColor: theme.border },
                            ]}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={[styles.itemTitle, { color: theme.textPrimary }]} numberOfLines={1}>
                                {cat?.emoji ?? '•'} {tx.note || cat?.name || 'Transaction'}
                              </Text>
                              <Text style={[styles.itemSub, { color: theme.textSecondary }]}>
                                {tx.date} • {tx.paymentMode}
                              </Text>
                            </View>
                            <Text style={[styles.guideAmt, { color: theme.expense }]}>
                              -{formatPaise(tx.amountPaise ?? toPaise(tx.amount), currency)}
                            </Text>
                          </View>
                        );
                      })
                    )}
                  </ScrollView>
                </>
              );
            })()}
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
  summaryStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  summaryCol: { gap: 2 },
  summaryLbl: { fontSize: 10, fontFamily: FONTS.extraBold, letterSpacing: 0.6 },
  summaryVal: { fontSize: 14, fontFamily: FONTS.extraBold },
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
  stepLabel: { fontSize: 11, fontFamily: FONTS.extraBold, letterSpacing: 0.7, marginTop: 2 },
  guideRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  guideAmt: { fontSize: 14, fontFamily: FONTS.extraBold, flexShrink: 0 },
  efBanner: { borderRadius: 12, borderWidth: 1, padding: 10 },
});
