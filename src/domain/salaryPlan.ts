export type BudgetTemplateId = '50_30_20' | '60_20_20' | 'custom';

export interface SalaryPlanConfig {
  id: number;
  workspaceId: number;
  takeHomePaise: number;
  paydayDay: number; // 1..31
  templateId: BudgetTemplateId;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  updatedAt: string;
}

export interface SafeToSpendResult {
  configured: boolean;
  cycleStart: string;
  cycleEnd: string;
  daysUntilPayday: number;
  needsBudgetPaise: number;
  wantsBudgetPaise: number;
  savingsTargetPaise: number;
  unpaidBillsPaise: number;
  spentThisCyclePaise: number;
  safeToSpendPaise: number;
  shortfallPaise: number;
  dailySafePaise: number;
}

export const BUDGET_TEMPLATES: Record<
  BudgetTemplateId,
  { label: string; desc: string; needsPct: number; wantsPct: number; savingsPct: number }
> = {
  '50_30_20': {
    label: '50 / 30 / 20',
    desc: '50% Needs • 30% Wants • 20% Savings',
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
  },
  '60_20_20': {
    label: '60 / 20 / 20',
    desc: '60% Needs • 20% Wants • 20% Savings',
    needsPct: 60,
    wantsPct: 20,
    savingsPct: 20,
  },
  custom: {
    label: 'Custom',
    desc: 'Set your own Needs, Wants & Savings split',
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
  },
};

export function clampPaydayDay(paydayDay: number): number {
  const n = Math.round(paydayDay || 1);
  return Math.max(1, Math.min(31, n));
}

export function validateSalaryPercentages(
  needsPct: number,
  wantsPct: number,
  savingsPct: number
): void {
  if (needsPct < 0 || wantsPct < 0 || savingsPct < 0) {
    throw new Error('Salary percentages cannot be negative.');
  }
  const total = Math.round((needsPct + wantsPct + savingsPct) * 100) / 100;
  if (Math.abs(total - 100) > 0.01) {
    throw new Error(`Needs + Wants + Savings must equal 100% (currently ${total}%).`);
  }
}

function resolvePaydayInMonth(year: number, monthIndex: number, paydayDay: number): Date {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const effectiveDay = Math.min(clampPaydayDay(paydayDay), daysInMonth);
  return new Date(year, monthIndex, effectiveDay);
}

function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getSalaryCycleRange(
  paydayDay: number,
  now = new Date()
): { cycleStart: string; cycleEnd: string; daysUntilPayday: number } {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const thisMonthPayday = resolvePaydayInMonth(now.getFullYear(), now.getMonth(), paydayDay);

  let cycleStartDate: Date;
  let nextPaydayDate: Date;
  if (today.getTime() >= thisMonthPayday.getTime()) {
    cycleStartDate = thisMonthPayday;
    nextPaydayDate = resolvePaydayInMonth(now.getFullYear(), now.getMonth() + 1, paydayDay);
  } else {
    cycleStartDate = resolvePaydayInMonth(now.getFullYear(), now.getMonth() - 1, paydayDay);
    nextPaydayDate = thisMonthPayday;
  }

  const cycleEndDate = new Date(
    nextPaydayDate.getFullYear(),
    nextPaydayDate.getMonth(),
    nextPaydayDate.getDate() - 1
  );
  const daysUntilPayday = Math.max(
    1,
    Math.round((nextPaydayDate.getTime() - today.getTime()) / 86_400_000)
  );

  return {
    cycleStart: formatIsoDate(cycleStartDate),
    cycleEnd: formatIsoDate(cycleEndDate),
    daysUntilPayday,
  };
}

export function getDaysUntilPayday(paydayDay: number, now = new Date()): number {
  return getSalaryCycleRange(paydayDay, now).daysUntilPayday;
}

export function calculateSafeToSpend(params: {
  takeHomePaise: number;
  paydayDay: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  unpaidBillsPaise: number;
  spentThisCyclePaise: number;
  monthlyBudgetPaise?: number;
  availableCashAfterReservesPaise?: number;
  now?: Date;
}): SafeToSpendResult {
  const takeHome = Math.max(0, Math.round(params.takeHomePaise));
  const { cycleStart, cycleEnd, daysUntilPayday } = getSalaryCycleRange(
    params.paydayDay,
    params.now
  );

  if (takeHome <= 0) {
    return {
      configured: false,
      cycleStart,
      cycleEnd,
      daysUntilPayday,
      needsBudgetPaise: 0,
      wantsBudgetPaise: 0,
      savingsTargetPaise: 0,
      unpaidBillsPaise: 0,
      spentThisCyclePaise: 0,
      safeToSpendPaise: 0,
      shortfallPaise: 0,
      dailySafePaise: 0,
    };
  }

  validateSalaryPercentages(params.needsPct, params.wantsPct, params.savingsPct);

  const needsBudgetPaise = Math.round((takeHome * params.needsPct) / 100);
  const wantsBudgetPaise = Math.round((takeHome * params.wantsPct) / 100);
  const savingsTargetPaise = Math.max(0, takeHome - needsBudgetPaise - wantsBudgetPaise);
  const unpaidBillsPaise = Math.max(0, Math.round(params.unpaidBillsPaise));
  const spentThisCyclePaise = Math.max(0, Math.round(params.spentThisCyclePaise));

  const salaryRemainingPaise =
    takeHome - savingsTargetPaise - unpaidBillsPaise - spentThisCyclePaise;
  const budgetCapPaise =
    params.monthlyBudgetPaise && params.monthlyBudgetPaise > 0
      ? Math.round(params.monthlyBudgetPaise) - spentThisCyclePaise - unpaidBillsPaise
      : Number.POSITIVE_INFINITY;
  const cashCapPaise =
    typeof params.availableCashAfterReservesPaise === 'number'
      ? Math.round(params.availableCashAfterReservesPaise) - unpaidBillsPaise
      : Number.POSITIVE_INFINITY;

  const rawSafePaise = Math.min(salaryRemainingPaise, budgetCapPaise, cashCapPaise);
  const shortfallPaise = rawSafePaise < 0 ? Math.abs(rawSafePaise) : 0;
  const safeToSpendPaise = Math.max(0, rawSafePaise);
  const dailySafePaise =
    safeToSpendPaise > 0 ? Math.floor(safeToSpendPaise / daysUntilPayday) : 0;

  return {
    configured: true,
    cycleStart,
    cycleEnd,
    daysUntilPayday,
    needsBudgetPaise,
    wantsBudgetPaise,
    savingsTargetPaise,
    unpaidBillsPaise,
    spentThisCyclePaise,
    safeToSpendPaise,
    shortfallPaise,
    dailySafePaise,
  };
}

