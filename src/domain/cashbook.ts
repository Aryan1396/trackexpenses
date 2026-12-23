import type { BusinessParty, BusinessPartyEntry, Transaction } from '../types';

export interface DailyCashSummaryPaise {
  date: string;
  openingCashPaise: number;
  cashSalesPaise: number;
  digitalSalesPaise: number;
  cashCollectionsPaise: number;
  digitalCollectionsPaise: number;
  cashExpensesPaise: number;
  cashSupplierPaymentsPaise: number;
  expectedClosingCashPaise: number;
}

/**
 * Computes physical cash movement for a given date.
 * - Digital (UPI/Card) sales and collections are tracked separately and NEVER inflate physical cash.
 * - Credit udhaar (give_credit) does not enter physical cash until collected (receive_payment).
 */
export function calculateDailyCashSummary(params: {
  date: string;
  openingCashPaise: number;
  transactions: Transaction[];
  partyEntries: BusinessPartyEntry[];
}): DailyCashSummaryPaise {
  let cashSalesPaise = 0;
  let digitalSalesPaise = 0;
  let cashCollectionsPaise = 0;
  let digitalCollectionsPaise = 0;
  let cashExpensesPaise = 0;
  let cashSupplierPaymentsPaise = 0;

  for (const t of params.transactions) {
    if (t.date !== params.date) continue;
    const paise = t.amountPaise ?? Math.round(t.amount * 100);
    if (t.type === 'income') {
      if (t.paymentMode === 'Cash') cashSalesPaise += paise;
      else digitalSalesPaise += paise;
    } else if (t.type === 'expense') {
      if (t.paymentMode === 'Cash') cashExpensesPaise += paise;
    }
  }

  for (const e of params.partyEntries) {
    if (e.date !== params.date) continue;
    if (e.direction === 'receive_payment') {
      if (e.paymentMode === 'Cash') cashCollectionsPaise += e.amountPaise;
      else digitalCollectionsPaise += e.amountPaise;
    } else if (e.direction === 'pay_supplier') {
      if (e.paymentMode === 'Cash') cashSupplierPaymentsPaise += e.amountPaise;
    }
  }

  const expectedClosingCashPaise =
    Math.round(params.openingCashPaise) +
    cashSalesPaise +
    cashCollectionsPaise -
    cashExpensesPaise -
    cashSupplierPaymentsPaise;

  return {
    date: params.date,
    openingCashPaise: Math.round(params.openingCashPaise),
    cashSalesPaise,
    digitalSalesPaise,
    cashCollectionsPaise,
    digitalCollectionsPaise,
    cashExpensesPaise,
    cashSupplierPaymentsPaise,
    expectedClosingCashPaise,
  };
}

export function buildOutstandingPartiesCsv(
  businessName: string,
  parties: BusinessParty[]
): string {
  const header = 'Party,Type,Phone,Direction,Amount(INR)';
  const rows = parties.map((p) => {
    const dir =
      p.netBalancePaise > 0
        ? 'Receivable'
        : p.netBalancePaise < 0
        ? 'Payable'
        : 'Settled';
    const amt = (Math.abs(p.netBalancePaise) / 100).toFixed(2);
    const safeName = `"${p.name.replace(/"/g, '""')}"`;
    const safePhone = `"${p.phone.replace(/"/g, '""')}"`;
    return `${safeName},${p.partyType},${safePhone},${dir},${amt}`;
  });
  return [`# ${businessName} - Outstanding Report`, header, ...rows].join('\n');
}
