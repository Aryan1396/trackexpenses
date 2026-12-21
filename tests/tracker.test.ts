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
import type { Category } from '../src/types.ts';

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
