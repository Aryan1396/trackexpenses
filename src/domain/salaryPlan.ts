export type BudgetTemplateId = '50_30_20' | '60_20_20' | 'custom';

export interface SalaryPlanConfig {
  id: number;
  workspaceId: number;
  takeHomePaise: number;
  paydayDay: number; // 1..28
  templateId: BudgetTemplateId;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  updatedAt: string;
}

export interface SafeToSpendResult {
  configured: boolean;
  daysUntilPayday: number;
  needsBudgetPaise: number;
  wantsBudgetPaise: number;
  savingsTargetPaise: number;
  unpaidBillsPaise: number;
  spentThisCyclePaise: number;
  safeToSpendPaise: number;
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

export function getDaysUntilPayday(paydayDay: number, now = new Date()): number {
  const safeDay = Math.max(1, Math.min(28, Math.round(paydayDay || 1)));
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let nextPayday = new Date(now.getFullYear(), now.getMonth(), safeDay);
  if (nextPayday.getTime() <= today.getTime()) {
    nextPayday = new Date(now.getFullYear(), now.getMonth() + 1, safeDay);
  }
  const diffMs = nextPayday.getTime() - today.getTime();
  return Math.max(1, Math.round(diffMs / 86_400_000));
}

export function calculateSafeToSpend(params: {
  takeHomePaise: number;
  paydayDay: number;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
  unpaidBillsPaise: number;
  spentThisCyclePaise: number;
  now?: Date;
}): SafeToSpendResult {
  const takeHome = Math.max(0, Math.round(params.takeHomePaise));
  if (takeHome <= 0) {
    return {
      configured: false,
      daysUntilPayday: getDaysUntilPayday(params.paydayDay, params.now),
      needsBudgetPaise: 0,
      wantsBudgetPaise: 0,
      savingsTargetPaise: 0,
      unpaidBillsPaise: 0,
      spentThisCyclePaise: 0,
      safeToSpendPaise: 0,
      dailySafePaise: 0,
    };
  }

  const daysUntilPayday = getDaysUntilPayday(params.paydayDay, params.now);
  const needsBudgetPaise = Math.round((takeHome * params.needsPct) / 100);
  const wantsBudgetPaise = Math.round((takeHome * params.wantsPct) / 100);
  const savingsTargetPaise = Math.max(0, takeHome - needsBudgetPaise - wantsBudgetPaise);
  const unpaidBillsPaise = Math.max(0, Math.round(params.unpaidBillsPaise));
  const spentThisCyclePaise = Math.max(0, Math.round(params.spentThisCyclePaise));

  // Spendable pool = Take-home - Savings target - Unpaid upcoming bills - Already spent this cycle
  const safeToSpendPaise =
    takeHome - savingsTargetPaise - unpaidBillsPaise - spentThisCyclePaise;
  const dailySafePaise =
    safeToSpendPaise > 0 ? Math.floor(safeToSpendPaise / daysUntilPayday) : 0;

  return {
    configured: true,
    daysUntilPayday,
    needsBudgetPaise,
    wantsBudgetPaise,
    savingsTargetPaise,
    unpaidBillsPaise,
    spentThisCyclePaise,
    safeToSpendPaise,
    dailySafePaise,
  };
}
