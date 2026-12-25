export type EntryKind =
  | 'expense'
  | 'income'
  | 'loan_given'
  | 'loan_repayment_received'
  | 'loan_borrowed'
  | 'loan_repayment_paid'
  | 'self_transfer'
  | 'atm_withdrawal'
  | 'wallet_topup'
  | 'credit_card_purchase'
  | 'credit_card_payment'
  | 'refund'
  | 'reversal'
  | 'opening_balance'
  | 'owner_contribution'
  | 'owner_drawing'
  | 'investment_purchase'
  | 'investment_withdrawal';

export type LedgerBucket =
  | 'asset'
  | 'expense'
  | 'income'
  | 'receivable'
  | 'payable'
  | 'equity'
  | 'investment';

export interface PostingLine {
  accountId: number | null;
  bucket: LedgerBucket;
  /** Signed integer paise delta. Every balanced journal entry sums to exactly 0. */
  deltaPaise: number;
}

export interface JournalBuildInput {
  kind: EntryKind;
  amountPaise: number;
  accountId: number | null;
  toAccountId?: number | null;
}

export function assertBalancedPostings(postings: PostingLine[]): PostingLine[] {
  if (postings.length < 2) {
    throw new Error('Journal entry must contain at least 2 postings.');
  }
  const sum = postings.reduce((acc, p) => acc + Math.round(p.deltaPaise), 0);
  if (sum !== 0) {
    throw new Error(`Unbalanced journal entry: delta sum is ${sum} paise (expected 0).`);
  }
  return postings;
}

/**
 * Builds a balanced double-entry posting set in integer paise.
 * Sign convention:
 *   asset +, receivable +   |   payable -, income -, equity -
 *   expense +               |   every transaction sums to 0.
 */
export function buildJournalPostings(input: JournalBuildInput): PostingLine[] {
  const amt = Math.round(input.amountPaise);
  if (!Number.isFinite(amt) || amt <= 0) {
    throw new Error('Journal amount must be a positive integer in paise.');
  }

  let lines: PostingLine[];
  switch (input.kind) {
    case 'expense':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: null, bucket: 'expense', deltaPaise: amt },
      ];
      break;

    case 'income':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'income', deltaPaise: -amt },
      ];
      break;

    case 'loan_given':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: null, bucket: 'receivable', deltaPaise: amt },
      ];
      break;

    case 'loan_repayment_received':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'receivable', deltaPaise: -amt },
      ];
      break;

    case 'loan_borrowed':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'payable', deltaPaise: -amt },
      ];
      break;

    case 'loan_repayment_paid':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: null, bucket: 'payable', deltaPaise: amt },
      ];
      break;

    case 'self_transfer':
    case 'atm_withdrawal':
    case 'wallet_topup':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: input.toAccountId ?? input.accountId, bucket: 'asset', deltaPaise: amt },
      ];
      break;

    case 'credit_card_purchase':
      // Card liability increases (-amt on payable), bank asset untouched, expense increases (+amt).
      lines = [
        { accountId: null, bucket: 'expense', deltaPaise: amt },
        { accountId: input.accountId, bucket: 'payable', deltaPaise: -amt },
      ];
      break;

    case 'credit_card_payment':
      // Bank asset decreases (-amt), card liability decreases (+amt on payable). Additional expense = 0.
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: input.toAccountId ?? null, bucket: 'payable', deltaPaise: amt },
      ];
      break;

    case 'refund':
    case 'reversal':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'expense', deltaPaise: -amt },
      ];
      break;

    case 'opening_balance':
    case 'owner_contribution':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'equity', deltaPaise: -amt },
      ];
      break;

    case 'owner_drawing':
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: null, bucket: 'equity', deltaPaise: amt },
      ];
      break;

    case 'investment_purchase':
      // Bank asset decreases (-amt), investment asset increases (+amt). Spending = 0.
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: -amt },
        { accountId: null, bucket: 'investment', deltaPaise: amt },
      ];
      break;

    case 'investment_withdrawal':
      // Bank asset increases (+amt), investment asset decreases (-amt). Income = 0.
      lines = [
        { accountId: input.accountId, bucket: 'asset', deltaPaise: amt },
        { accountId: null, bucket: 'investment', deltaPaise: -amt },
      ];
      break;
  }

  return assertBalancedPostings(lines);
}

export interface LedgerSummaryPaise {
  netAssetDeltaPaise: number;
  expenseDeltaPaise: number;
  incomeDeltaPaise: number;
  receivableDeltaPaise: number;
  payableDeltaPaise: number;
}

export function summarizeLedgerPostings(postings: PostingLine[]): LedgerSummaryPaise {
  let netAssetDeltaPaise = 0;
  let expenseDeltaPaise = 0;
  let incomeDeltaPaise = 0;
  let receivableDeltaPaise = 0;
  let payableDeltaPaise = 0;

  for (const p of postings) {
    switch (p.bucket) {
      case 'asset':
        netAssetDeltaPaise += p.deltaPaise;
        break;
      case 'expense':
        expenseDeltaPaise += p.deltaPaise;
        break;
      case 'income':
        incomeDeltaPaise += -p.deltaPaise;
        break;
      case 'receivable':
        receivableDeltaPaise += p.deltaPaise;
        break;
      case 'payable':
        payableDeltaPaise += -p.deltaPaise;
        break;
      default:
        break;
    }
  }

  return {
    netAssetDeltaPaise,
    expenseDeltaPaise,
    incomeDeltaPaise,
    receivableDeltaPaise,
    payableDeltaPaise,
  };
}

export function computeKhataNetDeltaPaise(
  direction: 'you_gave' | 'you_received' | 'you_borrowed' | 'you_repaid',
  amountPaise: number
): number {
  const amt = Math.max(0, Math.round(amountPaise));
  switch (direction) {
    case 'you_gave':
    case 'you_repaid':
      return amt;
    case 'you_received':
    case 'you_borrowed':
      return -amt;
  }
}
