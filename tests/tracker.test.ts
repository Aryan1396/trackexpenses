import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeMerchantKey,
  resolveAutoCategoryId,
  resolveAutoCategoryMatch,
} from '../src/utils/categoryMatcher.ts';
import {
  formatCurrency,
  formatShortCurrency,
  sanitizeAmountInput,
  toDateKey,
} from '../src/utils/format.ts';
import {
  allocateSplitPaise,
  allocateWeightedPaise,
  formatPaise,
  fromPaise,
  parseStrictRupeesToPaise,
  parseStrictUnits,
  toPaise,
} from '../src/domain/money.ts';
import {
  buildJournalPostings,
  computeKhataNetDeltaPaise,
  type EntryKind,
  summarizeLedgerPostings,
} from '../src/domain/accounting.ts';
import { filterTransactions } from '../src/utils/transactionFilters.ts';
import { calculateSafeToSpend } from '../src/domain/salaryPlan.ts';
import { SUPABASE_CONFIG } from '../src/services/synchronisation/supabaseConfig.ts';
import { calculateSplitBreakdown } from '../src/domain/splitting.ts';
import {
  buildShareInviteMessage,
  formatPublicCode,
  normalizeHandle,
  parseTrackerQrOrLink,
} from '../src/domain/identity.ts';
import {
  calculateLotDisposal,
  summarizePortfolio,
} from '../src/domain/investments.ts';
import {
  computeFinancialSummary,
  getSpendingContributionPaise,
} from '../src/domain/financialSummary.ts';
import { validateBackupSnapshot } from '../src/domain/backupValidator.ts';
import {
  getAvailableKindsForDirection,
  validateClassification,
} from '../src/domain/classification.ts';
import { buildPaymentReminderMessage } from '../src/domain/reminders.ts';
import {
  buildOutstandingPartiesCsv,
  calculateDailyCashSummary,
} from '../src/domain/cashbook.ts';
import { hasBusinessPermission } from '../src/domain/staffRoles.ts';
import { parseAndReconcilePartiesCsv } from '../src/domain/importReconcile.ts';
import { hashAppPin, verifyAppPin } from '../src/domain/security.ts';
import { t } from '../src/localisation/translations.ts';
import {
  decryptBackupPayload,
  encryptBackupPayload,
  isEncryptedBackupEnvelope,
} from '../src/services/backup/backupCrypto.ts';
import type { BusinessParty, BusinessPartyEntry, Category, Transaction } from '../src/types.ts';

const MOCK_CATEGORIES: Category[] = [
  { id: 1, name: 'Food', emoji: '🍔', color: '#F97316', monthlyBudget: 9000, isCustom: false },
  { id: 2, name: 'Transport', emoji: '🚕', color: '#0EA5E9', monthlyBudget: 5000, isCustom: false },
  { id: 3, name: 'Shopping', emoji: '🛍️', color: '#F43F5E', monthlyBudget: 6000, isCustom: false },
  { id: 4, name: 'Bills', emoji: '⚡', color: '#F59E0B', monthlyBudget: 4000, isCustom: false },
  { id: 5, name: 'Health', emoji: '💊', color: '#10B981', monthlyBudget: 3000, isCustom: false },
  { id: 6, name: 'Groceries', emoji: '🛒', color: '#14B8A6', monthlyBudget: 4500, isCustom: false },
  { id: 7, name: 'Entertainment', emoji: '🎬', color: '#3B82F6', monthlyBudget: 2500, isCustom: false },
  { id: 8, name: 'Travel', emoji: '✈️', color: '#06B6D4', monthlyBudget: 5000, isCustom: false },
  { id: 9, name: 'Education', emoji: '📚', color: '#D97706', monthlyBudget: 3000, isCustom: false },
  { id: 10, name: 'Subscriptions', emoji: '📱', color: '#EC4899', monthlyBudget: 1500, isCustom: false },
  { id: 11, name: 'Other', emoji: '📦', color: '#6B7280', monthlyBudget: 2000, isCustom: false },
];

// Mirror of PaymentMessageParser.kt rules for verifying all real-world Indian SMS/notification formats
const IGNORE_KEYWORDS = [
  'otp',
  'one time password',
  'verification code',
  'do not share',
  'requested',
  'has requested',
  'collect request',
  'approve to pay',
  'decline',
  'declined',
  'failed',
  'unsuccessful',
  'reversed',
  'refund',
  'credited',
  'deposited',
  'cashback',
  'will be debited',
  'due on',
  'bill generated',
  'statement generated',
  'reminder',
];

const DEBIT_KEYWORDS = [
  'debited',
  'spent',
  'paid',
  'sent rs',
  'sent ₹',
  'sent inr',
  'withdrawn',
  'payment of',
  'purchase of',
  'txn of',
  'transaction of',
  'transferred',
];

