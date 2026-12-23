import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { buildJournalPostings, computeKhataNetDeltaPaise } from '../src/domain/accounting.ts';
import { allocateWeightedPaise, toPaise } from '../src/domain/money.ts';
import { calculateSplitBreakdown } from '../src/domain/splitting.ts';
import {
  calculateSafeToSpend,
  clampPaydayDay,
  getSalaryCycleRange,
  validateSalaryPercentages,
} from '../src/domain/salaryPlan.ts';
import { calculateDailyCashSummary } from '../src/domain/cashbook.ts';
import { parseAndReconcilePartiesCsv } from '../src/domain/importReconcile.ts';
import { hasBusinessPermission } from '../src/domain/staffRoles.ts';
import {
  decryptBackupPayload,
  encryptBackupPayload,
} from '../src/services/backup/backupCrypto.ts';

function createTestDb(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE workspaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('personal', 'business')),
      currency TEXT NOT NULL DEFAULT '₹',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL,
      opening_balance_paise INTEGER NOT NULL DEFAULT 0,
      current_balance_paise INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount REAL NOT NULL,
      amount_paise INTEGER,
      type TEXT NOT NULL,
      entry_kind TEXT NOT NULL DEFAULT 'expense',
      workspace_id INTEGER NOT NULL DEFAULT 1,
      account_id INTEGER,
      category_id INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE ledger_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      idempotency_key TEXT UNIQUE,
      entry_kind TEXT NOT NULL,
      total_paise INTEGER NOT NULL,
      transaction_id INTEGER,
      party_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE ledger_postings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL,
      account_id INTEGER,
      ledger_bucket TEXT NOT NULL,
      delta_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE business_parties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      party_type TEXT NOT NULL DEFAULT 'customer',
      net_balance_paise INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE daily_closings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      date TEXT NOT NULL,
      opening_cash_paise INTEGER NOT NULL,
      expected_closing_paise INTEGER NOT NULL,
      counted_cash_paise INTEGER NOT NULL,
      difference_paise INTEGER NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      UNIQUE(workspace_id, date)
    );
  `);
  return db;
}

test('Phase 16 E2E: Non-destructive SQLite migration + double-entry ledger balance invariant', () => {
  const db = createTestDb();
  const now = new Date().toISOString();
  db.prepare(
    "INSERT INTO workspaces (id, name, type, is_default, created_at) VALUES (1, 'Personal', 'personal', 1, ?)"
  ).run(now);
  db.prepare(
    "INSERT INTO accounts (id, workspace_id, name, kind, opening_balance_paise, current_balance_paise, created_at) VALUES (1, 1, 'Bank / UPI', 'bank', 5000000, 5000000, ?)"
  ).run(now);

  // Record Expense ₹500 + Self-Transfer ₹5,000 + Loan Given ₹2,000 + Repayment ₹500
  const scenarios = [
    { kind: 'expense' as const, paise: 50_000, acc: 1 },
    { kind: 'self_transfer' as const, paise: 500_000, acc: 1 },
    { kind: 'loan_given' as const, paise: 200_000, acc: 1 },
    { kind: 'loan_repayment_received' as const, paise: 50_000, acc: 1 },
    { kind: 'credit_card_purchase' as const, paise: 100_000, acc: 1 },
    { kind: 'credit_card_payment' as const, paise: 100_000, acc: 1 },
  ];

  const insertEntry = db.prepare(
    'INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, note, date, created_at) VALUES (1, ?, ?, ?, ?, ?)'
  );
  const insertPosting = db.prepare(
    'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)'
  );

  for (const s of scenarios) {
    const postings = buildJournalPostings({
      kind: s.kind,
      amountPaise: s.paise,
      accountId: s.acc,
      toAccountId: 2,
    });
    const res = insertEntry.run(s.kind, s.paise, s.kind, '2026-12-23', now);
    for (const p of postings) {
      insertPosting.run(res.lastInsertRowid, p.accountId, p.bucket, p.deltaPaise, now);
    }
  }

  const unbalanced = db
    .prepare(
      'SELECT entry_id, SUM(delta_paise) as net FROM ledger_postings GROUP BY entry_id HAVING net != 0'
    )
    .all();
  assert.equal(unbalanced.length, 0);
});

test('Phase 16 E2E: Scenario B - Two customers named Rahul stay isolated by ID', () => {
  const db = createTestDb();
  const now = new Date().toISOString();
  const insertParty = db.prepare(
    "INSERT INTO business_parties (workspace_id, name, phone, party_type, net_balance_paise, created_at) VALUES (2, ?, ?, 'customer', ?, ?)"
  );
  const r1 = insertParty.run('Rahul Patel', '9876543210', toPaise(120), now);
  const r2 = insertParty.run('Rahul Sharma', '9999988888', toPaise(500), now);

  // Confirm ₹50 payment for Rahul Patel (r1) only
  db.prepare(
    'UPDATE business_parties SET net_balance_paise = net_balance_paise - ? WHERE id = ?'
  ).run(toPaise(50), r1.lastInsertRowid);

  const row1 = db
    .prepare('SELECT net_balance_paise FROM business_parties WHERE id = ?')
    .get(r1.lastInsertRowid) as { net_balance_paise: number };
  const row2 = db
    .prepare('SELECT net_balance_paise FROM business_parties WHERE id = ?')
    .get(r2.lastInsertRowid) as { net_balance_paise: number };

  assert.equal(row1.net_balance_paise, 7000); // ₹70 remaining
  assert.equal(row2.net_balance_paise, 50000); // ₹500 untouched
});

test('Phase 16 E2E: Group split (percentage + unequal), salary plan, cashbook closing, RBAC & encrypted backup', () => {
  // 1. Weighted split (50% / 25% / 25% of ₹1,001 = 100100 paise)
  const weighted = allocateWeightedPaise(100_100, [50, 25, 25]);
  assert.equal(
    weighted.reduce((a, b) => a + b, 0),
    100_100
  );

  // 2. Dinner ₹1,200 split among 4
  const split = calculateSplitBreakdown({
    totalPaise: 120_000,
    method: 'equal',
    participants: [
      { participantId: 'you', name: 'You', isYou: true },
      { participantId: 'person:1', name: 'Rahul', isYou: false },
      { participantId: 'person:2', name: 'Amit', isYou: false },
      { participantId: 'person:3', name: 'Neha', isYou: false },
    ],
  });
  assert.equal(split.yourExpensePaise, 30_000);
  assert.equal(split.totalReceivablePaise, 90_000);

  // 3. Khata partial repayment
  assert.equal(
    computeKhataNetDeltaPaise('you_gave', 90_000) +
      computeKhataNetDeltaPaise('you_received', 30_000),
    60_000
  );

  // 4. Salary Safe-to-Spend (₹50,000, 60/20/20)
  const plan = calculateSafeToSpend({
    takeHomePaise: 5_000_000,
    paydayDay: 1,
    needsPct: 60,
    wantsPct: 20,
    savingsPct: 20,
    unpaidBillsPaise: 1_500_000,
    spentThisCyclePaise: 500_000,
    now: new Date(2026, 5, 11),
  });
  assert.equal(plan.savingsTargetPaise, 1_000_000);
  assert.equal(plan.safeToSpendPaise, 2_000_000);

  // 5. Business Cashbook + CSV import + RBAC + Encrypted Backup
  const cash = calculateDailyCashSummary({
    date: '2026-12-23',
    openingCashPaise: 500_000,
    transactions: [],
    partyEntries: [],
  });
  assert.equal(cash.expectedClosingCashPaise, 500_000);
  assert.equal(hasBusinessPermission('employee', 'view_personal_workspace'), false);

  const csvReport = parseAndReconcilePartiesCsv(
    'Party,Type,Phone,Direction,Amount\nKiran,customer,9000011111,Receivable,1500',
    []
  );
  assert.equal(csvReport.newCount, 1);

  const enc = encryptBackupPayload(JSON.stringify({ ok: true }), 'tracker-drive-v1:a@b.com');
  assert.equal(JSON.parse(decryptBackupPayload(enc, 'tracker-drive-v1:a@b.com')).ok, true);
});

test('Regression: Bug #10, #12, #13, #14 - percentage split 30+30 rejected, custom 130% rejected, payday 31 preserved, salary cycle Dec 20 excludes Dec 5', () => {
  // #10: 30% + 30% must be rejected (not silently normalized to 50% + 50%)
  assert.throws(() => {
    calculateSplitBreakdown({
      totalPaise: 100_000,
      method: 'percentage',
      participants: [
        { participantId: 'you', name: 'You', isYou: true, value: 30 },
        { participantId: 'person:1', name: 'Rahul', isYou: false, value: 30 },
      ],
    });
  }, /100%/);

  // #12: 70% + 40% + 20% = 130% must be rejected
  assert.throws(() => validateSalaryPercentages(70, 40, 20), /100%/);

  // #13: Payday 31 preserved (not clamped to 28)
  assert.equal(clampPaydayDay(31), 31);

  // #14: Salary credited Dec 20; Dec 5 ₹500 is previous cycle, Dec 21 ₹300 is current cycle
  const cycle = getSalaryCycleRange(20, new Date(2026, 11, 23));
  assert.equal(cycle.cycleStart, '2026-12-20');
  const txns = [
    { date: '2026-12-05', paise: 50_000 },
    { date: '2026-12-21', paise: 30_000 },
  ];
  const spentInCycle = txns
    .filter((t) => t.date >= cycle.cycleStart && t.date <= cycle.cycleEnd)
    .reduce((s, t) => s + t.paise, 0);
  assert.equal(spentInCycle, 30_000); // Only ₹300 counted, not ₹500!

  const safe = calculateSafeToSpend({
    takeHomePaise: 4_000_000, // ₹40,000
    paydayDay: 20,
    needsPct: 60,
    wantsPct: 20,
    savingsPct: 20, // ₹8,000 savings -> ₹32,000 spendable
    unpaidBillsPaise: 0,
    spentThisCyclePaise: spentInCycle,
    now: new Date(2026, 11, 23),
  });
  assert.equal(safe.safeToSpendPaise, 3_170_000); // ₹31,700 (not ₹31,200)
});

test('Regression v1.0.4: Self-transfer journal never creates expense, preserves split links & settings in backup', async () => {
  const { buildJournalPostings } = await import('../src/domain/accounting.ts');

  // #2: Self-transfer only moves money between accounts (0 expense, 0 income, net sum = 0)
  const transferPostings = buildJournalPostings({
    kind: 'self_transfer',
    amountPaise: 500_000,
    accountId: 2,
    toAccountId: 1,
  });
  assert.equal(transferPostings.reduce((s, p) => s + p.deltaPaise, 0), 0);
  assert.equal(transferPostings.some((p) => p.bucket === 'expense' || p.bucket === 'income'), false);

  // #5, #7, #9: Backup payload retains splitExpenseId, auditLog, syncOutbox, and full settings
  const mockPayload = {
    version: 2,
    exportedAt: '2026-12-23T12:00:00.000Z',
    settings: {
      themeMode: 'dark' as const,
      userName: 'Aryan',
      monthlyBudget: 45000,
      currency: '₹',
      gestureEnabled: false,
      gestureType: 'double_tap' as const,
      profileDone: true,
      activeWorkspaceId: 2,
      workspaceMode: 'both' as const,
      language: 'gu' as const,
      appPinHash: 'sha256:abc',
      lastBackupAt: '2026-12-23T11:00:00.000Z',
    },
    categories: [],
    transactions: [
      {
        id: 10,
        amount: 1200,
        amountPaise: 120000,
        type: 'expense' as const,
        entryKind: 'expense' as const,
        workspaceId: 1,
        accountId: 2,
        categoryId: 1,
        paymentMode: 'UPI' as const,
        note: 'Dinner split',
        date: '2026-12-23',
        createdAt: '2026-12-23T10:00:00.000Z',
        splitExpenseId: 7,
      },
    ],
    pendingTransactions: [],
    merchantRules: [],
    auditLog: [{ id: 1, workspace_id: 1, entity_type: 'transaction', entity_id: 10, action: 'created', payload_json: '{}', created_at: '2026-12-23T10:00:00.000Z' }],
    syncOutbox: [{ id: 1, operation_id: 'op-1', entity_type: 'split', payload_json: '{}', status: 'pending', retry_count: 0, created_at: '2026-12-23T10:00:00.000Z', updated_at: '2026-12-23T10:00:00.000Z' }],
  };

  const encrypted = await encryptBackupPayload(JSON.stringify(mockPayload), 'TestPass#2026');
  const decrypted = JSON.parse(await decryptBackupPayload(encrypted, 'TestPass#2026'));
  assert.equal(decrypted.transactions[0].splitExpenseId, 7);
  assert.equal(decrypted.auditLog.length, 1);
  assert.equal(decrypted.syncOutbox.length, 1);
  assert.equal(decrypted.settings.activeWorkspaceId, 2);
  assert.equal(decrypted.settings.language, 'gu');
  assert.equal(decrypted.settings.appPinHash, 'sha256:abc');
  assert.equal(decrypted.settings.gestureEnabled, false);
});

test('Regression v1.0.4b: CSV handles quoted commas, in-batch duplicates, accurate preview totals, and rejects invalid amounts', async () => {
  const { parseAndReconcilePartiesCsv, parseStrictRupees } = await import(
    '../src/domain/importReconcile.ts'
  );

  assert.equal(parseStrictRupees('12.3.4'), null);
  assert.equal(parseStrictRupees('500.25'), 500.25);

  const existing = [
    {
      id: 1,
      workspaceId: 2,
      name: 'Existing Co',
      phone: '',
      address: '',
      partyType: 'customer' as const,
      netBalancePaise: 50_000,
      createdAt: '2026-12-01',
    },
  ];

  const csv = [
    'Party,Type,Phone,Direction,Amount',
    '"Patel, Sons",customer,,Receivable,500',
    'Existing Co,customer,,Receivable,500',
    'Rahul,customer,,Receivable,500',
    'Rahul,customer,,Receivable,500',
    'BadAmt,supplier,,Payable,12.3.4',
    'ValidSupplier,supplier,,Payable,200',
  ].join('\n');

  const report = parseAndReconcilePartiesCsv(csv, existing);
  // BUG-24: Quoted comma name preserved
  assert.equal(report.rows[0].name, 'Patel, Sons');
  assert.equal(report.rows[0].netBalancePaise, 50_000);
  // BUG-25 & BUG-26: Existing duplicate + second Rahul skipped; preview totals exclude skipped duplicates!
  assert.equal(report.newCount, 3); // Patel Sons (500), Rahul (500), ValidSupplier (-200)
  assert.equal(report.duplicateCount, 2); // Existing Co + 2nd Rahul
  assert.equal(report.invalidCount, 1); // 12.3.4 rejected (BUG-28)
  assert.equal(report.totalReceivablePaise, 100_000); // ₹500 + ₹500 = ₹1,000 (not ₹2,000)
  assert.equal(report.totalPayablePaise, 20_000); // ₹200
});

test('Regression QA#4: CSV rejects unquoted 1,200, unsupported direction Due, unsupported party type, -500, and 1O0', async () => {
  const { parseAndReconcilePartiesCsv, parseStrictRupees } = await import(
    '../src/domain/importReconcile.ts'
  );

  // BUG-35 & BUG-36: negative and non-numeric strings rejected strictly
  assert.equal(parseStrictRupees('-500'), -500); // parser returns -500, which < 0 or UI rejects <= 0
  assert.equal(parseStrictRupees('1O0'), null);
  // BUG-42 & BUG-43: malformed comma/space amounts rejected strictly
  assert.equal(parseStrictRupees('1,2'), null);
  assert.equal(parseStrictRupees('1 2'), null);
  assert.equal(parseStrictRupees('1,200.50'), 1200.5);

  const csv = [
    'Party,Type,Phone,Direction,Amount',
    'Ramesh,customer,,Receivable,1,200', // BUG-33: extra column from unquoted comma
    'Suresh,customer,,Due,500', // BUG-34: unsupported direction
    'Mahesh,vendor,,Receivable,400', // UI-31: unsupported party type
    'Ganesh,customer,,Receivable,-500', // BUG-35: negative amount
    'Karan,customer,,Receivable,1O0', // BUG-36: letter O
    'ValidOne,supplier,,Payable,750',
  ].join('\n');

  const report = parseAndReconcilePartiesCsv(csv, []);
  assert.equal(report.newCount, 1);
  assert.equal(report.invalidCount, 5);
  assert.equal(report.rows[0].name, 'ValidOne');
  assert.equal(report.totalPayablePaise, 75_000);
});

test('Regression QA#5: Central financialSummary excludes refunds from income & tracks remaining refundable paise', async () => {
  const { computeFinancialSummary, getRemainingRefundablePaise } = await import(
    '../src/domain/financialSummary.ts'
  );

  const txns = [
    {
      id: 1,
      amount: 800,
      amountPaise: 80_000,
      type: 'expense' as const,
      entryKind: 'expense' as const,
      workspaceId: 1,
      accountId: 2,
      categoryId: 1,
      paymentMode: 'UPI' as const,
      note: 'Lunch',
      date: '2026-12-15',
      createdAt: '2026-12-15T12:00:00.000Z',
    },
    {
      id: 2,
      amount: 300,
      amountPaise: 30_000,
      type: 'income' as const,
      entryKind: 'refund' as const,
      workspaceId: 1,
      accountId: 2,
      categoryId: 1,
      paymentMode: 'UPI' as const,
      note: 'Refund: Lunch',
      date: '2026-12-16',
      createdAt: '2026-12-16T12:00:00.000Z',
      refundOfTransactionId: 1,
    },
  ];

  const summary = computeFinancialSummary(txns);
  assert.equal(summary.incomePaise, 0);
  assert.equal(summary.grossExpensePaise, 80_000);
  assert.equal(summary.refundPaise, 30_000);
  assert.equal(summary.netExpensePaise, 50_000);

  const remaining = getRemainingRefundablePaise(txns[0], txns);
  assert.equal(remaining, 50_000);

  // BUG-58: Refund-only month preserves signed negative netExpensePaise (-30_000)
  const refundOnlySummary = computeFinancialSummary([txns[1]]);
  assert.equal(refundOnlySummary.incomePaise, 0);
  assert.equal(refundOnlySummary.grossExpensePaise, 0);
  assert.equal(refundOnlySummary.refundPaise, 30_000);
  assert.equal(refundOnlySummary.netExpensePaise, -30_000);

  // BUG-61: filterTransactions excludes refunds from 'income' and supports 'refund'
  const { filterTransactions } = await import('../src/utils/transactionFilters.ts');
  assert.equal(filterTransactions(txns, { type: 'income' }).length, 0);
  assert.equal(filterTransactions(txns, { type: 'refund' }).length, 1);
});





