import type { EntryType, PaymentMode, Transaction } from '../types';

export interface TransactionFilterOptions {
  query?: string;
  type?: EntryType | 'refund' | 'all';
  paymentMode?: PaymentMode | 'all';
  categoryId?: number | 'all';
  minAmount?: number;
  startDate?: string;
  endDate?: string;
}

export function filterTransactions(
  transactions: Transaction[],
  options: TransactionFilterOptions
): Transaction[] {
  const q = (options.query ?? '').trim().toLowerCase();
  const minAmt =
    typeof options.minAmount === 'number' && Number.isFinite(options.minAmount)
      ? options.minAmount
      : 0;

  return transactions.filter((t) => {
    if (options.type && options.type !== 'all') {
      if (options.type === 'refund') {
        if (t.entryKind !== 'refund') return false;
      } else if (options.type === 'income') {
        if (t.type !== 'income' || t.entryKind === 'refund') return false;
      } else if (t.type !== options.type) {
        return false;
      }
    }
    if (
      options.paymentMode &&
      options.paymentMode !== 'all' &&
      t.paymentMode !== options.paymentMode
    ) {
      return false;
    }
    if (
      typeof options.categoryId === 'number' &&
      t.categoryId !== options.categoryId
    ) {
      return false;
    }
    if (minAmt > 0 && t.amount < minAmt) {
      return false;
    }
    if (options.startDate && t.date < options.startDate) {
      return false;
    }
    if (options.endDate && t.date > options.endDate) {
      return false;
    }
    if (q) {
      const noteMatch = (t.note || '').toLowerCase().includes(q);
      const modeMatch = (t.paymentMode || '').toLowerCase().includes(q);
      const dateMatch = (t.date || '').includes(q);
      const amountMatch = String(t.amount).includes(q);
      if (!noteMatch && !modeMatch && !dateMatch && !amountMatch) {
        return false;
      }
    }
    return true;
  });
}