const AMOUNT_REGEX = /(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;

function parseMessageSim(
  rawText: string,
  titleHint = '',
  packageHint = '',
  dedupState?: { lastAmt: number; lastTime: number; now: number }
): { amount: number; paymentMode: 'UPI' | 'Card' | 'Cash'; merchant: string } | null {
  const combined = [titleHint, rawText].filter((s) => s.trim().length > 0).join(' ').trim();
  if (combined.length < 8) return null;
  const lower = combined.toLowerCase();
  if (IGNORE_KEYWORDS.some((kw) => lower.includes(kw))) return null;
  if (!DEBIT_KEYWORDS.some((kw) => lower.includes(kw))) return null;

  const match = combined.match(AMOUNT_REGEX);
  if (!match) return null;
  const amount = Number(match[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) return null;

  if (
    dedupState &&
    dedupState.lastAmt > 0 &&
    Math.abs(dedupState.lastAmt - amount) < 0.01 &&
    dedupState.now - dedupState.lastTime < 45_000
  ) {
    return null;
  }

  let paymentMode: 'UPI' | 'Card' | 'Cash' = 'UPI';
  if (lower.includes('atm') || lower.includes('cash withdrawal')) {
    paymentMode = 'Cash';
  } else if (
    lower.includes('card') ||
    lower.includes('pos ') ||
    lower.includes('credit') ||
    lower.includes('debit card')
  ) {
    paymentMode = 'Card';
  }

  const m1 = combined.match(/(?:paid\s+to|sent\s+to|to)\s+([A-Za-z0-9@._&\-\s]{2,32})/i);
  const m2 = combined.match(/(?:at|info[:\s]+)\s*([A-Za-z0-9@._&\-\s]{2,32})/i);
  const rawMerchant = (m1?.[1] ?? m2?.[1] ?? titleHint).trim();
  const merchant = rawMerchant
    .split(/\b(on|via|ref|upi|avl|bal|a\/c|acct|if|not|call)\b/i)[0]
    .replace(/[.,:;*]+$/, '')
    .trim()
    .slice(0, 28);

  if (dedupState) {
    dedupState.lastAmt = amount;
    dedupState.lastTime = dedupState.now;
  }

  return { amount, paymentMode, merchant };
}

test('Auto-category matcher routes known merchants accurately', () => {
  const emptyRules = new Map<string, number>();
  const cases: Array<[string, string, number]> = [
    ['Paid ₹340 to Zomato via UPI', 'Zomato', 1],
    ['Paid ₹250 to Swiggy via UPI', 'Swiggy', 1],
    ['Rs. 199 spent at Swiggy Instamart', 'Swiggy Instamart', 6],
    ['₹280 paid to Starbucks Coffee', 'Starbucks', 1],
    ['INR 1,240.00 debited for DMart Ready', 'DMart', 6],
    ['Paid ₹450 to BigBasket', 'BigBasket', 6],
    ['Rs 185 paid to Uber India', 'Uber', 2],
    ['INR 500 spent at HPCL Petrol Pump', 'HPCL Petrol', 2],
    ['₹1,499 paid to Amazon Pay', 'Amazon', 3],
    ['Rs. 899 debited for Flipkart', 'Flipkart', 3],
    ['Paid ₹299 to Jio Prepaid Recharge', 'Jio', 4],
    ['Rs. 1,850 paid to BESCOM Electricity', 'BESCOM', 4],
    ['Paid ₹420 to Apollo Pharmacy', 'Apollo Pharmacy', 5],
    ['Rs. 649 spent at BookMyShow', 'BookMyShow', 7],
    ['INR 4,500 paid to IndiGo Airlines', 'IndiGo', 8],
    ['Paid ₹999 to Udemy Course', 'Udemy', 9],
    ['Rs. 199 debited for Apple.com/bill', 'Apple.com/bill', 10],
  ];

  for (const [hint, note, expectedCatId] of cases) {
    const actual = resolveAutoCategoryMatch(hint, note, MOCK_CATEGORIES, emptyRules);
    assert.deepEqual(
      actual,
      { categoryId: expectedCatId, matched: true },
      `Expected "${note}" -> cat ${expectedCatId}, got ${JSON.stringify(actual)}`
    );
  }

  const unknown = resolveAutoCategoryMatch(
    'Paid ₹150 to Random Unknown Shop',
    'Random Unknown Shop',
    MOCK_CATEGORIES,
    emptyRules
  );
  assert.deepEqual(unknown, { categoryId: null, matched: false });
  assert.equal(
    resolveAutoCategoryId('Paid ₹150 to Random Unknown Shop', 'Random Unknown Shop', MOCK_CATEGORIES, emptyRules),
    null
  );
});

test('Auto-category matcher supports learned merchant rules & custom categories', () => {
  const learned = new Map<string, number>([
    [normalizeMerchantKey('Ramesh Tea Stall'), 1],
    [normalizeMerchantKey('City Parking'), 2],
  ]);

  assert.equal(
    resolveAutoCategoryId('Paid ₹20 to Ramesh Tea Stall', 'Ramesh Tea Stall', MOCK_CATEGORIES, learned),
    1
  );
  assert.equal(
    resolveAutoCategoryId('Paid ₹40 to City Parking', 'City Parking', MOCK_CATEGORIES, learned),
    2
  );

  const withCustom: Category[] = [
    ...MOCK_CATEGORIES,
    { id: 99, name: 'Pets', emoji: '🐶', color: '#8B5CF6', monthlyBudget: 2500, isCustom: true },
  ];
  assert.equal(
    resolveAutoCategoryId('Paid ₹750 to Happy Pets Clinic', 'Happy Pets Clinic', withCustom, new Map()),
    99
  );
});

test('Payment parser extracts amount, mode, and merchant from real bank & UPI formats', () => {
  const r1 = parseMessageSim('Your A/c XX4321 debited by Rs.450.00 on 15-12-26 paid to Zomato via UPI.');
  assert.deepEqual(r1, { amount: 450, paymentMode: 'UPI', merchant: 'Zomato' });

  const r2 = parseMessageSim('INR 1,299.50 spent on HDFC Credit Card XX9012 at Amazon India on 15Dec.');
  assert.deepEqual(r2, { amount: 1299.5, paymentMode: 'Card', merchant: 'Amazon India' });

  const r3 = parseMessageSim('₹2,000 withdrawn at SBI ATM on 15-12-26.');
  assert.deepEqual(r3, { amount: 2000, paymentMode: 'Cash', merchant: 'SBI ATM' });

  const r4 = parseMessageSim('Paid ₹85 to Chai Point', 'Google Pay', 'com.google.android.apps.nbu.paisa.user');
  assert.deepEqual(r4, { amount: 85, paymentMode: 'UPI', merchant: 'Chai Point' });

  const r5 = parseMessageSim('Sent ₹320 to Uber India', 'PhonePe', 'com.phonepe.app');
  assert.deepEqual(r5, { amount: 320, paymentMode: 'UPI', merchant: 'Uber India' });
});

test('Payment parser ignores OTPs, credits, refunds, failed txns, and requests', () => {
  const ignored = [
    'Your OTP for Rs. 1,500 transaction at Amazon is 482910. Do not share.',
    'Rs. 5,000.00 credited to your A/c XX1234 via UPI.',
    'Refund of Rs. 299.00 processed to your HDFC Card.',
    'Transaction of ₹450 at Zomato failed due to insufficient balance.',
    'Rohan has requested ₹500 on Google Pay. Approve to pay.',
    'Your electricity bill of Rs. 1,400 is due on 20-12-26.',
    'Rs. 120 cashback credited to your Paytm Wallet!',
  ];

  for (const msg of ignored) {
    assert.equal(parseMessageSim(msg), null, `Should ignore: ${msg}`);
  }
});

test('Payment parser deduplicates Bank SMS + GPay alert within 45s window', () => {
  const dedup = { lastAmt: -1, lastTime: 0, now: 1_000_000 };
  const first = parseMessageSim('A/c XX1122 debited Rs. 250 paid to Swiggy via UPI', 'Bank SMS', 'sms', dedup);
  assert.ok(first !== null);

  dedup.now = 1_012_000; // 12 seconds later, same ₹250 from GPay
  const duplicate = parseMessageSim('Paid ₹250 to Swiggy', 'Google Pay', 'gpay', dedup);
  assert.equal(duplicate, null);

  dedup.now = 1_015_000; // 15 seconds later, DIFFERENT amount ₹60
  const differentAmt = parseMessageSim('Paid ₹60 to Metro', 'Google Pay', 'gpay', dedup);
  assert.ok(differentAmt !== null);

  dedup.now = 1_065_000; // 50 seconds later, same ₹60 again -> allowed
  const laterSameAmt = parseMessageSim('Paid ₹60 to Metro', 'Google Pay', 'gpay', dedup);
  assert.ok(laterSameAmt !== null);
});

test('Format & input sanitization utilities handle edge cases', () => {
  assert.equal(formatCurrency(0), '₹0');
  assert.equal(formatCurrency(18450), '₹18,450');
  assert.equal(formatCurrency(125000), '₹1,25,000');
  assert.equal(formatShortCurrency(0), '₹0');
  assert.equal(formatShortCurrency(450), '₹450');
  assert.equal(formatShortCurrency(7300), '₹7.3k');
  assert.equal(formatShortCurrency(150000), '₹1.5L');
  assert.equal(toDateKey(new Date(2026, 0, 5)), '2026-01-05');
  assert.equal(sanitizeAmountInput('₹1,250.567abc'), '1250.56');
  assert.equal(sanitizeAmountInput('12.3.45'), '12.34');
});

test('Integer paise conversion and deterministic split remainder allocation', () => {
  assert.equal(toPaise(10), 1000);
  assert.equal(toPaise(100.5), 10050);
  assert.equal(toPaise('1,200.75'), 120075);
  assert.equal(fromPaise(10050), 100.5);
  assert.equal(formatPaise(1254895075), '₹1,25,48,950.75');
  assert.equal(formatPaise(1845000), '₹18,450');

  // Splitting ₹100 (10000 paise) among 3 people => ₹33.34, ₹33.33, ₹33.33
  const equal3 = allocateSplitPaise(10000, 3);
  assert.deepEqual(equal3, [3334, 3333, 3333]);
  assert.equal(
    equal3.reduce((a, b) => a + b, 0),
    10000
  );

  const weighted = allocateWeightedPaise(10000, [1, 1, 1]);
  assert.deepEqual(weighted, [3334, 3333, 3333]);
  assert.equal(
    weighted.reduce((a, b) => a + b, 0),
    10000
  );
});

test('Double-entry accounting postings balance to 0 and classify financial scenarios accurately', () => {
  const allKinds: EntryKind[] = [
    'expense',
    'income',
    'loan_given',
    'loan_repayment_received',
    'loan_borrowed',
    'loan_repayment_paid',
    'self_transfer',
    'atm_withdrawal',
    'wallet_topup',
    'credit_card_purchase',
    'credit_card_payment',
    'refund',
    'reversal',
    'opening_balance',
    'owner_contribution',
    'owner_drawing',
  ];

  for (const kind of allKinds) {
    const postings = buildJournalPostings({
      kind,
      amountPaise: 50000,
      accountId: 1,
      toAccountId: 2,
    });
    const sum = postings.reduce((acc, p) => acc + p.deltaPaise, 0);
    assert.equal(sum, 0, `Journal postings for ${kind} must sum to 0`);
  }

  // Example C: Loan given ₹2,000 -> bank -₹2,000, receivable +₹2,000, expense ₹0
  const loanGiven = summarizeLedgerPostings(
    buildJournalPostings({ kind: 'loan_given', amountPaise: 200000, accountId: 1 })
  );
  assert.equal(loanGiven.netAssetDeltaPaise, -200000);
  assert.equal(loanGiven.receivableDeltaPaise, 200000);
  assert.equal(loanGiven.expenseDeltaPaise, 0);

  // Example D: Repayment received ₹500 -> bank +₹500, receivable -₹500, income ₹0
  const repayment = summarizeLedgerPostings(
    buildJournalPostings({ kind: 'loan_repayment_received', amountPaise: 50000, accountId: 1 })
  );
  assert.equal(repayment.netAssetDeltaPaise, 50000);
  assert.equal(repayment.receivableDeltaPaise, -50000);
  assert.equal(repayment.incomeDeltaPaise, 0);

  // Example E: Self-transfer ₹5,000 -> wealth unchanged, expense ₹0, income ₹0
  const transfer = summarizeLedgerPostings(
    buildJournalPostings({ kind: 'self_transfer', amountPaise: 500000, accountId: 1, toAccountId: 2 })
  );
  assert.equal(transfer.netAssetDeltaPaise, 0);
  assert.equal(transfer.expenseDeltaPaise, 0);
  assert.equal(transfer.incomeDeltaPaise, 0);

  // Example F: Credit card purchase ₹1,000 -> expense +₹1,000, payable +₹1,000, bank unchanged
  const cardBuy = summarizeLedgerPostings(
    buildJournalPostings({ kind: 'credit_card_purchase', amountPaise: 100000, accountId: 3 })
  );
  assert.equal(cardBuy.expenseDeltaPaise, 100000);
  assert.equal(cardBuy.payableDeltaPaise, 100000);
  assert.equal(cardBuy.netAssetDeltaPaise, 0);

  // Credit card bill payment ₹1,000 -> bank -₹1,000, payable -₹1,000, additional expense ₹0
  const cardPay = summarizeLedgerPostings(
    buildJournalPostings({ kind: 'credit_card_payment', amountPaise: 100000, accountId: 1, toAccountId: 3 })
  );
  assert.equal(cardPay.netAssetDeltaPaise, -100000);
  assert.equal(cardPay.payableDeltaPaise, -100000);
  assert.equal(cardPay.expenseDeltaPaise, 0);
});

test('Activity multi-filter search combines category, amount, mode, and query', () => {
  const txns: Transaction[] = [
    {
      id: 1,
      amount: 650,
      type: 'expense',
      categoryId: 1,
      paymentMode: 'UPI',
      note: 'Zomato Dinner',
      date: '2026-06-12',
      createdAt: '2026-06-12T20:00:00.000Z',
    },
    {
      id: 2,
      amount: 120,
      type: 'expense',
      categoryId: 1,
      paymentMode: 'UPI',
      note: 'Chai',
      date: '2026-06-12',
      createdAt: '2026-06-12T10:00:00.000Z',
    },
    {
      id: 3,
      amount: 900,
      type: 'expense',
      categoryId: 1,
      paymentMode: 'Cash',
      note: 'Restaurant',
      date: '2026-06-14',
      createdAt: '2026-06-14T21:00:00.000Z',
    },
    {
      id: 4,
      amount: 50000,
      type: 'income',
      categoryId: 1,
      paymentMode: 'UPI',
      note: 'Salary',
      date: '2026-06-01',
      createdAt: '2026-06-01T09:00:00.000Z',
    },
  ];

  const matched = filterTransactions(txns, {
    type: 'expense',
    categoryId: 1,
    paymentMode: 'UPI',
    minAmount: 500,
    query: 'zomato',
  });
  assert.equal(matched.length, 1);
  assert.equal(matched[0].id, 1);
});

test('Unknown individual UPI payees stay pending instead of auto-categorising', () => {
  const emptyRules = new Map<string, number>();
  for (const name of ['Ramesh', 'Mahesh', 'Suresh']) {
    const res = resolveAutoCategoryMatch(
      `Paid ₹60 to ${name} via UPI`,
      name,
      MOCK_CATEGORIES,
      emptyRules
    );
    assert.deepEqual(res, { categoryId: null, matched: false });
  }
});

test('Safe-to-spend engine calculates allocations, bills, and daily safe spend accurately', () => {
  const unconfigured = calculateSafeToSpend({
    takeHomePaise: 0,
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    unpaidBillsPaise: 0,
    spentThisCyclePaise: 0,
  });
  assert.equal(unconfigured.configured, false);

  // ₹50,000 take-home, 50/30/20 => ₹10,000 savings, ₹13,500 unpaid bills, ₹10,000 spent
  // Safe to spend = 50,000 - 10,000 - 13,500 - 10,000 = ₹16,500 (1,650,000 paise)
  const now = new Date(2026, 5, 11); // June 11, payday 1st => 20 days until July 1
  const res = calculateSafeToSpend({
    takeHomePaise: 5_000_000,
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    unpaidBillsPaise: 1_350_000,
    spentThisCyclePaise: 1_000_000,
    now,
  });
  assert.equal(res.configured, true);
  assert.equal(res.daysUntilPayday, 20);
  assert.equal(res.savingsTargetPaise, 1_000_000);
  assert.equal(res.safeToSpendPaise, 1_650_000);
  assert.equal(res.dailySafePaise, 82_500); // ₹825/day
});

test('Personal Khata tracks lending, borrowing, and partial repayments accurately', () => {
  // Lend Rahul ₹2,000, receive ₹300 partial repayment => ₹1,700 receivable
  let net = 0;
  net += computeKhataNetDeltaPaise('you_gave', 200_000);
  net += computeKhataNetDeltaPaise('you_received', 30_000);
  assert.equal(net, 170_000);

  // Borrow ₹500 from Amit, repay ₹200 => -₹300 payable
  let amitNet = 0;
  amitNet += computeKhataNetDeltaPaise('you_borrowed', 50_000);
  amitNet += computeKhataNetDeltaPaise('you_repaid', 20_000);
  assert.equal(amitNet, -30_000);
});

test('Supabase configuration uses public URL and publishable key only', () => {
  assert.ok(SUPABASE_CONFIG.url.startsWith('https://'));
  assert.ok(SUPABASE_CONFIG.publishableKey.startsWith('sb_publishable_'));
});

test('Live bill splitting calculates personal expense and friend receivables accurately', () => {
  // Dinner ₹1,200 paid by You with Rahul, Amit, Neha => ₹300 personal expense + ₹900 receivable
  const dinner = calculateSplitBreakdown({
    totalPaise: 120_000,
    method: 'equal',
    participants: [
      { participantId: 'you', name: 'You', isYou: true },
      { participantId: 'person:1', name: 'Rahul', isYou: false },
      { participantId: 'person:2', name: 'Amit', isYou: false },
      { participantId: 'person:3', name: 'Neha', isYou: false },
    ],
  });
  assert.equal(dinner.yourExpensePaise, 30_000);
  assert.equal(dinner.totalReceivablePaise, 90_000);
  assert.equal(
    dinner.allocations.reduce((s, a) => s + a.sharePaise, 0),
    120_000
  );
});

test('Business Khata generates English, Gujarati, and Hindi payment reminders', () => {
  const en = buildPaymentReminderMessage({
    language: 'en',
    partyName: 'Rahul Patel',
    amountFormatted: '₹520',
    businessName: 'Patel General Store',
  });
  const gu = buildPaymentReminderMessage({
    language: 'gu',
    partyName: 'રાહુલ',
    amountFormatted: '₹520',
    businessName: 'પટેલ જનરલ સ્ટોર',
  });
  const hi = buildPaymentReminderMessage({
    language: 'hi',
    partyName: 'राहुल',
    amountFormatted: '₹520',
    businessName: 'पटेल जनरल स्टोर',
  });
  assert.ok(en.includes('₹520') && en.includes('Patel General Store'));
  assert.ok(gu.includes('₹520') && gu.includes('બાકી'));
  assert.ok(hi.includes('₹520') && hi.includes('बकाया'));
});

test('Cashbook excludes digital UPI sales from physical cash and reconciles daily closing', () => {
  const txns: Transaction[] = [
    {
      id: 1,
      amount: 8000,
      amountPaise: 800_000,
      type: 'income',
      categoryId: 1,
      paymentMode: 'Cash',
      note: 'Cash sales',
      date: '2026-12-23',
      createdAt: '2026-12-23T18:00:00.000Z',
    },
    {
      id: 2,
      amount: 2500,
      amountPaise: 250_000,
      type: 'income',
      categoryId: 1,
      paymentMode: 'UPI',
      note: 'UPI sales',
      date: '2026-12-23',
      createdAt: '2026-12-23T18:05:00.000Z',
    },
    {
      id: 3,
      amount: 1500,
      amountPaise: 150_000,
      type: 'expense',
      categoryId: 1,
      paymentMode: 'Cash',
      note: 'Shop expense',
      date: '2026-12-23',
      createdAt: '2026-12-23T18:10:00.000Z',
    },
  ];
  const entries: BusinessPartyEntry[] = [
    {
      id: 1,
      workspaceId: 2,
      partyId: 1,
      direction: 'receive_payment',
      amountPaise: 200_000,
      paymentMode: 'Cash',
      note: 'Cash collection',
      date: '2026-12-23',
      createdAt: '2026-12-23T18:15:00.000Z',
    },
    {
      id: 2,
      workspaceId: 2,
      partyId: 2,
      direction: 'pay_supplier',
      amountPaise: 300_000,
      paymentMode: 'Cash',
      note: 'Paid supplier',
      date: '2026-12-23',
      createdAt: '2026-12-23T18:20:00.000Z',
    },
  ];

  // Opening 5,000 + Cash Sales 8,000 + Cash Coll 2,000 - Cash Exp 1,500 - Supplier 3,000 = 10,500 (1,050,000 paise)
  const summary = calculateDailyCashSummary({
    date: '2026-12-23',
    openingCashPaise: 500_000,
    transactions: txns,
    partyEntries: entries,
  });
  assert.equal(summary.expectedClosingCashPaise, 1_050_000);
  assert.equal(summary.digitalSalesPaise, 250_000);

  const parties: BusinessParty[] = [
    {
      id: 1,
      workspaceId: 2,
      name: 'Rahul Patel',
      phone: '9876543210',
      address: '',
      partyType: 'customer',
      netBalancePaise: 52_000,
      createdAt: '2026-12-23T18:00:00.000Z',
    },
  ];
  const csv = buildOutstandingPartiesCsv('Patel General Store', parties);
  assert.ok(csv.includes('Rahul Patel') && csv.includes('520.00'));
});

test('Business staff RBAC isolates personal workspace and enforces role permissions', () => {
  assert.equal(hasBusinessPermission('owner', 'view_personal_workspace'), false);
  assert.equal(hasBusinessPermission('manager', 'view_personal_workspace'), false);
  assert.equal(hasBusinessPermission('employee', 'manage_staff'), false);
  assert.equal(hasBusinessPermission('employee', 'record_party_entry'), true);
  assert.equal(hasBusinessPermission('accountant', 'view_reports'), true);
  assert.equal(hasBusinessPermission('accountant', 'save_daily_closing'), false);
});

test('CSV import reconciliation skips duplicates and computes receivable/payable totals', () => {
  const existing: BusinessParty[] = [
    {
      id: 1,
      workspaceId: 2,
      name: 'Rahul Patel',
      phone: '9876543210',
      address: '',
      partyType: 'customer',
      netBalancePaise: 250_000,
      createdAt: '2026-12-23T18:00:00.000Z',
    },
  ];
  const csv = [
    'Party,Type,Phone,Direction,Amount(INR)',
    'Rahul Patel,customer,9876543210,Receivable,2500.00',
    'Amit Store,supplier,9988776655,Payable,1200.00',
    'Neha,customer,9123456789,Receivable,3000.00',
  ].join('\n');

  const report = parseAndReconcilePartiesCsv(csv, existing);
  assert.equal(report.totalRows, 3);
  assert.equal(report.duplicateCount, 1);
  assert.equal(report.newCount, 2);
  assert.equal(report.totalReceivablePaise, 300_000);
  assert.equal(report.totalPayablePaise, 120_000);
});

test('App PIN hashing verifies valid PIN and rejects wrong PIN', () => {
  const hash = hashAppPin('4829');
  assert.ok(hash.length > 8);
  assert.equal(verifyAppPin('4829', hash), true);
  assert.equal(verifyAppPin('1234', hash), false);
});

test('Localisation dictionary translates English, Gujarati, and Hindi strings', () => {
  assert.equal(t('en', 'nav_home'), 'Home');
  assert.equal(t('gu', 'nav_home'), 'હોમ');
  assert.equal(t('hi', 'nav_home'), 'होम');
});

test('Google Drive backup encryption hides plaintext and rejects wrong keys', () => {
  const sampleJson = JSON.stringify({ transactions: [{ id: 1, amount: 1450, note: 'Secret Rent' }] });
  const envelope = encryptBackupPayload(sampleJson, 'tracker-drive-v1:user@example.com');
  assert.equal(isEncryptedBackupEnvelope(envelope), true);
  assert.equal(envelope.ciphertext.includes('Secret Rent'), false);

  const decrypted = decryptBackupPayload(envelope, 'tracker-drive-v1:user@example.com');
  assert.equal(decrypted, sampleJson);

  assert.throws(() => {
    decryptBackupPayload(envelope, 'tracker-drive-v1:wrong@example.com');
  });
});

test('Identity handles normalize safely, format 8-digit IDs, and reject UPI QRs', () => {
  assert.deepEqual(normalizeHandle('@Aryan_Patel'), { ok: true, handle: 'aryan_patel' });
  assert.equal(normalizeHandle('admin').ok, false);
  assert.equal(normalizeHandle('ab').ok, false);
  assert.equal(formatPublicCode('58261409'), '5826 1409');

  assert.deepEqual(parseTrackerQrOrLink('https://tracker.app/u/@jay_shah'), {
    kind: 'tracker_handle',
    handle: 'jay_shah',
  });
  assert.deepEqual(parseTrackerQrOrLink('5826 1409'), {
    kind: 'tracker_code',
    publicCode: '58261409',
  });
  assert.equal(
    parseTrackerQrOrLink('upi://pay?pa=merchant@okaxis&pn=Shop').kind,
    'upi_rejected'
  );

  const invite = buildShareInviteMessage({
    inviterName: 'Aryan',
    handle: 'aryan',
    publicCode: '58261409',
    contextLabel: 'Goa Dinner',
  });
  assert.ok(invite.includes('Aryan invited you to review "Goa Dinner" in Tracker.'));
  assert.ok(invite.includes('https://tracker.app/u/@aryan'));
});

test('Investment lot disposal releases exact FIFO cost basis and computes realised gain', () => {
  const lots = [
    {
      id: 1,
      symbol: 'TCS',
      broker: 'Groww',
      origin: 'market' as const,
      totalUnits: 3,
      remainingUnits: 3,
      totalCostPaise: 100000, // ₹1,000 for 3 units (333.33... each)
      remainingCostPaise: 100000,
      feesPaise: 0,
      tradeDate: '2026-12-01',
    },
  ];

  const partial = calculateLotDisposal({
    lots,
    unitsToSell: 1,
    grossProceedsPaise: 40000, // ₹400
    sellFeesPaise: 500, // ₹5
  });
  assert.equal(partial.costReleasedPaise, 33333);
  assert.equal(partial.netProceedsPaise, 39500);
  assert.equal(partial.realisedGainPaise, 6167);
  assert.equal(partial.allocations[0].newRemainingUnits, 2);
  assert.equal(partial.allocations[0].newRemainingCostPaise, 66667);

  // Final sale of remaining 2 units releases exact remaining 66667 paise (zero residue)
  const finalSale = calculateLotDisposal({
    lots: [
      {
        ...lots[0],
        remainingUnits: partial.allocations[0].newRemainingUnits,
        remainingCostPaise: partial.allocations[0].newRemainingCostPaise,
      },
    ],
    unitsToSell: 2,
    grossProceedsPaise: 80000,
    sellFeesPaise: 0,
  });
  assert.equal(finalSale.costReleasedPaise, 66667);
  assert.equal(finalSale.allocations[0].newRemainingUnits, 0);
  assert.equal(finalSale.allocations[0].newRemainingCostPaise, 0);

  const summary = summarizePortfolio({
    lots: [{ ...lots[0], remainingUnits: 2, remainingCostPaise: 66667 }],
    mandates: [
      { id: 10, symbol: 'SWIGGY', broker: 'Groww', blockedPaise: 1487500, allottedPaise: 0, status: 'blocked' },
    ],
    disposals: [
      {
        id: 1,
        lotId: 1,
        symbol: 'TCS',
        unitsSold: 1,
        grossProceedsPaise: 40000,
        sellFeesPaise: 500,
        netProceedsPaise: partial.netProceedsPaise,
        costReleasedPaise: partial.costReleasedPaise,
        realisedGainPaise: partial.realisedGainPaise,
        tradeDate: '2026-12-20',
      },
    ],
    brokerCashPaise: 39500,
  });
  assert.equal(summary.totalInvestedCostPaise, 66667);
  assert.equal(summary.activeBlockedPaise, 1487500);
  assert.equal(summary.brokerCashPaise, 39500);
  assert.equal(summary.realisedGainPaise, 6167);
});

test('Regression: Financial summary excludes loans, transfers, card payments, and investments', () => {
  const summary = computeFinancialSummary([
    { id: 1, amount: 500, amountPaise: 50000, type: 'expense', entryKind: 'expense', categoryId: 1, paymentMode: 'UPI', note: 'Groceries', date: '2026-12-01', createdAt: '' },
    { id: 2, amount: 5000, amountPaise: 500000, type: 'income', entryKind: 'income', categoryId: 1, paymentMode: 'UPI', note: 'Salary', date: '2026-12-01', createdAt: '' },
    { id: 3, amount: 2000, amountPaise: 200000, type: 'expense', entryKind: 'loan_given', categoryId: 1, paymentMode: 'UPI', note: 'Lent Rahul', date: '2026-12-02', createdAt: '' },
    { id: 4, amount: 1000, amountPaise: 100000, type: 'income', entryKind: 'loan_repayment_received', categoryId: 1, paymentMode: 'UPI', note: 'Rahul repaid', date: '2026-12-03', createdAt: '' },
    { id: 5, amount: 3000, amountPaise: 300000, type: 'expense', entryKind: 'self_transfer', categoryId: 1, paymentMode: 'UPI', note: 'SBI to HDFC', date: '2026-12-04', createdAt: '' },
    { id: 6, amount: 1500, amountPaise: 150000, type: 'expense', entryKind: 'credit_card_payment', categoryId: 1, paymentMode: 'UPI', note: 'Card bill', date: '2026-12-05', createdAt: '' },
    { id: 7, amount: 10000, amountPaise: 1000000, type: 'expense', entryKind: 'investment_purchase', categoryId: 1, paymentMode: 'UPI', note: 'Invest', date: '2026-12-06', createdAt: '' },
    { id: 8, amount: 200, amountPaise: 20000, type: 'income', entryKind: 'refund', categoryId: 1, paymentMode: 'UPI', note: 'Refund', date: '2026-12-07', createdAt: '' },
  ]);
  assert.equal(summary.grossExpensePaise, 50000);
  assert.equal(summary.refundPaise, 20000);
  assert.equal(summary.netExpensePaise, 30000);
  assert.equal(summary.incomePaise, 500000);
});

test('Regression: Broker-separated FIFO disposal and malformed profile URL handling', () => {
  const mixedLots = [
    { id: 1, symbol: 'TCS', broker: 'Groww', origin: 'market' as const, totalUnits: 2, remainingUnits: 2, totalCostPaise: 200000, remainingCostPaise: 200000, feesPaise: 0, tradeDate: '2026-12-01' },
    { id: 2, symbol: 'TCS', broker: 'Zerodha', origin: 'market' as const, totalUnits: 2, remainingUnits: 2, totalCostPaise: 300000, remainingCostPaise: 300000, feesPaise: 0, tradeDate: '2026-12-02' },
  ];
  const zerodhaSale = calculateLotDisposal({
    lots: mixedLots,
    symbol: 'TCS',
    broker: 'Zerodha',
    unitsToSell: 1.5,
    grossProceedsPaise: 270000,
    sellFeesPaise: 0,
  });
  assert.equal(zerodhaSale.allocations.length, 1);
  assert.equal(zerodhaSale.allocations[0].lotId, 2);
  assert.equal(zerodhaSale.costReleasedPaise, 225000);
  assert.equal(zerodhaSale.realisedGainPaise, 45000);

  assert.equal(parseTrackerQrOrLink('https://tracker.app/u/%E0%A4%A').kind, 'invalid');
  assert.equal(parseTrackerQrOrLink('https://evil.com/u/@aryan').kind, 'invalid');
  assert.equal(parseTrackerQrOrLink('http://tracker.app/u/@aryan').kind, 'invalid');
  assert.equal(parseTrackerQrOrLink('https://tracker.app/u/@aryan/extra').kind, 'invalid');
});

test('Regression: Safe-to-spend caps at monthly budget and reports shortfall instead of negative', () => {
  const capped = calculateSafeToSpend({
    takeHomePaise: 2000000, // ₹20,000
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20, // ₹4,000 savings -> ₹16,000 salary remaining
    unpaidBillsPaise: 0,
    spentThisCyclePaise: 0,
    monthlyBudgetPaise: 500000, // ₹5,000 monthly budget
    now: new Date(2026, 11, 10),
  });
  assert.equal(capped.safeToSpendPaise, 500000);
  assert.equal(capped.shortfallPaise, 0);

  const overspent = calculateSafeToSpend({
    takeHomePaise: 2000000,
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    unpaidBillsPaise: 0,
    spentThisCyclePaise: 700000, // ₹7,000 spent against ₹5,000 budget
    monthlyBudgetPaise: 500000,
    now: new Date(2026, 11, 10),
  });
  assert.equal(overspent.safeToSpendPaise, 0);
  assert.equal(overspent.shortfallPaise, 200000);
});

test('Regression: Fractional investment units and split negative/unknown method rejection', () => {
  const summary = summarizePortfolio({
    lots: [
      { id: 1, symbol: 'GOLD', broker: 'Groww', origin: 'market', totalUnits: 0.4, remainingUnits: 0.4, totalCostPaise: 250000, remainingCostPaise: 250000, feesPaise: 0, tradeDate: '2026-12-01' },
    ],
    mandates: [],
    disposals: [],
    brokerCashPaise: 0,
  });
  assert.equal(summary.activeUnits, 0.4);

  assert.throws(() =>
    calculateSplitBreakdown({
      totalPaise: 10000,
      method: 'exact',
      participants: [
        { participantId: 'you', name: 'You', isYou: true, value: -100 },
        { participantId: 'person:1', name: 'Rahul', isYou: false, value: 10100 },
      ],
    })
  );
  assert.throws(() =>
    calculateSplitBreakdown({
      totalPaise: 10000,
      method: 'bogus' as any,
      participants: [{ participantId: 'you', name: 'You', isYou: true }],
    })
  );
});

test('Regression: Strict rupee/unit parsing, unassigned handle reservation, and unpaid bill caps', () => {
  assert.equal(parseStrictRupeesToPaise('1,200'), 120000);
  assert.equal(parseStrictRupeesToPaise('1,25,000.50'), 12500050);
  assert.throws(() => parseStrictRupeesToPaise('2abc'));
  assert.throws(() => parseStrictRupeesToPaise('1.005'));
  assert.throws(() => parseStrictRupeesToPaise('1,2'));

  assert.equal(parseStrictUnits('1.5'), 1.5);
  assert.throws(() => parseStrictUnits('1.5', { integerOnly: true }));
  assert.throws(() => parseStrictUnits('2abc'));
  assert.throws(() => parseStrictUnits('1.23456', { maxDecimals: 4 }));

  assert.equal(normalizeHandle('unassigned').ok, false);

  const budgetWithBill = calculateSafeToSpend({
    takeHomePaise: 2000000,
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    unpaidBillsPaise: 100000, // ₹1,000 rent
    spentThisCyclePaise: 0,
    monthlyBudgetPaise: 500000, // ₹5,000
    availableCashAfterReservesPaise: 2000000,
    now: new Date(2026, 11, 10),
  });
  assert.equal(budgetWithBill.safeToSpendPaise, 400000);

  const cashWithBill = calculateSafeToSpend({
    takeHomePaise: 2000000,
    paydayDay: 1,
    needsPct: 50,
    wantsPct: 30,
    savingsPct: 20,
    unpaidBillsPaise: 100000, // ₹1,000 bill
    spentThisCyclePaise: 0,
    monthlyBudgetPaise: 1000000,
    availableCashAfterReservesPaise: 300000, // ₹3,000 cash
    now: new Date(2026, 11, 10),
  });
  assert.equal(cashWithBill.safeToSpendPaise, 200000);
});

test('Regression: Classification policy blocks incompatible direction/kind combinations', () => {
  assert.throws(() => validateClassification('debit', 'refund'));
  assert.throws(() => validateClassification('debit', 'income'));
  assert.throws(() => validateClassification('credit', 'expense'));
  assert.throws(() => validateClassification('unknown', 'expense'));

  assert.doesNotThrow(() => validateClassification('credit', 'refund'));
  assert.doesNotThrow(() => validateClassification('credit', 'loan_repayment_received'));
  assert.doesNotThrow(() => validateClassification('debit', 'expense'));

  const debitOpts = getAvailableKindsForDirection('debit').map((o) => o.id);
  const creditOpts = getAvailableKindsForDirection('credit').map((o) => o.id);
  assert.equal(debitOpts.includes('refund'), false);
  assert.equal(creditOpts.includes('refund'), true);
  assert.equal(creditOpts.includes('loan_repayment_received'), true);
});

test('Regression: Shared getSpendingContributionPaise & validateBackupSnapshot invariants', () => {
  assert.equal(
    getSpendingContributionPaise({ id: 1, amount: 100, amountPaise: 10000, type: 'expense', entryKind: 'expense', categoryId: 1, paymentMode: 'UPI', note: 'Food', date: '2026-12-01', createdAt: '' }),
    10000
  );
  assert.equal(
    getSpendingContributionPaise({ id: 2, amount: 30, amountPaise: 3000, type: 'income', entryKind: 'refund', categoryId: 1, paymentMode: 'UPI', note: 'Refund', date: '2026-12-01', createdAt: '' }),
    -3000
  );
  for (const kind of ['investment_purchase', 'loan_given', 'loan_repayment_received', 'self_transfer', 'wallet_topup'] as const) {
    assert.equal(
      getSpendingContributionPaise({ id: 3, amount: 500, amountPaise: 50000, type: 'expense', entryKind: kind, categoryId: 1, paymentMode: 'UPI', note: 'Non-spend', date: '2026-12-01', createdAt: '' }),
      0
    );
  }

  const base = {
    version: 3,
    categories: [{ id: 1 }],
    transactions: [],
    workspaces: [{ id: 1 }],
    khataPeople: [{ id: 10, workspace_id: 1, name: 'Rahul' }],
    splitExpenses: [{ id: 5, workspace_id: 1, title: 'Dinner', total_paise: 80000 }],
    khataEntries: [
      { id: 100, workspace_id: 1, person_id: 10, direction: 'you_gave', amount_paise: 40000, split_expense_id: 5 },
      { id: 101, workspace_id: 1, person_id: 10, direction: 'you_received', amount_paise: 5000 },
    ],
  };

  assert.doesNotThrow(() =>
    validateBackupSnapshot({
      ...base,
      repaymentAllocations: [{ id: 1, workspace_id: 1, repayment_id: 101, split_expense_id: 5, person_id: 10, allocated_amount_paise: 5000 }],
    })
  );
  // Overallocated repayment (> ₹50)
  assert.throws(() =>
    validateBackupSnapshot({
      ...base,
      repaymentAllocations: [{ id: 1, workspace_id: 1, repayment_id: 101, split_expense_id: 5, person_id: 10, allocated_amount_paise: 20000 }],
    })
  );
  // Wrong workspace
  assert.throws(() =>
    validateBackupSnapshot({
      ...base,
      repaymentAllocations: [{ id: 1, workspace_id: 999, repayment_id: 101, split_expense_id: 5, person_id: 10, allocated_amount_paise: 5000 }],
    })
  );
  // Invalid source direction ('you_gave' used as repayment)
  assert.throws(() =>
    validateBackupSnapshot({
      ...base,
      repaymentAllocations: [{ id: 1, workspace_id: 1, repayment_id: 100, split_expense_id: 5, person_id: 10, allocated_amount_paise: 5000 }],
    })
  );
  // Legacy backup without allocations flags historical reconciliation
  assert.equal(validateBackupSnapshot({ ...base, version: 2, repaymentAllocations: [] }).needsHistoricalReconciliation, true);
});
