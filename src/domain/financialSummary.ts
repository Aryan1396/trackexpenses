import type { Transaction } from '../types';

function toPaise(rupees: number): number {
  return Number.isFinite(rupees) ? Math.round(rupees * 100) : 0;
}

function fromPaise(paise: number): number {
  return Number.isFinite(paise) ? Math.round(paise) / 100 : 0;
}

export interface FinancialSummary {
  grossExpensePaise: number;
  refundPaise: number;
  netExpensePaise: number;
  incomePaise: number;
  grossExpense: number;
  refunds: number;
  netExpense: number;
  income: number;
}

function txnPaise(t: Transaction): number {
  return typeof t.amountPaise === 'number' ? t.amountPaise : toPaise(t.amount);
}

const NON_REPORT_KINDS = new Set([
  'loan_given',
  'loan_borrowed',
  'loan_repayment_received',
  'loan_repayment_paid',
  'self_transfer',
  'atm_withdrawal',
  'wallet_topup',
  'credit_card_payment',
  'opening_balance',
  'owner_contribution',
  'owner_drawing',
  'investment_purchase',
  'investment_withdrawal',
  'reversal',
]);

export function getSpendingContributionPaise(t: Transaction): number {
  const amount = txnPaise(t);
  if (t.entryKind === 'refund') {
    return -amount;
  }
  if (t.entryKind && NON_REPORT_KINDS.has(t.entryKind)) {
    return 0;
  }
  return t.type === 'expense' ? amount : 0;
}

/**
 * Centralised financial summary in integer paise.
 * Refunds reduce expenditure rather than inflating income.
 * Transfers, loans, repayments, card bill payments, and investments are excluded
 * from income and expense totals regardless of generic type labels.
 */
export function computeFinancialSummary(transactions: Transaction[]): FinancialSummary {
  let grossExpensePaise = 0;
  let refundPaise = 0;
  let incomePaise = 0;

  for (const t of transactions) {
    const p = txnPaise(t);
    if (t.entryKind === 'refund') {
      refundPaise += p;
    } else if (t.entryKind && NON_REPORT_KINDS.has(t.entryKind)) {
      continue;
    } else if (t.type === 'expense') {
      grossExpensePaise += p;
    } else if (t.type === 'income') {
      incomePaise += p;
    }
  }

  const netExpensePaise = grossExpensePaise - refundPaise;

  return {
    grossExpensePaise,
    refundPaise,
    netExpensePaise,
    incomePaise,
    grossExpense: fromPaise(grossExpensePaise),
    refunds: fromPaise(refundPaise),
    netExpense: fromPaise(netExpensePaise),
    income: fromPaise(incomePaise),
  };
}

/**
 * Calculates remaining refundable amount (in paise) for an expense transaction
 * given all transactions in the workspace.
 */
export function getRemainingRefundablePaise(
  originalTxn: Transaction,
  allTransactions: Transaction[]
): number {
  const origPaise = txnPaise(originalTxn);
  const alreadyRefunded = allTransactions
    .filter((t) => t.entryKind === 'refund' && t.refundOfTransactionId === originalTxn.id)
    .reduce((sum, t) => sum + txnPaise(t), 0);
  return Math.max(0, origPaise - alreadyRefunded);
}