export const PLANNED_SAVING_PREFIX = '[SIP] ';

export function isPlannedSavingTitle(title: string): boolean {
  return title.trim().startsWith(PLANNED_SAVING_PREFIX);
}

export function formatPlannedItemTitle(title: string): string {
  return title.trim().replace(/^\[SIP\]\s*/i, '').trim();
}

export function matchDebitToPlannedBill<
  T extends { id: number; title: string; amountPaise: number; paidCycleKey: string }
>(params: {
  amountPaise: number;
  merchantHint?: string;
  note?: string;
  bills: T[];
  cycleKey: string;
}): T | null {
  const unpaid = params.bills.filter((b) => b.paidCycleKey !== params.cycleKey);
  if (unpaid.length === 0 || params.amountPaise <= 0) return null;
  const hay = `${params.merchantHint ?? ''} ${params.note ?? ''}`.toLowerCase();

  // 1. Prefer exact amount + keyword match
  for (const b of unpaid) {
    if (Math.abs(b.amountPaise - params.amountPaise) <= 100) {
      const words = formatPlannedItemTitle(b.title)
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3);
      if (words.some((w) => hay.includes(w))) {
        return b;
      }
    }
  }
  // 2. Fallback: exact paise match when only one unpaid bill has that exact amount
  const exactMatches = unpaid.filter((b) => b.amountPaise === params.amountPaise);
  return exactMatches.length === 1 ? exactMatches[0] : null;
}

export function isLikelySalaryCredit(credit: {
  amountPaise: number;
  merchantHint?: string;
  note?: string;
}): boolean {
  if (credit.amountPaise <= 0) return false;
  const hay = `${credit.merchantHint ?? ''} ${credit.note ?? ''}`.toLowerCase();
  if (/(salary|sal\b|payroll|stipend|wages)/i.test(hay)) {
    return true;
  }
  return credit.amountPaise >= 500_000; // ₹5,000+
}

export function computeEssentialsPersonalSavings(params: {
  takeHomePaise: number;
  needsBudgetPaise: number;
  wantsBudgetPaise: number;
  savingsTargetPaise: number;
  bills: Array<{ title: string; amountPaise: number }>;
}): { essentialsPaise: number; personalPaise: number; savingsPaise: number } {
  const fixedBillsPaise = params.bills
    .filter((b) => !isPlannedSavingTitle(b.title))
    .reduce((s, b) => s + b.amountPaise, 0);
  const sipBillsPaise = params.bills
    .filter((b) => isPlannedSavingTitle(b.title))
    .reduce((s, b) => s + b.amountPaise, 0);

  const essentialsPaise = fixedBillsPaise > 0 ? fixedBillsPaise : params.needsBudgetPaise;
  const savingsPaise = sipBillsPaise > 0 ? sipBillsPaise : params.savingsTargetPaise;
  const personalPaise =
    fixedBillsPaise > 0 || sipBillsPaise > 0
      ? Math.max(0, params.takeHomePaise - essentialsPaise - savingsPaise)
      : params.wantsBudgetPaise;

  return { essentialsPaise, personalPaise, savingsPaise };
}

export function getDueSoonBills<
  T extends { id: number; title: string; amountPaise: number; dueDay: number; paidCycleKey: string }
>(bills: T[], cycleKey: string, now = new Date()): Array<T & { dueLabel: 'today' | 'tomorrow' }> {
  const todayDay = now.getDate();
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const tomorrowDay = tomorrow.getDate();

  return bills
    .filter((b) => b.paidCycleKey !== cycleKey)
    .map((b) => {
      if (b.dueDay === todayDay) return { ...b, dueLabel: 'today' as const };
      if (b.dueDay === tomorrowDay) return { ...b, dueLabel: 'tomorrow' as const };
      return null;
    })
    .filter((x): x is T & { dueLabel: 'today' | 'tomorrow' } => x !== null);
}

export type PlanBucketType = 'needs' | 'wants' | 'savings';

export function classifyTransactionPlanBucket(
  categoryName: string,
  entryKind?: string | null
): PlanBucketType {
  const kind = entryKind ?? 'expense';
  if (
    String(kind).startsWith('investment') ||
    /(invest|groww|sip|mutual|saving|ppf|nps|fd|rd|emergency)/i.test(categoryName)
  ) {
    return 'savings';
  }
  if (
    /(food|grocer|bill|utilit|rent|transport|fuel|health|medic|educat|emi)/i.test(categoryName)
  ) {
    return 'needs';
  }
  return 'wants';
}
