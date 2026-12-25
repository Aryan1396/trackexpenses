import type { EntryKind } from './accounting';

export type PaymentDirection = 'credit' | 'debit' | 'unknown';

export const ALLOWED_KINDS_BY_DIRECTION: Record<
  Exclude<PaymentDirection, 'unknown'>,
  readonly EntryKind[]
> = {
  debit: [
    'expense',
    'self_transfer',
    'investment_purchase',
    'loan_given',
    'loan_repayment_paid',
  ],
  credit: [
    'income',
    'refund',
    'self_transfer',
    'loan_repayment_received',
    'investment_withdrawal',
    'loan_borrowed',
  ],
};

export function validateClassification(
  direction: PaymentDirection | string | undefined,
  entryKind: EntryKind
): void {
  if (direction !== 'credit' && direction !== 'debit') {
    throw new Error('Payment direction must be resolved (paid or received) before approval.');
  }
  const allowed = ALLOWED_KINDS_BY_DIRECTION[direction];
  if (!allowed.includes(entryKind)) {
    throw new Error(
      `Incompatible classification: "${entryKind}" is not allowed for a ${direction} payment.`
    );
  }
}

export function getAvailableKindsForDirection(
  direction: Exclude<PaymentDirection, 'unknown'>
): Array<{ id: EntryKind; label: string }> {
  if (direction === 'credit') {
    return [
      { id: 'income', label: 'Income' },
      { id: 'refund', label: 'Refund' },
      { id: 'loan_repayment_received', label: 'Repayment' },
      { id: 'self_transfer', label: 'Own transfer' },
      { id: 'investment_withdrawal', label: 'Investment return' },
      { id: 'loan_borrowed', label: 'Borrowed' },
    ];
  }
  return [
    { id: 'expense', label: 'Expense' },
    { id: 'self_transfer', label: 'Own transfer' },
    { id: 'investment_purchase', label: 'Investment' },
    { id: 'loan_given', label: 'Money lent' },
    { id: 'loan_repayment_paid', label: 'Loan repayment' },
  ];
}
