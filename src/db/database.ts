import * as SQLite from 'expo-sqlite';
import {
  Account,
  AppSettings,
  AuditLogEntry,
  BusinessEntryDirection,
  BusinessParty,
  BusinessPartyEntry,
  BusinessPartyType,
  BusinessStaffMember,
  Category,
  DailyClosing,
  EntryType,
  GestureType,
  InvestmentDisposal,
  InvestmentLot,
  InvestmentMandate,
  KhataDirection,
  KhataEntry,
  KhataPerson,
  PaymentMode,
  PendingTransaction,
  RecurringBill,
  SavingsGoal,
  SplitExpense,
  SplitGroup,
  Transaction,
  Workspace,
} from '../types';
import { fromPaise, parseStrictRupeesToPaise, parseStrictUnits, toPaise } from '../domain/money';
import { buildJournalPostings, EntryKind } from '../domain/accounting';
import { PaymentDirection, validateClassification } from '../domain/classification';
import { calculateLotDisposal } from '../domain/investments';
import { validateBackupSnapshot } from '../domain/backupValidator';
import { BudgetTemplateId, clampPaydayDay, SalaryPlanConfig, validateSalaryPercentages } from '../domain/salaryPlan';
import { calculateSplitBreakdown, SplitMethod } from '../domain/splitting';
import { ParsedPartyImportRow } from '../domain/importReconcile';
import { StaffRole } from '../domain/staffRoles';

let dbInstance: SQLite.SQLiteDatabase | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    dbInstance = await SQLite.openDatabaseAsync('tacker_offline.db');
    await dbInstance.execAsync('PRAGMA foreign_keys = ON;');
  }
  return dbInstance;
}

const DEFAULT_CATEGORIES: Array<{
  name: string;
  emoji: string;
  color: string;
  monthlyBudget: number;
}> = [
  { name: 'Food', emoji: '🍔', color: '#F97316', monthlyBudget: 9000 },
  { name: 'Transport', emoji: '🚕', color: '#0EA5E9', monthlyBudget: 5000 },
  { name: 'Shopping', emoji: '🛍️', color: '#F43F5E', monthlyBudget: 6000 },
  { name: 'Bills', emoji: '⚡', color: '#F59E0B', monthlyBudget: 4000 },
  { name: 'Health', emoji: '💊', color: '#10B981', monthlyBudget: 3000 },
  { name: 'Groceries', emoji: '🛒', color: '#14B8A6', monthlyBudget: 4500 },
  { name: 'Entertainment', emoji: '🎬', color: '#3B82F6', monthlyBudget: 2500 },
  { name: 'Travel', emoji: '✈️', color: '#06B6D4', monthlyBudget: 5000 },
  { name: 'Education', emoji: '📚', color: '#D97706', monthlyBudget: 3000 },
  { name: 'Subscriptions', emoji: '📱', color: '#EC4899', monthlyBudget: 1500 },
];

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function initDatabase(): Promise<void> {
  const db = await getDb();

  await db.execAsync(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      emoji TEXT NOT NULL,
      color TEXT NOT NULL,
      monthly_budget INTEGER NOT NULL DEFAULT 2000,
      is_custom INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount REAL NOT NULL,
      type TEXT NOT NULL,
      category_id INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      theme_mode TEXT NOT NULL DEFAULT 'light',
      user_name TEXT NOT NULL DEFAULT '',
      monthly_budget INTEGER NOT NULL DEFAULT 0,
      currency TEXT NOT NULL DEFAULT '₹',
      gesture_enabled INTEGER NOT NULL DEFAULT 0,
      gesture_type TEXT NOT NULL DEFAULT 'overlay',
      profile_done INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS merchant_rules (
      merchant_key TEXT PRIMARY KEY,
      category_id INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS pending_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      amount REAL NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      note TEXT NOT NULL DEFAULT '',
      merchant_hint TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      applied_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS workspaces (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('personal', 'business')),
      currency TEXT NOT NULL DEFAULT '₹',
      is_default INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      kind TEXT NOT NULL CHECK(kind IN ('cash', 'bank', 'savings', 'current', 'credit_card', 'wallet')),
      masked_id TEXT NOT NULL DEFAULT '',
      opening_balance_paise INTEGER NOT NULL DEFAULT 0,
      current_balance_paise INTEGER NOT NULL DEFAULT 0,
      color TEXT NOT NULL DEFAULT '#5C3A21',
      is_archived INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS ledger_entries (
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
    CREATE TABLE IF NOT EXISTS ledger_postings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_id INTEGER NOT NULL,
      account_id INTEGER,
      ledger_bucket TEXT NOT NULL,
      delta_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS salary_plans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL UNIQUE,
      take_home_paise INTEGER NOT NULL DEFAULT 0,
      payday_day INTEGER NOT NULL DEFAULT 1,
      template_id TEXT NOT NULL DEFAULT '50_30_20',
      needs_pct INTEGER NOT NULL DEFAULT 50,
      wants_pct INTEGER NOT NULL DEFAULT 30,
      savings_pct INTEGER NOT NULL DEFAULT 20,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS savings_goals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_paise INTEGER NOT NULL,
      current_paise INTEGER NOT NULL DEFAULT 0,
      target_date TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS recurring_bills (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      amount_paise INTEGER NOT NULL,
      due_day INTEGER NOT NULL DEFAULT 1,
      paid_cycle_key TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS khata_people (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      net_balance_paise INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS khata_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      person_id INTEGER NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('you_gave', 'you_received', 'you_borrowed', 'you_repaid')),
      amount_paise INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sync_outbox (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      operation_id TEXT UNIQUE NOT NULL,
      entity_type TEXT NOT NULL,
      payload_json TEXT NOT NULL DEFAULT '{}',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'synced', 'failed')),
      retry_count INTEGER NOT NULL DEFAULT 0,
      last_error TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS friend_connections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      friend_code TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'accepted', 'rejected', 'blocked', 'revoked')),
      remote_user_id TEXT NOT NULL DEFAULT '',
      invite_token TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS split_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      group_type TEXT NOT NULL DEFAULT 'friends',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS split_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      group_id INTEGER,
      title TEXT NOT NULL,
      total_paise INTEGER NOT NULL,
      your_share_paise INTEGER NOT NULL,
      method TEXT NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'UPI',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS business_parties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      address TEXT NOT NULL DEFAULT '',
      party_type TEXT NOT NULL DEFAULT 'customer' CHECK(party_type IN ('customer', 'supplier', 'both')),
      net_balance_paise INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS business_party_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      party_id INTEGER NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('give_credit', 'receive_payment', 'supplier_purchase', 'pay_supplier')),
      amount_paise INTEGER NOT NULL,
      payment_mode TEXT NOT NULL DEFAULT 'Cash',
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS daily_closings (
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
    CREATE TABLE IF NOT EXISTS business_staff (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      role TEXT NOT NULL CHECK(role IN ('owner', 'manager', 'employee', 'accountant', 'customer')),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_txn_date ON transactions(date);
    CREATE INDEX IF NOT EXISTS idx_ledger_txn ON ledger_entries(transaction_id);
    CREATE INDEX IF NOT EXISTS idx_postings_entry ON ledger_postings(entry_id);
    CREATE INDEX IF NOT EXISTS idx_postings_account ON ledger_postings(account_id);
    CREATE TABLE IF NOT EXISTS investment_mandates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      broker TEXT NOT NULL DEFAULT 'Groww',
      account_id INTEGER,
      blocked_paise INTEGER NOT NULL,
      allotted_paise INTEGER NOT NULL DEFAULT 0,
      units_allotted INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'blocked' CHECK(status IN ('blocked', 'allotted', 'released')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_lots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      broker TEXT NOT NULL DEFAULT 'Groww',
      origin TEXT NOT NULL DEFAULT 'market' CHECK(origin IN ('ipo', 'market')),
      total_units INTEGER NOT NULL,
      remaining_units INTEGER NOT NULL,
      total_cost_paise INTEGER NOT NULL,
      remaining_cost_paise INTEGER NOT NULL,
      fees_paise INTEGER NOT NULL DEFAULT 0,
      trade_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS investment_disposals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      lot_id INTEGER NOT NULL,
      symbol TEXT NOT NULL,
      units_sold INTEGER NOT NULL,
      gross_proceeds_paise INTEGER NOT NULL,
      sell_fees_paise INTEGER NOT NULL DEFAULT 0,
      net_proceeds_paise INTEGER NOT NULL,
      cost_released_paise INTEGER NOT NULL,
      realised_gain_paise INTEGER NOT NULL,
      trade_date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS broker_cash_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      broker TEXT NOT NULL DEFAULT 'Groww',
      direction TEXT NOT NULL CHECK(direction IN ('deposit', 'withdraw', 'sale_credit', 'buy_debit')),
      amount_paise INTEGER NOT NULL,
      account_id INTEGER,
      note TEXT NOT NULL DEFAULT '',
      date TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS repayment_allocations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      repayment_id INTEGER NOT NULL,
      split_expense_id INTEGER,
      khata_entry_id INTEGER,
      person_id INTEGER NOT NULL,
      allocated_amount_paise INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS confirmed_payment_identities (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL,
      account_id INTEGER NOT NULL,
      reference_id TEXT NOT NULL,
      direction TEXT NOT NULL CHECK(direction IN ('credit', 'debit')),
      payment_network TEXT NOT NULL DEFAULT 'UPI',
      created_at TEXT NOT NULL,
      UNIQUE(workspace_id, account_id, reference_id, direction)
    );
    CREATE TABLE IF NOT EXISTS local_chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      workspace_id INTEGER NOT NULL DEFAULT 1,
      channel_type TEXT NOT NULL,
      channel_id INTEGER NOT NULL,
      sender_name TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  try {
    await db.execAsync("ALTER TABLE accounts ADD COLUMN balance_source TEXT NOT NULL DEFAULT 'estimated';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE accounts ADD COLUMN balance_updated_at TEXT NOT NULL DEFAULT '';");
  } catch {}

  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN user_phone TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN phone_verified INTEGER NOT NULL DEFAULT 0;');
  } catch {}

  try {
    await db.execAsync('ALTER TABLE repayment_allocations ADD COLUMN khata_entry_id INTEGER;');
  } catch {}

  try {
    await db.execAsync('ALTER TABLE pending_transactions ADD COLUMN amount_paise INTEGER;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE pending_transactions ADD COLUMN direction TEXT NOT NULL DEFAULT 'unknown';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE pending_transactions ADD COLUMN account_id INTEGER;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE pending_transactions ADD COLUMN reference_id TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE pending_transactions ADD COLUMN source TEXT NOT NULL DEFAULT 'manual';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE pending_transactions ADD COLUMN status TEXT NOT NULL DEFAULT 'pending';");
  } catch {}

  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN gesture_enabled INTEGER NOT NULL DEFAULT 0;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN gesture_type TEXT NOT NULL DEFAULT 'overlay';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN profile_done INTEGER NOT NULL DEFAULT 0;');
  } catch {}
  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN active_workspace_id INTEGER NOT NULL DEFAULT 1;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN workspace_mode TEXT NOT NULL DEFAULT 'personal';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN language TEXT NOT NULL DEFAULT 'en';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN refund_of_transaction_id INTEGER;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN app_pin_hash TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN last_backup_at TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN amount_paise INTEGER;');
  } catch {}
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN workspace_id INTEGER NOT NULL DEFAULT 1;');
  } catch {}
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN account_id INTEGER;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE transactions ADD COLUMN entry_kind TEXT NOT NULL DEFAULT 'expense';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE transactions ADD COLUMN split_expense_id INTEGER;');
  } catch {}
  try {
    await db.execAsync('ALTER TABLE khata_entries ADD COLUMN split_expense_id INTEGER;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE khata_people ADD COLUMN handle TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE khata_people ADD COLUMN public_code TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE khata_people ADD COLUMN is_guest INTEGER NOT NULL DEFAULT 1;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN user_handle TEXT NOT NULL DEFAULT '';");
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN public_code TEXT NOT NULL DEFAULT '';");
  } catch {}

  const existingSettings = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM settings WHERE id = 1'
  );
  if (!existingSettings) {
    await db.runAsync(
      'INSERT INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type) VALUES (1, ?, ?, ?, ?, 0, ?)',
      ['light', '', 0, '₹', 'shake']
    );
  }

  const catCount = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) as cnt FROM categories'
  );
  if (!catCount || catCount.cnt === 0) {
    for (const c of DEFAULT_CATEGORIES) {
      await db.runAsync(
        'INSERT INTO categories (name, emoji, color, monthly_budget, is_custom) VALUES (?, ?, ?, ?, 0)',
        [c.name, c.emoji, c.color, c.monthlyBudget]
      );
    }
  }

  await migrateToV2(db);
  await cleanupLegacyBankUpiAccounts(db);
}

async function cleanupLegacyBankUpiAccounts(db: SQLite.SQLiteDatabase): Promise<void> {
  const legacyRows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    opening_balance_paise: number;
  }>(
    "SELECT id, workspace_id, opening_balance_paise FROM accounts WHERE LOWER(TRIM(name)) = 'bank / upi'"
  );
  if (legacyRows.length === 0) return;

  let changed = false;
  await db.withTransactionAsync(async () => {
    for (const legacy of legacyRows) {
      const realBank = await db.getFirstAsync<{ id: number; opening_balance_paise: number }>(
        "SELECT id, opening_balance_paise FROM accounts WHERE workspace_id = ? AND is_archived = 0 AND kind IN ('bank', 'savings', 'current') AND LOWER(TRIM(name)) != 'bank / upi' ORDER BY id ASC LIMIT 1",
        [legacy.workspace_id]
      );
      if (realBank) {
        await db.runAsync('UPDATE transactions SET account_id = ? WHERE account_id = ?', [
          realBank.id,
          legacy.id,
        ]);
        await db.runAsync('UPDATE pending_transactions SET account_id = ? WHERE account_id = ?', [
          realBank.id,
          legacy.id,
        ]);
        await db.runAsync('UPDATE ledger_postings SET account_id = ? WHERE account_id = ?', [
          realBank.id,
          legacy.id,
        ]);
        await db.runAsync(
          'UPDATE OR IGNORE confirmed_payment_identities SET account_id = ? WHERE account_id = ?',
          [realBank.id, legacy.id]
        );
        await db.runAsync('DELETE FROM confirmed_payment_identities WHERE account_id = ?', [
          legacy.id,
        ]);
        await db.runAsync('UPDATE investment_mandates SET account_id = ? WHERE account_id = ?', [
          realBank.id,
          legacy.id,
        ]);
        await db.runAsync('UPDATE broker_cash_events SET account_id = ? WHERE account_id = ?', [
          realBank.id,
          legacy.id,
        ]);
        if (legacy.opening_balance_paise !== 0) {
          await db.runAsync(
            'UPDATE accounts SET opening_balance_paise = opening_balance_paise + ? WHERE id = ?',
            [legacy.opening_balance_paise, realBank.id]
          );
        }
        await db.runAsync('DELETE FROM accounts WHERE id = ?', [legacy.id]);
        changed = true;
      } else {
        const txnCount = await db.getFirstAsync<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM transactions WHERE account_id = ?',
          [legacy.id]
        );
        const postCount = await db.getFirstAsync<{ cnt: number }>(
          'SELECT COUNT(*) as cnt FROM ledger_postings WHERE account_id = ?',
          [legacy.id]
        );
        if ((txnCount?.cnt ?? 0) === 0 && (postCount?.cnt ?? 0) === 0 && legacy.opening_balance_paise === 0) {
          await db.runAsync('DELETE FROM accounts WHERE id = ?', [legacy.id]);
          changed = true;
        }
      }
    }
    if (changed) {
      await recalculateAllAccountBalances(db);
    }
  });
}

async function ensureDefaultWorkspaceAndAccounts(db: SQLite.SQLiteDatabase): Promise<{
  workspaceId: number;
  cashAccountId: number;
  bankAccountId: number;
}> {
  const now = new Date().toISOString();
  let ws = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM workspaces WHERE type = 'personal' ORDER BY id ASC LIMIT 1"
  );
  if (!ws) {
    const res = await db.runAsync(
      "INSERT INTO workspaces (name, type, currency, is_default, created_at) VALUES ('Personal', 'personal', '₹', 1, ?)",
      [now]
    );
    ws = { id: res.lastInsertRowId };
  }

  let cash = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM accounts WHERE workspace_id = ? AND kind = 'cash' ORDER BY id ASC LIMIT 1",
    [ws.id]
  );
  if (!cash) {
    const res = await db.runAsync(
      "INSERT INTO accounts (workspace_id, name, kind, opening_balance_paise, current_balance_paise, color, created_at) VALUES (?, 'Cash', 'cash', 0, 0, '#059669', ?)",
      [ws.id, now]
    );
    cash = { id: res.lastInsertRowId };
  }

  const bank = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM accounts WHERE workspace_id = ? AND is_archived = 0 AND kind IN ('bank', 'savings', 'current') AND LOWER(TRIM(name)) != 'bank / upi' ORDER BY id ASC LIMIT 1",
    [ws.id]
  );

  return { workspaceId: ws.id, cashAccountId: cash.id, bankAccountId: bank?.id ?? cash.id };
}

async function ensureWorkspaceDefaultAccounts(
  db: SQLite.SQLiteDatabase,
  workspaceId: number
): Promise<{ cashAccountId: number; bankAccountId: number }> {
  const now = new Date().toISOString();
  let cash = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM accounts WHERE workspace_id = ? AND kind = 'cash' AND is_archived = 0 ORDER BY id ASC LIMIT 1",
    [workspaceId]
  );
  if (!cash) {
    const res = await db.runAsync(
      "INSERT INTO accounts (workspace_id, name, kind, opening_balance_paise, current_balance_paise, color, created_at) VALUES (?, 'Cash', 'cash', 0, 0, '#059669', ?)",
      [workspaceId, now]
    );
    cash = { id: res.lastInsertRowId };
  }

  const bank = await db.getFirstAsync<{ id: number }>(
    "SELECT id FROM accounts WHERE workspace_id = ? AND kind IN ('bank', 'savings', 'current') AND is_archived = 0 AND LOWER(TRIM(name)) != 'bank / upi' ORDER BY id ASC LIMIT 1",
    [workspaceId]
  );
  return { cashAccountId: cash.id, bankAccountId: bank?.id ?? cash.id };
}

async function resolveDefaultAccountId(
  db: SQLite.SQLiteDatabase,
  workspaceId: number,
  paymentMode: PaymentMode,
  explicitAccountId?: number | null
): Promise<number> {
  if (typeof explicitAccountId === 'number') {
    const owned = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
      [explicitAccountId, workspaceId]
    );
    if (!owned) {
      throw new Error('Selected account does not exist in this workspace.');
    }
    return owned.id;
  }
  if (paymentMode === 'Card') {
    const cardAcc = await db.getFirstAsync<{ id: number }>(
      "SELECT id FROM accounts WHERE workspace_id = ? AND kind = 'credit_card' AND is_archived = 0 ORDER BY id ASC LIMIT 1",
      [workspaceId]
    );
    if (cardAcc) return cardAcc.id;
  }
  const defaults = await ensureWorkspaceDefaultAccounts(db, workspaceId);
  return paymentMode === 'Cash' ? defaults.cashAccountId : defaults.bankAccountId;
}

async function recalculateAllAccountBalances(db: SQLite.SQLiteDatabase): Promise<void> {
  const accounts = await db.getAllAsync<{ id: number; opening_balance_paise: number }>(
    'SELECT id, opening_balance_paise FROM accounts'
  );
  for (const acc of accounts) {
    const sumRow = await db.getFirstAsync<{ total: number | null }>(
      "SELECT COALESCE(SUM(delta_paise), 0) as total FROM ledger_postings WHERE account_id = ? AND ledger_bucket = 'asset'",
      [acc.id]
    );
    const bal = acc.opening_balance_paise + (sumRow?.total ?? 0);
    await db.runAsync('UPDATE accounts SET current_balance_paise = ? WHERE id = ?', [bal, acc.id]);
  }
}

async function writeBalancedJournalForTxn(
  db: SQLite.SQLiteDatabase,
  params: {
    workspaceId: number;
    transactionId: number | null;
    kind: EntryKind;
    amountPaise: number;
    accountId: number;
    toAccountId?: number | null;
    note: string;
    date: string;
    createdAt: string;
    idempotencyKey?: string;
  }
): Promise<void> {
  if (params.amountPaise <= 0) return;
  const postings = buildJournalPostings({
    kind: params.kind,
    amountPaise: params.amountPaise,
    accountId: params.accountId,
    toAccountId: params.toAccountId,
  });

  if (params.idempotencyKey) {
    const existing = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM ledger_entries WHERE idempotency_key = ?',
      [params.idempotencyKey]
    );
    if (existing) return;
  }

  const entryRes = await db.runAsync(
    'INSERT INTO ledger_entries (workspace_id, idempotency_key, entry_kind, total_paise, transaction_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      params.workspaceId,
      params.idempotencyKey ?? null,
      params.kind,
      params.amountPaise,
      params.transactionId,
      params.note,
      params.date,
      params.createdAt,
    ]
  );
  const entryId = entryRes.lastInsertRowId;

  for (const line of postings) {
    await db.runAsync(
      'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
      [entryId, line.accountId, line.bucket, line.deltaPaise, params.createdAt]
    );
  }
}

async function migrateToV2(db: SQLite.SQLiteDatabase): Promise<void> {
  const existing = await db.getFirstAsync<{ version: number }>(
    'SELECT version FROM schema_migrations WHERE version = 2'
  );
  if (existing) return;

  await db.withTransactionAsync(async () => {
    const defaults = await ensureDefaultWorkspaceAndAccounts(db);
    const txns = await db.getAllAsync<{
      id: number;
      amount: number;
      type: EntryType;
      payment_mode: PaymentMode;
      note: string;
      date: string;
      created_at: string;
      amount_paise: number | null;
      account_id: number | null;
      entry_kind: string | null;
    }>('SELECT id, amount, type, payment_mode, note, date, created_at, amount_paise, account_id, entry_kind FROM transactions');

    for (const t of txns) {
      const paise = t.amount_paise ?? toPaise(t.amount);
      const accountId = t.account_id ?? (t.payment_mode === 'Cash' ? defaults.cashAccountId : defaults.bankAccountId);
      const kind: EntryKind = t.type === 'income' ? 'income' : 'expense';
      await db.runAsync(
        'UPDATE transactions SET amount_paise = ?, workspace_id = ?, account_id = ?, entry_kind = ? WHERE id = ?',
        [paise, defaults.workspaceId, accountId, kind, t.id]
      );
      await writeBalancedJournalForTxn(db, {
        workspaceId: defaults.workspaceId,
        transactionId: t.id,
        kind,
        amountPaise: paise,
        accountId,
        note: t.note || '',
        date: t.date,
        createdAt: t.created_at || new Date().toISOString(),
        idempotencyKey: `legacy-txn-${t.id}`,
      });
    }

    await recalculateAllAccountBalances(db);
    await db.runAsync(
      'INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (2, ?)',
      [new Date().toISOString()]
    );
  });

  // Migration v3: Upgrade existing repayment_allocations where split_expense_id was NOT NULL
  const allocCols = await db.getAllAsync<{ name: string; notnull: number }>(
    'PRAGMA table_info(repayment_allocations)'
  );
  const splitCol = allocCols.find((c) => c.name === 'split_expense_id');
  const hasKhataCol = allocCols.some((c) => c.name === 'khata_entry_id');
  if ((splitCol && splitCol.notnull === 1) || !hasKhataCol) {
    await db.withTransactionAsync(async () => {
      await db.execAsync(`
        CREATE TABLE repayment_allocations_v3 (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          workspace_id INTEGER NOT NULL,
          repayment_id INTEGER NOT NULL,
          split_expense_id INTEGER,
          khata_entry_id INTEGER,
          person_id INTEGER NOT NULL,
          allocated_amount_paise INTEGER NOT NULL,
          created_at TEXT NOT NULL
        );
      `);
      if (hasKhataCol) {
        await db.execAsync(`
          INSERT INTO repayment_allocations_v3 (id, workspace_id, repayment_id, split_expense_id, khata_entry_id, person_id, allocated_amount_paise, created_at)
          SELECT id, workspace_id, repayment_id, split_expense_id, khata_entry_id, person_id, allocated_amount_paise, created_at FROM repayment_allocations;
        `);
      } else {
        await db.execAsync(`
          INSERT INTO repayment_allocations_v3 (id, workspace_id, repayment_id, split_expense_id, khata_entry_id, person_id, allocated_amount_paise, created_at)
          SELECT id, workspace_id, repayment_id, split_expense_id, NULL, person_id, allocated_amount_paise, created_at FROM repayment_allocations;
        `);
      }
      await db.execAsync('DROP TABLE repayment_allocations;');
      await db.execAsync('ALTER TABLE repayment_allocations_v3 RENAME TO repayment_allocations;');
      await db.runAsync(
        'INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (3, ?)',
        [new Date().toISOString()]
      );
    });
  }
}

export async function getCategories(): Promise<Category[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    name: string;
    emoji: string;
    color: string;
    monthly_budget: number;
    is_custom: number;
  }>('SELECT * FROM categories ORDER BY id ASC');

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    emoji: r.emoji,
    color: r.color,
    monthlyBudget: r.monthly_budget,
    isCustom: r.is_custom === 1,
  }));
}

export async function addCategory(
  name: string,
  emoji: string,
  color: string,
  monthlyBudget: number
): Promise<Category> {
  const db = await getDb();
  const res = await db.runAsync(
    'INSERT INTO categories (name, emoji, color, monthly_budget, is_custom) VALUES (?, ?, ?, ?, 1)',
    [name.trim(), emoji, color, monthlyBudget]
  );
  return {
    id: res.lastInsertRowId,
    name: name.trim(),
    emoji,
    color,
    monthlyBudget,
    isCustom: true,
  };
}

export async function getTransactions(workspaceId?: number): Promise<Transaction[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    amount: number;
    amount_paise?: number | null;
    type: EntryType;
    entry_kind?: EntryKind | null;
    workspace_id?: number | null;
    account_id?: number | null;
    category_id: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
    split_expense_id?: number | null;
    refund_of_transaction_id?: number | null;
  }>(
    typeof workspaceId === 'number'
      ? 'SELECT * FROM transactions WHERE workspace_id = ? ORDER BY date DESC, id DESC'
      : 'SELECT * FROM transactions ORDER BY date DESC, id DESC',
    typeof workspaceId === 'number' ? [workspaceId] : []
  );

  return rows.map((r) => {
    const amountPaise = r.amount_paise ?? toPaise(r.amount);
    return {
      id: r.id,
      amount: fromPaise(amountPaise),
      amountPaise,
      type: r.type,
      entryKind: r.entry_kind ?? (r.type === 'income' ? 'income' : 'expense'),
      workspaceId: r.workspace_id ?? 1,
      accountId: r.account_id ?? null,
      categoryId: r.category_id,
      paymentMode: r.payment_mode,
      note: r.note,
      date: r.date,
      createdAt: r.created_at,
      splitExpenseId: r.split_expense_id ?? null,
      refundOfTransactionId: r.refund_of_transaction_id ?? null,
    };
  });
}

async function validateRefundTx(
  db: SQLite.SQLiteDatabase,
  params: {
    workspaceId: number;
    refundAmountPaise: number;
    refundOfTransactionId?: number | null;
    excludeRefundId?: number;
  }
): Promise<number> {
  if (!params.refundOfTransactionId || params.refundOfTransactionId <= 0) {
    throw new Error('Refund must link to an original purchase.');
  }
  const origTxn = await db.getFirstAsync<{
    id: number;
    amount_paise: number;
    type: EntryType;
    entry_kind: EntryKind | null;
  }>(
    'SELECT id, amount_paise, type, entry_kind FROM transactions WHERE id = ? AND workspace_id = ?',
    [params.refundOfTransactionId, params.workspaceId]
  );
  if (!origTxn || origTxn.type !== 'expense' || origTxn.entry_kind === 'refund') {
    throw new Error('Linked original purchase must be an expense in the selected workspace.');
  }
  const prevRow = params.excludeRefundId
    ? await db.getFirstAsync<{ total: number | null }>(
        "SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE refund_of_transaction_id = ? AND entry_kind = 'refund' AND id != ?",
        [origTxn.id, params.excludeRefundId]
      )
    : await db.getFirstAsync<{ total: number | null }>(
        "SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE refund_of_transaction_id = ? AND entry_kind = 'refund'",
        [origTxn.id]
      );
  const remainingPaise = Math.max(0, origTxn.amount_paise - (prevRow?.total ?? 0));
  if (params.refundAmountPaise > remainingPaise) {
    throw new Error(
      `Refund (${fromPaise(params.refundAmountPaise)}) exceeds remaining refundable amount (${fromPaise(remainingPaise)}).`
    );
  }
  return origTxn.id;
}

export async function addTransaction(input: {
  amount: number;
  type: EntryType;
  categoryId: number;
  paymentMode: PaymentMode;
  note: string;
  date?: string;
  createdAt?: string;
  accountId?: number | null;
  workspaceId?: number;
  entryKind?: EntryKind;
  refundOfTransactionId?: number | null;
}): Promise<void> {
  assertExactRupeesPrecision(input.amount, 'Transaction amount');
  if (input.amount <= 0) {
    throw new Error('Transaction amount must be greater than 0.');
  }
  const db = await getDb();
  const dateStr = input.date || formatDate(new Date());
  assertValidCalendarDate(dateStr);
  const createdAt = input.createdAt || new Date().toISOString();
  const amountPaise = toPaise(input.amount);
  const cleanAmount = fromPaise(amountPaise);
  const kind: EntryKind = input.entryKind ?? (input.type === 'income' ? 'income' : 'expense');

  await db.withTransactionAsync(async () => {
    const defaults = await ensureDefaultWorkspaceAndAccounts(db);
    const workspaceId = input.workspaceId ?? defaults.workspaceId;
    const accountId = await resolveDefaultAccountId(db, workspaceId, input.paymentMode, input.accountId);
    let refundOfId: number | null = null;
    if (kind === 'refund') {
      refundOfId = await validateRefundTx(db, {
        workspaceId,
        refundAmountPaise: amountPaise,
        refundOfTransactionId: input.refundOfTransactionId,
      });
    }

    const res = await db.runAsync(
      'INSERT INTO transactions (amount, amount_paise, type, entry_kind, workspace_id, account_id, category_id, payment_mode, note, date, created_at, refund_of_transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        cleanAmount,
        amountPaise,
        input.type,
        kind,
        workspaceId,
        accountId,
        input.categoryId,
        input.paymentMode,
        input.note.trim(),
        dateStr,
        createdAt,
        refundOfId,
      ]
    );
    const txnId = res.lastInsertRowId;

    await writeBalancedJournalForTxn(db, {
      workspaceId,
      transactionId: txnId,
      kind,
      amountPaise,
      accountId,
      note: input.note.trim(),
      date: dateStr,
      createdAt,
    });
    await recalculateAllAccountBalances(db);
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        workspaceId,
        'transaction',
        txnId,
        'created',
        JSON.stringify({ amountPaise, type: input.type, kind }),
        createdAt,
      ]
    );
  });
}

export async function updateTransaction(
  id: number,
  data: {
    amount: number;
    type: EntryType;
    entryKind?: EntryKind;
    categoryId: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
    note: string;
    date?: string;
  }
): Promise<void> {
  assertExactRupeesPrecision(data.amount, 'Transaction amount');
  if (data.amount <= 0) {
    throw new Error('Transaction amount must be greater than 0.');
  }
  const db = await getDb();
  const amountPaise = toPaise(data.amount);
  const cleanAmount = fromPaise(amountPaise);
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{
      workspace_id: number | null;
      account_id: number | null;
      amount_paise: number;
      type: EntryType;
      entry_kind: EntryKind | null;
      payment_mode: PaymentMode;
      split_expense_id: number | null;
      refund_of_transaction_id: number | null;
      date: string;
      created_at: string;
    }>(
      'SELECT workspace_id, account_id, amount_paise, type, entry_kind, payment_mode, split_expense_id, refund_of_transaction_id, date, created_at FROM transactions WHERE id = ?',
      [id]
    );
    if (!existing) return;

    if (existing.split_expense_id) {
      if (existing.amount_paise !== amountPaise) {
        throw new Error(
          'Split expenses cannot be resized in quick edit; delete and re-split in Khata to keep participant shares balanced.'
        );
      }
      if (data.type !== 'expense' || (data.entryKind && data.entryKind !== 'expense')) {
        throw new Error('Split expenses cannot be converted into income or another transaction type.');
      }
    }

    const kind: EntryKind =
      data.entryKind ??
      (existing.entry_kind === 'refund' && data.type === existing.type
        ? 'refund'
        : data.type === 'income'
        ? 'income'
        : 'expense');

    if (kind === 'refund') {
      await validateRefundTx(db, {
        workspaceId: existing.workspace_id ?? 1,
        refundAmountPaise: amountPaise,
        refundOfTransactionId: existing.refund_of_transaction_id,
        excludeRefundId: id,
      });
    }

    // BUG-55: Protect original purchase against incompatible edits when refunds are linked
    const linkedRefundRow = await db.getFirstAsync<{ total: number | null; cnt: number }>(
      "SELECT COALESCE(SUM(amount_paise), 0) as total, COUNT(*) as cnt FROM transactions WHERE refund_of_transaction_id = ? AND entry_kind = 'refund'",
      [id]
    );
    if ((linkedRefundRow?.cnt ?? 0) > 0) {
      if (kind !== 'expense') {
        throw new Error('Cannot convert an expense with linked refunds into income.');
      }
      const refundedTotal = linkedRefundRow?.total ?? 0;
      if (amountPaise < refundedTotal) {
        throw new Error(
          `Amount (${fromPaise(amountPaise)}) cannot be less than already refunded amount (${fromPaise(refundedTotal)}).`
        );
      }
    }

    // BUG-56: Enforce remaining refundable limit when editing a linked refund
    if (kind === 'refund' && existing.refund_of_transaction_id) {
      const origTxn = await db.getFirstAsync<{ amount_paise: number }>(
        'SELECT amount_paise FROM transactions WHERE id = ?',
        [existing.refund_of_transaction_id]
      );
      if (origTxn) {
        const otherRefundsRow = await db.getFirstAsync<{ total: number | null }>(
          "SELECT COALESCE(SUM(amount_paise), 0) as total FROM transactions WHERE refund_of_transaction_id = ? AND entry_kind = 'refund' AND id != ?",
          [existing.refund_of_transaction_id, id]
        );
        const maxEditable = Math.max(0, origTxn.amount_paise - (otherRefundsRow?.total ?? 0));
        if (amountPaise > maxEditable) {
          throw new Error('Refund exceeds the remaining refundable amount.');
        }
      }
    }

    const defaults = await ensureDefaultWorkspaceAndAccounts(db);
    const workspaceId = existing.workspace_id ?? defaults.workspaceId;
    const targetAccountHint =
      data.accountId !== undefined
        ? data.accountId
        : data.paymentMode !== existing.payment_mode
        ? undefined
        : existing.account_id;

    // BUG-57: Require a compatible account when switching payment mode (e.g. Card requires credit_card)
    if (data.paymentMode === 'Card' && (targetAccountHint === undefined || targetAccountHint === null)) {
      const cardAcc = await db.getFirstAsync<{ id: number }>(
        "SELECT id FROM accounts WHERE workspace_id = ? AND kind = 'credit_card' AND is_archived = 0 LIMIT 1",
        [workspaceId]
      );
      if (!cardAcc) {
        throw new Error('No credit card account exists in this workspace.');
      }
    }

    const accountId = await resolveDefaultAccountId(
      db,
      workspaceId,
      data.paymentMode,
      targetAccountHint
    );
    const chosenAcc = await db.getFirstAsync<{ kind: Account['kind'] }>(
      'SELECT kind FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
      [accountId, workspaceId]
    );
    if (
      !chosenAcc ||
      (data.paymentMode === 'Cash' && chosenAcc.kind !== 'cash') ||
      (data.paymentMode === 'Card' && chosenAcc.kind !== 'credit_card') ||
      (data.paymentMode === 'UPI' && chosenAcc.kind !== 'bank' && chosenAcc.kind !== 'wallet')
    ) {
      throw new Error(`Selected account is not compatible with ${data.paymentMode}.`);
    }

    const nextDate = data.date?.trim() || existing.date;
    assertValidCalendarDate(nextDate);

    await db.runAsync(
      'UPDATE transactions SET amount = ?, amount_paise = ?, type = ?, entry_kind = ?, account_id = ?, category_id = ?, payment_mode = ?, note = ?, date = ? WHERE id = ?',
      [
        cleanAmount,
        amountPaise,
        data.type,
        kind,
        accountId,
        data.categoryId,
        data.paymentMode,
        data.note.trim(),
        nextDate,
        id,
      ]
    );

    await db.runAsync(
      'DELETE FROM ledger_postings WHERE entry_id IN (SELECT id FROM ledger_entries WHERE transaction_id = ?)',
      [id]
    );
    await db.runAsync('DELETE FROM ledger_entries WHERE transaction_id = ?', [id]);

    await writeBalancedJournalForTxn(db, {
      workspaceId,
      transactionId: id,
      kind,
      amountPaise,
      accountId,
      note: data.note.trim(),
      date: nextDate,
      createdAt: existing.created_at || now,
    });
    if (existing.split_expense_id) {
      await db.runAsync('UPDATE split_expenses SET payment_mode = ? WHERE id = ?', [
        data.paymentMode,
        existing.split_expense_id,
      ]);
      await db.runAsync('UPDATE khata_entries SET payment_mode = ? WHERE split_expense_id = ?', [
        data.paymentMode,
        existing.split_expense_id,
      ]);
      await db.runAsync(
        'UPDATE ledger_postings SET account_id = ? WHERE account_id IS NOT NULL AND entry_id IN (SELECT id FROM ledger_entries WHERE transaction_id = ?)',
        [accountId, -existing.split_expense_id]
      );
    }
    await recalculateAllAccountBalances(db);
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        workspaceId,
        'transaction',
        id,
        'updated',
        JSON.stringify({
          amountPaise,
          kind,
          accountId,
          splitExpenseId: existing.split_expense_id ?? null,
        }),
        now,
      ]
    );
  });
}

export async function updateTransactionRemark(
  id: number,
  note: string,
  categoryId?: number
): Promise<void> {
  const db = await getDb();
  if (typeof categoryId === 'number') {
    await db.runAsync('UPDATE transactions SET note = ?, category_id = ? WHERE id = ?', [
      note.trim(),
      categoryId,
      id,
    ]);
  } else {
    await db.runAsync('UPDATE transactions SET note = ? WHERE id = ?', [
      note.trim(),
      id,
    ]);
  }
}

export async function deleteTransaction(id: number): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{
      workspace_id: number | null;
      split_expense_id: number | null;
    }>('SELECT workspace_id, split_expense_id FROM transactions WHERE id = ?', [id]);

    const existingLinkedRefunds = await db.getFirstAsync<{ cnt: number }>(
      "SELECT COUNT(*) as cnt FROM transactions WHERE refund_of_transaction_id = ? AND entry_kind = 'refund'",
      [id]
    );
    if ((existingLinkedRefunds?.cnt ?? 0) > 0) {
      throw new Error('Cannot delete a purchase that has linked refunds. Delete or unlink the refunds first.');
    }

    if (existing?.split_expense_id) {
      const splitId = existing.split_expense_id;
      const allocRow = await db.getFirstAsync<{ total: number | null }>(
        'SELECT COALESCE(SUM(allocated_amount_paise), 0) as total FROM repayment_allocations WHERE split_expense_id = ?',
        [splitId]
      );
      if ((allocRow?.total ?? 0) > 0) {
        throw new Error(
          'Cannot delete a partially repaid split expense. Reconcile or reverse repayments first.'
        );
      }
      const linkedKhata = await db.getAllAsync<{
        id: number;
        person_id: number;
        amount_paise: number;
        created_at: string;
      }>('SELECT id, person_id, amount_paise, created_at FROM khata_entries WHERE split_expense_id = ?', [
        splitId,
      ]);
      for (const k of linkedKhata) {
        const person = await db.getFirstAsync<{ net_balance_paise: number }>(
          'SELECT net_balance_paise FROM khata_people WHERE id = ?',
          [k.person_id]
        );
        const currentNet = person?.net_balance_paise ?? 0;
        const alreadyRepaidPaise = Math.max(0, k.amount_paise - currentNet);
        if (alreadyRepaidPaise > 0) {
          throw new Error(
            'Cannot delete a partially repaid split expense. Reconcile or reverse repayments first.'
          );
        }
      }
      for (const k of linkedKhata) {
        await db.runAsync(
          'UPDATE khata_people SET net_balance_paise = net_balance_paise - ? WHERE id = ?',
          [k.amount_paise, k.person_id]
        );
      }
      await db.runAsync('DELETE FROM khata_entries WHERE split_expense_id = ?', [splitId]);
      await db.runAsync(
        'DELETE FROM ledger_postings WHERE entry_id IN (SELECT id FROM ledger_entries WHERE transaction_id = ?)',
        [-splitId]
      );
      await db.runAsync('DELETE FROM ledger_entries WHERE transaction_id = ?', [-splitId]);
      await db.runAsync('DELETE FROM split_expenses WHERE id = ?', [splitId]);
      const pendingSyncRows = await db.getAllAsync<{ id: number; payload_json: string }>(
        "SELECT id, payload_json FROM sync_outbox WHERE entity_type = 'split_expense' AND status IN ('pending', 'failed')"
      );
      for (const row of pendingSyncRows) {
        try {
          const parsed = JSON.parse(row.payload_json || '{}');
          if (parsed.splitId === splitId) {
            await db.runAsync('DELETE FROM sync_outbox WHERE id = ?', [row.id]);
          }
        } catch {
          // Ignore malformed payload
        }
      }
    }

    await db.runAsync(
      'UPDATE transactions SET refund_of_transaction_id = NULL WHERE refund_of_transaction_id = ?',
      [id]
    );
    await db.runAsync(
      'DELETE FROM ledger_postings WHERE entry_id IN (SELECT id FROM ledger_entries WHERE transaction_id = ?)',
      [id]
    );
    await db.runAsync('DELETE FROM ledger_entries WHERE transaction_id = ?', [id]);
    await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
    await recalculateAllAccountBalances(db);
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [existing?.workspace_id ?? 1, 'transaction', id, 'deleted', '{}', new Date().toISOString()]
    );
  });
}

export async function clearAllTransactions(workspaceId: number): Promise<void> {
  if (typeof workspaceId !== 'number' || !Number.isFinite(workspaceId)) {
    throw new Error('workspaceId is required for clearAllTransactions.');
  }
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    const splitRows = await db.getAllAsync<{ id: number }>(
      'SELECT id FROM split_expenses WHERE workspace_id = ?',
      [workspaceId]
    );
    const splitIds = splitRows.map((s) => s.id);
    if (splitIds.length > 0) {
      const pendingSyncRows = await db.getAllAsync<{ id: number; payload_json: string }>(
        "SELECT id, payload_json FROM sync_outbox WHERE entity_type = 'split_expense' AND status IN ('pending', 'failed')"
      );
      for (const row of pendingSyncRows) {
        try {
          const parsed = JSON.parse(row.payload_json || '{}');
          if (typeof parsed.splitId === 'number' && splitIds.includes(parsed.splitId)) {
            await db.runAsync('DELETE FROM sync_outbox WHERE id = ?', [row.id]);
          }
        } catch {
          // Ignore malformed payload
        }
      }
      await db.runAsync(
        'DELETE FROM repayment_allocations WHERE workspace_id = ?',
        [workspaceId]
      );
      await db.runAsync(
        'DELETE FROM khata_entries WHERE workspace_id = ?',
        [workspaceId]
      );
      await db.runAsync('DELETE FROM split_expenses WHERE workspace_id = ?', [workspaceId]);
      await db.runAsync(
        'UPDATE khata_people SET net_balance_paise = 0 WHERE workspace_id = ?',
        [workspaceId]
      );
    }

    await db.runAsync(
      "DELETE FROM ledger_postings WHERE entry_id IN (SELECT id FROM ledger_entries WHERE workspace_id = ? AND (transaction_id IS NOT NULL OR entry_kind = 'self_transfer'))",
      [workspaceId]
    );
    await db.runAsync(
      "DELETE FROM ledger_entries WHERE workspace_id = ? AND (transaction_id IS NOT NULL OR entry_kind = 'self_transfer')",
      [workspaceId]
    );
    await db.runAsync('DELETE FROM transactions WHERE workspace_id = ?', [workspaceId]);
    await recalculateAllAccountBalances(db);
  });
}

export async function getLocalChatMessages(
  channelType: 'khata' | 'split_group',
  channelId: number,
  limit = 60
): Promise<
  Array<{
    id: number;
    workspaceId: number;
    channelType: 'khata' | 'split_group';
    channelId: number;
    senderName: string;
    message: string;
    createdAt: string;
  }>
> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    channel_type: 'khata' | 'split_group';
    channel_id: number;
    sender_name: string;
    message: string;
    created_at: string;
  }>(
    `SELECT id, workspace_id, channel_type, channel_id, sender_name, message, created_at
     FROM local_chat_messages
     WHERE channel_type = ? AND channel_id = ?
     ORDER BY id DESC
     LIMIT ?`,
    [channelType, channelId, limit]
  );
  return rows.reverse().map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    channelType: r.channel_type,
    channelId: r.channel_id,
    senderName: r.sender_name,
    message: r.message,
    createdAt: r.created_at,
  }));
}

export async function addLocalChatMessage(input: {
  workspaceId: number;
  channelType: 'khata' | 'split_group';
  channelId: number;
  senderName: string;
  message: string;
}): Promise<void> {
  const clean = input.message.trim();
  if (!clean) return;
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO local_chat_messages (workspace_id, channel_type, channel_id, sender_name, message, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [
      input.workspaceId,
      input.channelType,
      input.channelId,
      input.senderName.trim() || 'You',
      clean,
      new Date().toISOString(),
    ]
  );
}

export async function getSettings(): Promise<AppSettings> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    theme_mode: 'light' | 'dark';
    user_name: string;
    monthly_budget: number;
    currency: string;
    gesture_enabled?: number;
    gesture_type?: GestureType;
    profile_done?: number;
    active_workspace_id?: number;
    workspace_mode?: 'personal' | 'business' | 'both';
    language?: 'en' | 'gu' | 'hi';
    app_pin_hash?: string;
    last_backup_at?: string;
    user_handle?: string;
    public_code?: string;
    user_phone?: string;
    phone_verified?: number;
  }>('SELECT * FROM settings WHERE id = 1');

  if (!row) {
    return {
      themeMode: 'light',
      userName: '',
      monthlyBudget: 0,
      currency: '₹',
      gestureEnabled: false,
      gestureType: 'shake',
      profileDone: false,
      activeWorkspaceId: 1,
      workspaceMode: 'personal',
      language: 'en',
      appPinHash: '',
      lastBackupAt: '',
      userHandle: '',
      publicCode: '',
      userPhone: '',
      phoneVerified: false,
    };
  }
  return {
    themeMode: row.theme_mode,
    userName: row.user_name,
    monthlyBudget: row.monthly_budget,
    currency: row.currency,
    gestureEnabled: row.gesture_enabled === 1,
    gestureType: row.gesture_type ?? 'shake',
    profileDone: row.profile_done === 1 || row.gesture_enabled === 1,
    activeWorkspaceId: row.active_workspace_id ?? 1,
    workspaceMode: row.workspace_mode ?? 'personal',
    language: row.language ?? 'en',
    appPinHash: row.app_pin_hash ?? '',
    lastBackupAt: row.last_backup_at ?? '',
    userHandle: row.user_handle ?? '',
    publicCode: row.public_code ?? '',
    userPhone: row.user_phone ?? '',
    phoneVerified: row.phone_verified === 1,
  };
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<void> {
  const db = await getDb();
  const current = await getSettings();
  const next = { ...current, ...partial };
  await db.runAsync(
    'INSERT OR REPLACE INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type, profile_done, active_workspace_id, workspace_mode, language, app_pin_hash, last_backup_at, user_handle, public_code, user_phone, phone_verified) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [
      next.themeMode,
      next.userName,
      next.monthlyBudget,
      next.currency,
      next.gestureEnabled ? 1 : 0,
      next.gestureType,
      next.profileDone ? 1 : 0,
      next.activeWorkspaceId ?? 1,
      next.workspaceMode ?? 'personal',
      next.language ?? 'en',
      next.appPinHash ?? '',
      next.lastBackupAt ?? '',
      next.userHandle ?? '',
      next.publicCode ?? '',
      next.userPhone ?? '',
      next.phoneVerified ? 1 : 0,
    ]
  );
}

export async function getMerchantRules(): Promise<Map<string, number>> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ merchant_key: string; category_id: number }>(
    'SELECT merchant_key, category_id FROM merchant_rules'
  );
  const map = new Map<string, number>();
  for (const r of rows) {
    map.set(r.merchant_key, r.category_id);
  }
  return map;
}

export async function saveMerchantRule(merchantKey: string, categoryId: number): Promise<void> {
  const cleaned = merchantKey
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const genericLabels = new Set([
    'auto logged',
    'quick log',
    'bank debit',
    'unknown merchant',
    'upi payment',
    'card payment',
    'transaction',
  ]);
  if (!cleaned || cleaned.length < 3 || genericLabels.has(cleaned)) {
    return;
  }
  const db = await getDb();
  await db.runAsync(
    'INSERT OR REPLACE INTO merchant_rules (merchant_key, category_id) VALUES (?, ?)',
    [cleaned, categoryId]
  );
}

export async function getPendingTransactions(): Promise<PendingTransaction[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    amount: number;
    amount_paise?: number | null;
    direction?: 'credit' | 'debit' | 'unknown';
    account_id?: number | null;
    reference_id?: string;
    source?: 'sms' | 'notification' | 'manual';
    payment_mode: PaymentMode;
    note: string;
    merchant_hint: string;
    date: string;
    created_at: string;
  }>("SELECT * FROM pending_transactions WHERE COALESCE(status, 'pending') = 'pending' ORDER BY id DESC");

  return rows.map((r) => ({
    id: r.id,
    amount: r.amount,
    amountPaise: r.amount_paise ?? toPaise(r.amount),
    direction: r.direction ?? 'unknown',
    accountId: r.account_id ?? null,
    referenceId: r.reference_id ?? '',
    source: r.source ?? 'manual',
    paymentMode: r.payment_mode,
    note: r.note,
    merchantHint: r.merchant_hint,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export async function addPendingTransaction(input: {
  amount: number;
  paymentMode: PaymentMode;
  note: string;
  merchantHint?: string;
  direction?: 'credit' | 'debit' | 'unknown';
  accountId?: number | null;
  referenceId?: string;
  source?: 'sms' | 'notification' | 'manual';
  date?: string;
  createdAt?: string;
}): Promise<void> {
  assertExactRupeesPrecision(input.amount, 'Pending amount');
  if (input.amount <= 0) {
    throw new Error('Pending transaction amount must be greater than 0.');
  }
  const amountPaise = toPaise(input.amount);
  const cleanAmount = fromPaise(amountPaise);
  const db = await getDb();
  const dateStr = input.date || formatDate(new Date());
  assertValidCalendarDate(dateStr);
  await db.runAsync(
    "INSERT INTO pending_transactions (amount, amount_paise, direction, account_id, reference_id, source, status, payment_mode, note, merchant_hint, date, created_at) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?, ?, ?, ?)",
    [
      cleanAmount,
      amountPaise,
      input.direction ?? 'unknown',
      input.accountId ?? null,
      (input.referenceId ?? '').trim(),
      input.source ?? 'manual',
      input.paymentMode,
      input.note.trim(),
      (input.merchantHint || '').trim(),
      dateStr,
      input.createdAt || new Date().toISOString(),
    ]
  );
}

export async function approvePendingTransaction(
  pendingId: number,
  categoryId: number,
  customNote?: string,
  options?: {
    workspaceId?: number;
    direction?: PaymentDirection;
    entryKind?: EntryKind;
    accountId?: number | null;
    toAccountId?: number | null;
    refundOfTransactionId?: number | null;
    personId?: number | null;
    targetObligationId?: number | null;
    rememberRule?: boolean;
  }
): Promise<void> {
  const db = await getDb();
  let originalNote = '';
  let approved = false;

  await db.withTransactionAsync(async () => {
    const row = await db.getFirstAsync<{
      id: number;
      amount: number;
      amount_paise?: number | null;
      direction?: PaymentDirection;
      account_id?: number | null;
      reference_id?: string;
      status?: string;
      payment_mode: PaymentMode;
      note: string;
      date: string;
      created_at: string;
    }>(
      "SELECT id, amount, amount_paise, direction, account_id, COALESCE(reference_id, '') as reference_id, COALESCE(status, 'pending') as status, payment_mode, note, date, created_at FROM pending_transactions WHERE id = ?",
      [pendingId]
    );
    if (!row || row.status !== 'pending') return;

    originalNote = row.note ?? '';
    const finalNote = (customNote ?? row.note ?? '').trim() || 'Auto-logged';
    const amountPaise = row.amount_paise ?? toPaise(row.amount);
    const cleanAmount = fromPaise(amountPaise);
    const createdAt = row.created_at || new Date().toISOString();
    const defaults = await ensureDefaultWorkspaceAndAccounts(db);
    const workspaceId = options?.workspaceId ?? defaults.workspaceId;
    if (
      (row.direction === 'credit' || row.direction === 'debit') &&
      options?.direction &&
      options.direction !== row.direction
    ) {
      throw new Error(`Cannot override confirmed ${row.direction} payment direction.`);
    }
    const effectiveDirection: PaymentDirection = options?.direction ?? row.direction ?? 'unknown';
    const entryKind: EntryKind =
      options?.entryKind ?? (effectiveDirection === 'credit' ? 'income' : 'expense');

    validateClassification(effectiveDirection, entryKind);
    if (entryKind === 'self_transfer') {
      if (!options?.accountId || !options?.toAccountId) {
        throw new Error('Select both source and destination accounts for a self-transfer.');
      }
      if (options.accountId === options.toAccountId) {
        throw new Error('Source and destination accounts must be different for self-transfer.');
      }
      const fromAcc = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
        [options.accountId, workspaceId]
      );
      const toAcc = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
        [options.toAccountId, workspaceId]
      );
      if (!fromAcc || !toAcc) {
        throw new Error('Both transfer accounts must exist in the selected workspace.');
      }

      const postings = buildJournalPostings({
        kind: 'self_transfer',
        amountPaise,
        accountId: options.accountId,
        toAccountId: options.toAccountId,
      });
      const entryRes = await db.runAsync(
        "INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, note, date, created_at) VALUES (?, 'self_transfer', ?, ?, ?, ?)",
        [workspaceId, amountPaise, finalNote, row.date, createdAt]
      );
      for (const line of postings) {
        await db.runAsync(
          'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
          [entryRes.lastInsertRowId, line.accountId, line.bucket, line.deltaPaise, createdAt]
        );
      }
      await recalculateAllAccountBalances(db);
      await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
      await db.runAsync(
        'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [
          workspaceId,
          'transfer',
          entryRes.lastInsertRowId,
          'approved_from_pending',
          JSON.stringify({
            pendingId,
            fromAccountId: options.accountId,
            toAccountId: options.toAccountId,
            amountPaise,
          }),
          new Date().toISOString(),
        ]
      );
      approved = true;
      return;
    }

    const uiType: EntryType = entryKind === 'income' || entryKind === 'refund' ? 'income' : 'expense';
    const accountHint = options?.accountId !== undefined ? options.accountId : row.account_id;
    let accountId: number;
    const isModeCompatible = (kind: Account['kind']) =>
      row.payment_mode === 'Cash'
        ? kind === 'cash'
        : row.payment_mode === 'Card'
        ? kind === 'credit_card'
        : kind === 'bank' || kind === 'savings' || kind === 'current' || kind === 'wallet';

    if (accountHint != null) {
      const explicitAcc = await db.getFirstAsync<{ id: number; kind: Account['kind'] }>(
        'SELECT id, kind FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
        [accountHint, workspaceId]
      );
      if (!explicitAcc) {
        throw new Error('Selected payment account is invalid, archived, or belongs to another workspace.');
      }
      if (!isModeCompatible(explicitAcc.kind)) {
        throw new Error(`Account type "${explicitAcc.kind}" is incompatible with ${row.payment_mode}.`);
      }
      accountId = explicitAcc.id;
    } else {
      const compatibleRows = await db.getAllAsync<{ id: number; kind: Account['kind'] }>(
        'SELECT id, kind FROM accounts WHERE workspace_id = ? AND is_archived = 0 ORDER BY id ASC',
        [workspaceId]
      );
      const matching = compatibleRows.filter((a) => isModeCompatible(a.kind));
      if (matching.length > 1) {
        throw new Error('Multiple compatible accounts exist; select the payment account.');
      }
      accountId = matching[0]?.id ?? (await resolveDefaultAccountId(db, workspaceId, row.payment_mode, null));
    }

    if (row.reference_id) {
      const dirKey = effectiveDirection === 'credit' ? 'credit' : 'debit';
      try {
        await db.runAsync(
          'INSERT INTO confirmed_payment_identities (workspace_id, account_id, reference_id, direction, payment_network, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [workspaceId, accountId, row.reference_id, dirKey, row.payment_mode, createdAt]
        );
      } catch {
        throw new Error('Duplicate payment reference: this payment has already been processed.');
      }
    }

    if (entryKind === 'loan_repayment_received') {
      if (!options?.personId) {
        throw new Error('Select which friend made this repayment.');
      }
      await recordRepaymentTx(db, {
        workspaceId,
        personId: options.personId,
        direction: 'you_received',
        amountPaise,
        paymentMode: row.payment_mode,
        accountId,
        note: finalNote,
        dateStr: row.date,
        createdAt,
        targetObligationId: options.targetObligationId,
      });
      await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
      approved = true;
      return;
    }

    if (entryKind === 'loan_given' || entryKind === 'loan_borrowed' || entryKind === 'loan_repayment_paid') {
      if (!options?.personId) {
        throw new Error('Select which friend this entry belongs to.');
      }
      const dir: KhataDirection =
        entryKind === 'loan_given'
          ? 'you_gave'
          : entryKind === 'loan_borrowed'
          ? 'you_borrowed'
          : 'you_repaid';
      await recordRepaymentTx(db, {
        workspaceId,
        personId: options.personId,
        direction: dir,
        amountPaise,
        paymentMode: row.payment_mode,
        accountId,
        note: finalNote,
        dateStr: row.date,
        createdAt,
      });
      await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
      approved = true;
      return;
    }

    if (entryKind === 'investment_purchase') {
      const sym = (finalNote.split(/\s+/)[0] || 'INVEST').toUpperCase().slice(0, 16);
      const lotRes = await db.runAsync(
        'INSERT INTO investment_lots (workspace_id, symbol, broker, origin, total_units, remaining_units, total_cost_paise, remaining_cost_paise, fees_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
        [workspaceId, sym, 'Groww', 'market', 1, 1, amountPaise, amountPaise, row.date, createdAt]
      );
      await writeBalancedJournalForTxn(db, {
        workspaceId,
        transactionId: null,
        kind: 'investment_purchase',
        amountPaise,
        accountId,
        note: finalNote,
        date: row.date,
        createdAt,
        idempotencyKey: `inv-pending-lot-${lotRes.lastInsertRowId}`,
      });
      await recalculateAllAccountBalances(db);
      await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
      approved = true;
      return;
    }

    if (entryKind === 'investment_withdrawal') {
      const brokerCash = await getBrokerCashBalancePaiseTx(db, workspaceId);
      if (brokerCash < amountPaise) {
        throw new Error('No settled broker cash or matched investment holding for this withdrawal.');
      }
      const evRes = await db.runAsync(
        'INSERT INTO broker_cash_events (workspace_id, broker, direction, amount_paise, account_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [workspaceId, 'Groww', 'withdraw', amountPaise, accountId, finalNote, row.date, createdAt]
      );
      await writeBalancedJournalForTxn(db, {
        workspaceId,
        transactionId: null,
        kind: 'investment_withdrawal',
        amountPaise,
        accountId,
        note: finalNote,
        date: row.date,
        createdAt,
        idempotencyKey: `inv-pending-wd-${evRes.lastInsertRowId}`,
      });
      await recalculateAllAccountBalances(db);
      await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
      approved = true;
      return;
    }

    let refundOfId: number | null = null;
    if (entryKind === 'refund') {
      refundOfId = await validateRefundTx(db, {
        workspaceId,
        refundAmountPaise: amountPaise,
        refundOfTransactionId: options?.refundOfTransactionId,
      });
    }

    const res = await db.runAsync(
      'INSERT INTO transactions (amount, amount_paise, type, entry_kind, workspace_id, account_id, category_id, payment_mode, note, date, created_at, refund_of_transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        cleanAmount,
        amountPaise,
        uiType,
        entryKind,
        workspaceId,
        accountId,
        categoryId,
        row.payment_mode,
        finalNote,
        row.date,
        createdAt,
        refundOfId,
      ]
    );

    await writeBalancedJournalForTxn(db, {
      workspaceId,
      transactionId: res.lastInsertRowId,
      kind: entryKind,
      amountPaise,
      accountId,
      toAccountId: options?.toAccountId,
      note: finalNote,
      date: row.date,
      createdAt,
    });
    await recalculateAllAccountBalances(db);
    await db.runAsync("UPDATE pending_transactions SET status = 'approved' WHERE id = ?", [pendingId]);
    approved = true;
  });

  if (approved && options?.rememberRule && originalNote) {
    await saveMerchantRule(originalNote, categoryId);
  }
}

export async function dismissPendingTransaction(pendingId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE pending_transactions SET status = 'dismissed' WHERE id = ? AND COALESCE(status, 'pending') = 'pending'",
    [pendingId]
  );
}

export async function restoreDismissedPendingTransaction(pendingId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    "UPDATE pending_transactions SET status = 'pending' WHERE id = ? AND status = 'dismissed'",
    [pendingId]
  );
}

export interface TrackerBackupPayload {
  version: number;
  exportedAt: string;
  settings: AppSettings;
  categories: Category[];
  transactions: Transaction[];
  pendingTransactions: PendingTransaction[];
  merchantRules: Array<[string, number]>;
  workspaces?: Workspace[];
  accounts?: Account[];
  ledgerEntries?: Array<Record<string, any>>;
  ledgerPostings?: Array<Record<string, any>>;
  salaryPlans?: Array<Record<string, any>>;
  savingsGoals?: Array<Record<string, any>>;
  recurringBills?: Array<Record<string, any>>;
  khataPeople?: Array<Record<string, any>>;
  khataEntries?: Array<Record<string, any>>;
  splitGroups?: Array<Record<string, any>>;
  splitExpenses?: Array<Record<string, any>>;
  businessParties?: Array<Record<string, any>>;
  businessPartyEntries?: Array<Record<string, any>>;
  dailyClosings?: Array<Record<string, any>>;
  businessStaff?: Array<Record<string, any>>;
  auditLog?: Array<Record<string, any>>;
  syncOutbox?: Array<Record<string, any>>;
  investmentMandates?: Array<Record<string, any>>;
  investmentLots?: Array<Record<string, any>>;
  investmentDisposals?: Array<Record<string, any>>;
  brokerCashEvents?: Array<Record<string, any>>;
  repaymentAllocations?: Array<Record<string, any>>;
}

export async function exportBackupSnapshot(): Promise<TrackerBackupPayload> {
  const db = await getDb();
  const [
    settings,
    categories,
    transactions,
    pendingTransactions,
    rulesMap,
    workspaces,
    accounts,
    ledgerEntries,
    ledgerPostings,
    salaryPlans,
    savingsGoals,
    recurringBills,
    khataPeople,
    khataEntries,
    splitGroups,
    splitExpenses,
    businessParties,
    businessPartyEntries,
    dailyClosings,
    businessStaff,
    auditLog,
    syncOutbox,
    investmentMandates,
    investmentLots,
    investmentDisposals,
    brokerCashEvents,
    repaymentAllocations,
  ] = await Promise.all([
    getSettings(),
    getCategories(),
    getTransactions(),
    getPendingTransactions(),
    getMerchantRules(),
    getWorkspaces(),
    db.getAllAsync<any>('SELECT * FROM accounts ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM ledger_entries ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM ledger_postings ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM salary_plans ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM savings_goals ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM recurring_bills ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM khata_people ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM khata_entries ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM split_groups ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM split_expenses ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM business_parties ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM business_party_entries ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM daily_closings ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM business_staff ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM audit_log ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM sync_outbox ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM investment_mandates ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM investment_lots ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM investment_disposals ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM broker_cash_events ORDER BY id ASC'),
    db.getAllAsync<any>('SELECT * FROM repayment_allocations ORDER BY id ASC'),
  ]);

  return {
    version: 3,
    exportedAt: new Date().toISOString(),
    settings,
    categories,
    transactions,
    pendingTransactions,
    merchantRules: Array.from(rulesMap.entries()),
    workspaces,
    accounts: accounts.map((r: any) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      name: r.name,
      kind: r.kind,
      maskedId: r.masked_id,
      openingBalancePaise: r.opening_balance_paise,
      currentBalancePaise: r.current_balance_paise,
      color: r.color,
      isArchived: r.is_archived === 1,
      createdAt: r.created_at,
    })),
    ledgerEntries,
    ledgerPostings,
    salaryPlans,
    savingsGoals,
    recurringBills,
    khataPeople,
    khataEntries,
    splitGroups,
    splitExpenses,
    businessParties,
    businessPartyEntries,
    dailyClosings,
    businessStaff,
    auditLog,
    syncOutbox,
    investmentMandates,
    investmentLots,
    investmentDisposals,
    brokerCashEvents,
    repaymentAllocations,
  };
}

export async function restoreBackupSnapshot(
  payload: TrackerBackupPayload
): Promise<void> {
  const validation = validateBackupSnapshot(payload);

  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM confirmed_payment_identities');
    await db.runAsync('DELETE FROM ledger_postings');
    await db.runAsync('DELETE FROM ledger_entries');
    await db.runAsync('DELETE FROM transactions');
    await db.runAsync('DELETE FROM pending_transactions');
    await db.runAsync('DELETE FROM merchant_rules');
    await db.runAsync('DELETE FROM categories');
    await db.runAsync('DELETE FROM salary_plans');
    await db.runAsync('DELETE FROM savings_goals');
    await db.runAsync('DELETE FROM recurring_bills');
    await db.runAsync('DELETE FROM repayment_allocations');
    await db.runAsync('DELETE FROM khata_entries');
    await db.runAsync('DELETE FROM khata_people');
    await db.runAsync('DELETE FROM split_expenses');
    await db.runAsync('DELETE FROM split_groups');
    await db.runAsync('DELETE FROM business_party_entries');
    await db.runAsync('DELETE FROM business_parties');
    await db.runAsync('DELETE FROM daily_closings');
    await db.runAsync('DELETE FROM business_staff');
    await db.runAsync('DELETE FROM audit_log');
    await db.runAsync('DELETE FROM sync_outbox');
    await db.runAsync('DELETE FROM investment_disposals');
    await db.runAsync('DELETE FROM investment_lots');
    await db.runAsync('DELETE FROM investment_mandates');
    await db.runAsync('DELETE FROM broker_cash_events');

    if (Array.isArray(payload.workspaces) && payload.workspaces.length > 0) {
      await db.runAsync('DELETE FROM accounts');
      await db.runAsync('DELETE FROM workspaces');
      for (const w of payload.workspaces) {
        await db.runAsync(
          'INSERT INTO workspaces (id, name, type, currency, is_default, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [w.id, w.name, w.type, w.currency || '₹', w.isDefault ? 1 : 0, w.createdAt || new Date().toISOString()]
        );
      }
      if (Array.isArray(payload.accounts)) {
        for (const a of payload.accounts) {
          await db.runAsync(
            'INSERT INTO accounts (id, workspace_id, name, kind, masked_id, opening_balance_paise, current_balance_paise, color, is_archived, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [
              a.id,
              a.workspaceId,
              a.name,
              a.kind,
              a.maskedId || '',
              a.openingBalancePaise ?? 0,
              a.currentBalancePaise ?? 0,
              a.color || '#5C3A21',
              a.isArchived ? 1 : 0,
              a.createdAt || new Date().toISOString(),
            ]
          );
        }
      }
    }

    const defaults = await ensureDefaultWorkspaceAndAccounts(db);

    for (const c of payload.categories) {
      await db.runAsync(
        'INSERT INTO categories (id, name, emoji, color, monthly_budget, is_custom) VALUES (?, ?, ?, ?, ?, ?)',
        [c.id, c.name, c.emoji, c.color, c.monthlyBudget ?? 0, c.isCustom ? 1 : 0]
      );
    }

    const hasFullLedger =
      Array.isArray(payload.ledgerEntries) && Array.isArray(payload.ledgerPostings);

    for (const t of payload.transactions) {
      const amountPaise = t.amountPaise ?? toPaise(t.amount);
      const paymentMode = t.paymentMode || 'UPI';
      const wsId = t.workspaceId ?? defaults.workspaceId;
      let explicitAccId: number | null = null;
      if (typeof t.accountId === 'number') {
        const foundAcc = await db.getFirstAsync<{ id: number; is_archived: number }>(
          'SELECT id, is_archived FROM accounts WHERE id = ? AND workspace_id = ?',
          [t.accountId, wsId]
        );
        if (foundAcc) {
          if (foundAcc.is_archived === 1) {
            await db.runAsync('UPDATE accounts SET is_archived = 0 WHERE id = ?', [foundAcc.id]);
          }
          explicitAccId = foundAcc.id;
        }
      }
      const accountId = await resolveDefaultAccountId(db, wsId, paymentMode, explicitAccId);
      const kind: EntryKind = t.entryKind ?? (t.type === 'income' ? 'income' : 'expense');
      const createdAt = t.createdAt || new Date().toISOString();

      await db.runAsync(
        'INSERT INTO transactions (id, amount, amount_paise, type, entry_kind, workspace_id, account_id, category_id, payment_mode, note, date, created_at, split_expense_id, refund_of_transaction_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          t.id,
          fromPaise(amountPaise),
          amountPaise,
          t.type,
          kind,
          wsId,
          accountId,
          t.categoryId,
          paymentMode,
          t.note || '',
          t.date,
          createdAt,
          (t as any).splitExpenseId ?? null,
          (t as any).refundOfTransactionId ?? null,
        ]
      );

      if (!hasFullLedger) {
        await writeBalancedJournalForTxn(db, {
          workspaceId: wsId,
          transactionId: t.id,
          kind,
          amountPaise,
          accountId,
          note: t.note || '',
          date: t.date,
          createdAt,
          idempotencyKey: `restore-txn-${t.id}`,
        });
      }
    }

    if (hasFullLedger) {
      for (const le of payload.ledgerEntries!) {
        await db.runAsync(
          'INSERT INTO ledger_entries (id, workspace_id, idempotency_key, entry_kind, total_paise, transaction_id, party_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            le.id,
            le.workspace_id,
            le.idempotency_key ?? null,
            le.entry_kind,
            le.total_paise,
            le.transaction_id ?? null,
            le.party_id ?? null,
            le.note ?? '',
            le.date,
            le.created_at,
          ]
        );
      }
      for (const lp of payload.ledgerPostings!) {
        await db.runAsync(
          'INSERT INTO ledger_postings (id, entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          [lp.id, lp.entry_id, lp.account_id ?? null, lp.ledger_bucket, lp.delta_paise, lp.created_at]
        );
      }
    }

    for (const sp of payload.salaryPlans ?? []) {
      await db.runAsync(
        'INSERT INTO salary_plans (id, workspace_id, take_home_paise, payday_day, template_id, needs_pct, wants_pct, savings_pct, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [sp.id, sp.workspace_id, sp.take_home_paise, sp.payday_day, sp.template_id, sp.needs_pct, sp.wants_pct, sp.savings_pct, sp.updated_at]
      );
    }
    for (const g of payload.savingsGoals ?? []) {
      await db.runAsync(
        'INSERT INTO savings_goals (id, workspace_id, name, target_paise, current_paise, target_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [g.id, g.workspace_id, g.name, g.target_paise, g.current_paise, g.target_date ?? '', g.created_at]
      );
    }
    for (const b of payload.recurringBills ?? []) {
      await db.runAsync(
        'INSERT INTO recurring_bills (id, workspace_id, title, amount_paise, due_day, paid_cycle_key, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [b.id, b.workspace_id, b.title, b.amount_paise, b.due_day, b.paid_cycle_key ?? '', b.created_at]
      );
    }
    for (const kp of payload.khataPeople ?? []) {
      await db.runAsync(
        'INSERT INTO khata_people (id, workspace_id, name, phone, handle, public_code, is_guest, net_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          kp.id,
          kp.workspace_id,
          kp.name,
          kp.phone ?? '',
          kp.handle ?? '',
          kp.public_code ?? '',
          kp.is_guest ?? 1,
          kp.net_balance_paise ?? 0,
          kp.created_at,
        ]
      );
    }
    for (const ke of payload.khataEntries ?? []) {
      await db.runAsync(
        'INSERT INTO khata_entries (id, workspace_id, person_id, direction, amount_paise, payment_mode, note, date, created_at, split_expense_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [ke.id, ke.workspace_id, ke.person_id, ke.direction, ke.amount_paise, ke.payment_mode, ke.note ?? '', ke.date, ke.created_at, ke.split_expense_id ?? null]
      );
    }
    for (const sg of payload.splitGroups ?? []) {
      await db.runAsync(
        'INSERT INTO split_groups (id, workspace_id, name, group_type, created_at) VALUES (?, ?, ?, ?, ?)',
        [sg.id, sg.workspace_id, sg.name, sg.group_type ?? 'friends', sg.created_at]
      );
    }
    for (const se of payload.splitExpenses ?? []) {
      await db.runAsync(
        'INSERT INTO split_expenses (id, workspace_id, group_id, title, total_paise, your_share_paise, method, payment_mode, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [se.id, se.workspace_id, se.group_id ?? null, se.title, se.total_paise, se.your_share_paise, se.method, se.payment_mode, se.date, se.created_at]
      );
    }
    for (const bp of payload.businessParties ?? []) {
      await db.runAsync(
        'INSERT INTO business_parties (id, workspace_id, name, phone, address, party_type, net_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [bp.id, bp.workspace_id, bp.name, bp.phone ?? '', bp.address ?? '', bp.party_type ?? 'customer', bp.net_balance_paise ?? 0, bp.created_at]
      );
    }
    for (const be of payload.businessPartyEntries ?? []) {
      await db.runAsync(
        'INSERT INTO business_party_entries (id, workspace_id, party_id, direction, amount_paise, payment_mode, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [be.id, be.workspace_id, be.party_id, be.direction, be.amount_paise, be.payment_mode, be.note ?? '', be.date, be.created_at]
      );
    }
    for (const dc of payload.dailyClosings ?? []) {
      await db.runAsync(
        'INSERT INTO daily_closings (id, workspace_id, date, opening_cash_paise, expected_closing_paise, counted_cash_paise, difference_paise, note, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [dc.id, dc.workspace_id, dc.date, dc.opening_cash_paise, dc.expected_closing_paise, dc.counted_cash_paise, dc.difference_paise, dc.note ?? '', dc.created_at]
      );
    }
    for (const bs of payload.businessStaff ?? []) {
      await db.runAsync(
        'INSERT INTO business_staff (id, workspace_id, name, phone, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
        [bs.id, bs.workspace_id, bs.name, bs.phone ?? '', bs.role, bs.created_at]
      );
    }
    for (const al of payload.auditLog ?? []) {
      await db.runAsync(
        'INSERT INTO audit_log (id, workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [al.id, al.workspace_id, al.entity_type, al.entity_id, al.action, al.payload_json ?? '{}', al.created_at]
      );
    }
    for (const so of payload.syncOutbox ?? []) {
      await db.runAsync(
        'INSERT INTO sync_outbox (id, operation_id, entity_type, payload_json, status, retry_count, last_error, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [so.id, so.operation_id, so.entity_type, so.payload_json ?? '{}', so.status ?? 'pending', so.retry_count ?? 0, so.last_error ?? '', so.created_at]
      );
    }
    for (const im of payload.investmentMandates ?? []) {
      await db.runAsync(
        'INSERT INTO investment_mandates (id, workspace_id, symbol, broker, account_id, blocked_paise, allotted_paise, units_allotted, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [im.id, im.workspace_id, im.symbol, im.broker ?? 'Groww', im.account_id ?? null, im.blocked_paise, im.allotted_paise ?? 0, im.units_allotted ?? 0, im.status ?? 'blocked', im.created_at, im.updated_at ?? im.created_at]
      );
    }
    for (const il of payload.investmentLots ?? []) {
      await db.runAsync(
        'INSERT INTO investment_lots (id, workspace_id, symbol, broker, origin, total_units, remaining_units, total_cost_paise, remaining_cost_paise, fees_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [il.id, il.workspace_id, il.symbol, il.broker ?? 'Groww', il.origin ?? 'market', il.total_units, il.remaining_units, il.total_cost_paise, il.remaining_cost_paise, il.fees_paise ?? 0, il.trade_date, il.created_at]
      );
    }
    for (const idisp of payload.investmentDisposals ?? []) {
      await db.runAsync(
        'INSERT INTO investment_disposals (id, workspace_id, lot_id, symbol, units_sold, gross_proceeds_paise, sell_fees_paise, net_proceeds_paise, cost_released_paise, realised_gain_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [idisp.id, idisp.workspace_id, idisp.lot_id, idisp.symbol, idisp.units_sold, idisp.gross_proceeds_paise, idisp.sell_fees_paise ?? 0, idisp.net_proceeds_paise, idisp.cost_released_paise, idisp.realised_gain_paise, idisp.trade_date, idisp.created_at]
      );
    }
    for (const bce of payload.brokerCashEvents ?? []) {
      await db.runAsync(
        'INSERT INTO broker_cash_events (id, workspace_id, broker, direction, amount_paise, account_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [bce.id, bce.workspace_id, bce.broker ?? 'Groww', bce.direction, bce.amount_paise, bce.account_id ?? null, bce.note ?? '', bce.date, bce.created_at]
      );
    }
    for (const ra of payload.repaymentAllocations ?? []) {
      const hasRepayment = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM khata_entries WHERE id = ?',
        [ra.repayment_id]
      );
      const hasSplit =
        ra.split_expense_id == null
          ? true
          : Boolean(
              await db.getFirstAsync<{ id: number }>(
                'SELECT id FROM split_expenses WHERE id = ?',
                [ra.split_expense_id]
              )
            );
      const hasPerson = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM khata_people WHERE id = ?',
        [ra.person_id]
      );
      if (!hasRepayment || !hasSplit || !hasPerson || (ra.allocated_amount_paise ?? 0) <= 0) {
        throw new Error('Backup contains invalid or orphaned repayment allocation records.');
      }
      await db.runAsync(
        'INSERT INTO repayment_allocations (id, workspace_id, repayment_id, split_expense_id, khata_entry_id, person_id, allocated_amount_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          ra.id,
          ra.workspace_id,
          ra.repayment_id,
          ra.split_expense_id ?? null,
          ra.khata_entry_id ?? null,
          ra.person_id,
          ra.allocated_amount_paise,
          ra.created_at,
        ]
      );
    }

    const fkErrors = await db.getAllAsync<any>('PRAGMA foreign_key_check');
    if (fkErrors.length > 0) {
      throw new Error('Backup failed foreign key integrity check.');
    }

    if (validation.needsHistoricalReconciliation) {
      await db.runAsync(
        'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, NULL, ?, ?, ?)',
        [
          defaults.workspaceId,
          'backup_restore',
          'historical_reconciliation_needed',
          JSON.stringify({ version: payload.version ?? 1 }),
          new Date().toISOString(),
        ]
      );
    }

    await recalculateAllAccountBalances(db);

    if (Array.isArray(payload.pendingTransactions)) {
      for (const p of payload.pendingTransactions) {
        await db.runAsync(
          'INSERT INTO pending_transactions (id, amount, amount_paise, direction, account_id, reference_id, source, payment_mode, note, merchant_hint, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          [
            p.id,
            p.amount,
            p.amountPaise ?? toPaise(p.amount),
            p.direction ?? 'unknown',
            p.accountId ?? null,
            p.referenceId ?? '',
            p.source ?? 'manual',
            p.paymentMode || 'UPI',
            p.note || '',
            p.merchantHint || '',
            p.date,
            p.createdAt || new Date().toISOString(),
          ]
        );
      }
    }

    if (Array.isArray(payload.merchantRules)) {
      for (const [key, catId] of payload.merchantRules) {
        if (typeof key === 'string' && typeof catId === 'number') {
          await db.runAsync(
            'INSERT OR REPLACE INTO merchant_rules (merchant_key, category_id) VALUES (?, ?)',
            [key, catId]
          );
        }
      }
    }

    if (payload.settings) {
      const s = payload.settings;
      await db.runAsync(
        'INSERT OR REPLACE INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type, profile_done, active_workspace_id, workspace_mode, language, app_pin_hash, last_backup_at, user_handle, public_code) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          s.themeMode || 'light',
          s.userName ?? '',
          s.monthlyBudget ?? 0,
          s.currency || '₹',
          s.gestureEnabled === false ? 0 : 1,
          s.gestureType || 'shake',
          s.profileDone === false ? 0 : 1,
          s.activeWorkspaceId ?? defaults.workspaceId,
          s.workspaceMode || 'personal',
          s.language || 'en',
          s.appPinHash || '',
          s.lastBackupAt || '',
          s.userHandle ?? '',
          s.publicCode ?? '',
        ]
      );
    }
  });
  await cleanupLegacyBankUpiAccounts(db);
}

export async function getWorkspaces(): Promise<Workspace[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    name: string;
    type: 'personal' | 'business';
    currency: string;
    is_default: number;
    created_at: string;
  }>('SELECT * FROM workspaces ORDER BY is_default DESC, id ASC');

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    type: r.type,
    currency: r.currency,
    isDefault: r.is_default === 1,
    createdAt: r.created_at,
  }));
}

export async function getAccounts(workspaceId = 1): Promise<Account[]> {
  const db = await getDb();
  await cleanupLegacyBankUpiAccounts(db);
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    kind: Account['kind'];
    masked_id: string;
    opening_balance_paise: number;
    current_balance_paise: number;
    color: string;
    is_archived: number;
    balance_source?: string;
    balance_updated_at?: string;
    created_at: string;
  }>('SELECT * FROM accounts WHERE workspace_id = ? AND is_archived = 0 ORDER BY id ASC', [
    workspaceId,
  ]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    kind: r.kind,
    maskedId: r.masked_id,
    openingBalancePaise: r.opening_balance_paise,
    currentBalancePaise: r.current_balance_paise,
    color: r.color,
    isArchived: r.is_archived === 1,
    balanceSource: (r.balance_source as Account['balanceSource']) || 'estimated',
    balanceUpdatedAt: r.balance_updated_at || '',
    createdAt: r.created_at,
  }));
}

export async function getAllAccounts(): Promise<Account[]> {
  const db = await getDb();
  await cleanupLegacyBankUpiAccounts(db);
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    kind: Account['kind'];
    masked_id: string;
    opening_balance_paise: number;
    current_balance_paise: number;
    color: string;
    is_archived: number;
    balance_source?: string;
    balance_updated_at?: string;
    created_at: string;
  }>('SELECT * FROM accounts WHERE is_archived = 0 ORDER BY id ASC');

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    kind: r.kind,
    maskedId: r.masked_id,
    openingBalancePaise: r.opening_balance_paise,
    currentBalancePaise: r.current_balance_paise,
    color: r.color,
    isArchived: r.is_archived === 1,
    balanceSource: (r.balance_source as Account['balanceSource']) || 'estimated',
    balanceUpdatedAt: r.balance_updated_at || '',
    createdAt: r.created_at,
  }));
}

export async function createWorkspace(
  name: string,
  type: 'personal' | 'business'
): Promise<Workspace> {
  const db = await getDb();
  const cleanName = name.trim() || (type === 'business' ? 'My Business' : 'Personal');
  const now = new Date().toISOString();
  let createdId = 1;

  await db.withTransactionAsync(async () => {
    const res = await db.runAsync(
      "INSERT INTO workspaces (name, type, currency, is_default, created_at) VALUES (?, ?, '₹', 0, ?)",
      [cleanName, type, now]
    );
    createdId = res.lastInsertRowId;
    await db.runAsync(
      "INSERT INTO accounts (workspace_id, name, kind, opening_balance_paise, current_balance_paise, color, created_at) VALUES (?, 'Cash', 'cash', 0, 0, '#059669', ?)",
      [createdId, now]
    );
  });

  return {
    id: createdId,
    name: cleanName,
    type,
    currency: '₹',
    isDefault: false,
    createdAt: now,
  };
}

export async function createAccount(input: {
  workspaceId: number;
  name: string;
  kind: Account['kind'];
  maskedId?: string;
  openingBalanceRupees?: number;
  color?: string;
}): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const openingPaise = toPaise(input.openingBalanceRupees ?? 0);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'INSERT INTO accounts (workspace_id, name, kind, masked_id, opening_balance_paise, current_balance_paise, color, is_archived, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)',
      [
        input.workspaceId,
        input.name.trim() || 'Account',
        input.kind,
        (input.maskedId ?? '').trim(),
        openingPaise,
        openingPaise,
        input.color || '#5C3A21',
        now,
      ]
    );
  });
}

export async function archiveAccount(accountId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE accounts SET is_archived = 1 WHERE id = ?', [accountId]);
}

export async function reconcileAccountBalance(input: {
  workspaceId: number;
  accountId: number;
  actualBalanceRupees: number;
  source: 'sms_confirmed' | 'manual';
}): Promise<void> {
  const actualPaise = toPaise(input.actualBalanceRupees);
  const db = await getDb();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    const owned = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
      [input.accountId, input.workspaceId]
    );
    if (!owned) {
      throw new Error('Account not found in active workspace.');
    }
    const sumRow = await db.getFirstAsync<{ total: number | null }>(
      "SELECT COALESCE(SUM(delta_paise), 0) as total FROM ledger_postings WHERE account_id = ? AND ledger_bucket = 'asset'",
      [input.accountId]
    );
    const newOpeningPaise = actualPaise - (sumRow?.total ?? 0);
    await db.runAsync(
      'UPDATE accounts SET opening_balance_paise = ?, current_balance_paise = ?, balance_source = ?, balance_updated_at = ? WHERE id = ?',
      [newOpeningPaise, actualPaise, input.source, now, input.accountId]
    );
  });
}

export async function upsertDiscoveredAccount(input: {
  workspaceId: number;
  bankName: string;
  maskedLast4: string;
  balancePaise: number | null;
}): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const cleanName = input.bankName.trim() || 'Bank Account';
  const cleanLast4 = input.maskedLast4.replace(/\D+/g, '').slice(-4);

  await db.withTransactionAsync(async () => {
    const existing = await db.getFirstAsync<{ id: number }>(
      cleanLast4
        ? 'SELECT id FROM accounts WHERE workspace_id = ? AND is_archived = 0 AND (masked_id = ? OR LOWER(name) = LOWER(?)) LIMIT 1'
        : 'SELECT id FROM accounts WHERE workspace_id = ? AND is_archived = 0 AND LOWER(name) = LOWER(?) LIMIT 1',
      cleanLast4
        ? [input.workspaceId, cleanLast4, cleanName]
        : [input.workspaceId, cleanName]
    );

    if (existing) {
      if (input.balancePaise !== null) {
        const sumRow = await db.getFirstAsync<{ total: number | null }>(
          "SELECT COALESCE(SUM(delta_paise), 0) as total FROM ledger_postings WHERE account_id = ? AND ledger_bucket = 'asset'",
          [existing.id]
        );
        const newOpeningPaise = input.balancePaise - (sumRow?.total ?? 0);
        await db.runAsync(
          "UPDATE accounts SET opening_balance_paise = ?, current_balance_paise = ?, balance_source = 'sms_confirmed', balance_updated_at = ? WHERE id = ?",
          [newOpeningPaise, input.balancePaise, now, existing.id]
        );
      }
      return;
    }

    const bal = input.balancePaise ?? 0;
    const src = input.balancePaise !== null ? 'sms_confirmed' : 'estimated';
    await db.runAsync(
      'INSERT INTO accounts (workspace_id, name, kind, masked_id, opening_balance_paise, current_balance_paise, color, is_archived, balance_source, balance_updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)',
      [
        input.workspaceId,
        cleanName,
        'bank',
        cleanLast4,
        bal,
        bal,
        '#2563EB',
        src,
        input.balancePaise !== null ? now : '',
        now,
      ]
    );
  });
  await cleanupLegacyBankUpiAccounts(db);
}

export async function resetAllLocalUserData(): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const tablesToClear = [
      'repayment_allocations',
      'ledger_postings',
      'ledger_entries',
      'confirmed_payment_identities',
      'investment_disposals',
      'investment_lots',
      'investment_mandates',
      'broker_cash_events',
      'business_party_entries',
      'business_parties',
      'daily_closings',
      'business_staff',
      'khata_entries',
      'khata_people',
      'split_expenses',
      'split_groups',
      'friend_connections',
      'transactions',
      'pending_transactions',
      'recurring_bills',
      'savings_goals',
      'salary_plans',
      'merchant_rules',
      'sync_outbox',
      'audit_log',
      'accounts',
      'workspaces',
    ];
    for (const tbl of tablesToClear) {
      await db.runAsync(`DELETE FROM ${tbl}`);
    }
    await db.runAsync(
      "INSERT INTO workspaces (id, name, type, currency, is_default, created_at) VALUES (1, 'Personal', 'personal', '₹', 1, ?)",
      [now]
    );
    await db.runAsync(
      "INSERT INTO accounts (workspace_id, name, kind, opening_balance_paise, current_balance_paise, color, created_at) VALUES (1, 'Cash', 'cash', 0, 0, '#059669', ?)",
      [now]
    );
    await db.runAsync(
      "UPDATE settings SET user_name = '', monthly_budget = 0, user_handle = '', public_code = '', user_phone = '', phone_verified = 0, gesture_enabled = 0, profile_done = 0, active_workspace_id = 1, last_backup_at = '', workspace_mode = 'personal', app_pin_hash = '' WHERE id = 1"
    );
  });
}

export async function transferBetweenAccounts(input: {
  workspaceId: number;
  fromAccountId: number;
  toAccountId: number;
  amountRupees: number;
  note?: string;
  date?: string;
}): Promise<void> {
  if (input.fromAccountId === input.toAccountId) {
    throw new Error('Source and destination accounts must be different.');
  }
  const amountPaise = toPaise(input.amountRupees);
  if (amountPaise <= 0) {
    throw new Error('Transfer amount must be greater than 0.');
  }
  const db = await getDb();
  const now = new Date().toISOString();
  const dateStr = input.date || formatDate(new Date());

  await db.withTransactionAsync(async () => {
    const fromAcc = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
      [input.fromAccountId, input.workspaceId]
    );
    const toAcc = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM accounts WHERE id = ? AND workspace_id = ? AND is_archived = 0',
      [input.toAccountId, input.workspaceId]
    );
    if (!fromAcc || !toAcc) {
      throw new Error(
        'Both transfer accounts must exist and belong to the active workspace. Use Owner Transfer for cross-workspace moves.'
      );
    }

    const postings = buildJournalPostings({
      kind: 'self_transfer',
      amountPaise,
      accountId: input.fromAccountId,
      toAccountId: input.toAccountId,
    });

    const entryRes = await db.runAsync(
      "INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, note, date, created_at) VALUES (?, 'self_transfer', ?, ?, ?, ?)",
      [input.workspaceId, amountPaise, (input.note || 'Self transfer').trim(), dateStr, now]
    );
    const entryId = entryRes.lastInsertRowId;

    for (const line of postings) {
      await db.runAsync(
        'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
        [entryId, line.accountId, line.bucket, line.deltaPaise, now]
      );
    }

    await recalculateAllAccountBalances(db);
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        'transfer',
        entryId,
        'created',
        JSON.stringify({
          fromAccountId: input.fromAccountId,
          toAccountId: input.toAccountId,
          amountPaise,
        }),
        now,
      ]
    );
  });
}

export async function verifyLedgerIntegrity(): Promise<{
  balanced: boolean;
  unbalancedEntryIds: number[];
}> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ entry_id: number; net: number }>(
    'SELECT entry_id, SUM(delta_paise) as net FROM ledger_postings GROUP BY entry_id HAVING net != 0'
  );
  return {
    balanced: rows.length === 0,
    unbalancedEntryIds: rows.map((r) => r.entry_id),
  };
}

export async function getSalaryPlan(workspaceId = 1): Promise<SalaryPlanConfig | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: number;
    workspace_id: number;
    take_home_paise: number;
    payday_day: number;
    template_id: BudgetTemplateId;
    needs_pct: number;
    wants_pct: number;
    savings_pct: number;
    updated_at: string;
  }>('SELECT * FROM salary_plans WHERE workspace_id = ?', [workspaceId]);
  if (!row) return null;
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    takeHomePaise: row.take_home_paise,
    paydayDay: row.payday_day,
    templateId: row.template_id,
    needsPct: row.needs_pct,
    wantsPct: row.wants_pct,
    savingsPct: row.savings_pct,
    updatedAt: row.updated_at,
  };
}

export async function saveSalaryPlan(input: {
  workspaceId: number;
  takeHomeRupees: number;
  paydayDay: number;
  templateId: BudgetTemplateId;
  needsPct: number;
  wantsPct: number;
  savingsPct: number;
}): Promise<void> {
  validateSalaryPercentages(input.needsPct, input.wantsPct, input.savingsPct);
  const db = await getDb();
  const now = new Date().toISOString();
  await db.runAsync(
    `INSERT INTO salary_plans (workspace_id, take_home_paise, payday_day, template_id, needs_pct, wants_pct, savings_pct, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(workspace_id) DO UPDATE SET
       take_home_paise = excluded.take_home_paise,
       payday_day = excluded.payday_day,
       template_id = excluded.template_id,
       needs_pct = excluded.needs_pct,
       wants_pct = excluded.wants_pct,
       savings_pct = excluded.savings_pct,
       updated_at = excluded.updated_at`,
    [
      input.workspaceId,
      toPaise(input.takeHomeRupees),
      clampPaydayDay(input.paydayDay),
      input.templateId,
      input.needsPct,
      input.wantsPct,
      input.savingsPct,
      now,
    ]
  );
}

export async function getSavingsGoals(workspaceId = 1): Promise<SavingsGoal[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    target_paise: number;
    current_paise: number;
    target_date: string;
    created_at: string;
  }>('SELECT * FROM savings_goals WHERE workspace_id = ? ORDER BY id DESC', [workspaceId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    targetPaise: r.target_paise,
    currentPaise: r.current_paise,
    targetDate: r.target_date,
    createdAt: r.created_at,
  }));
}

export async function addSavingsGoal(input: {
  workspaceId: number;
  name: string;
  targetRupees: number;
  targetDate?: string;
}): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO savings_goals (workspace_id, name, target_paise, current_paise, target_date, created_at) VALUES (?, ?, ?, 0, ?, ?)',
    [
      input.workspaceId,
      input.name.trim() || 'Savings Goal',
      toPaise(input.targetRupees),
      (input.targetDate ?? '').trim(),
      new Date().toISOString(),
    ]
  );
}

export async function contributeToSavingsGoal(
  goalId: number,
  amountRupees: number
): Promise<void> {
  const addPaise = toPaise(amountRupees);
  if (addPaise <= 0) return;
  const db = await getDb();
  await db.runAsync(
    'UPDATE savings_goals SET current_paise = current_paise + ? WHERE id = ?',
    [addPaise, goalId]
  );
}

export async function getRecurringBills(workspaceId = 1): Promise<RecurringBill[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    title: string;
    amount_paise: number;
    due_day: number;
    paid_cycle_key: string;
    created_at: string;
  }>('SELECT * FROM recurring_bills WHERE workspace_id = ? ORDER BY due_day ASC, id ASC', [
    workspaceId,
  ]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    title: r.title,
    amountPaise: r.amount_paise,
    dueDay: r.due_day,
    paidCycleKey: r.paid_cycle_key,
    createdAt: r.created_at,
  }));
}

export async function addRecurringBill(input: {
  workspaceId: number;
  title: string;
  amountRupees: number;
  dueDay: number;
}): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO recurring_bills (workspace_id, title, amount_paise, due_day, paid_cycle_key, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      input.workspaceId,
      input.title.trim() || 'Bill',
      toPaise(input.amountRupees),
      Math.max(1, Math.min(31, Math.round(input.dueDay || 1))),
      '',
      new Date().toISOString(),
    ]
  );
}

export async function toggleRecurringBillPaid(
  billId: number,
  cycleKey: string,
  markPaid: boolean
): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE recurring_bills SET paid_cycle_key = ? WHERE id = ?', [
    markPaid ? cycleKey : '',
    billId,
  ]);
}

export function khataDirectionToDeltaPaise(
  direction: KhataDirection,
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

function khataDirectionToEntryKind(direction: KhataDirection): EntryKind {
  switch (direction) {
    case 'you_gave':
      return 'loan_given';
    case 'you_received':
      return 'loan_repayment_received';
    case 'you_borrowed':
      return 'loan_borrowed';
    case 'you_repaid':
      return 'loan_repayment_paid';
  }
}

export async function getKhataPeople(workspaceId = 1): Promise<KhataPerson[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    phone: string;
    handle?: string;
    public_code?: string;
    is_guest?: number;
    net_balance_paise: number;
    created_at: string;
  }>('SELECT * FROM khata_people WHERE workspace_id = ? ORDER BY id DESC', [workspaceId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    phone: r.phone,
    handle: r.handle ?? '',
    publicCode: r.public_code ?? '',
    isGuest: r.is_guest !== 0,
    netBalancePaise: r.net_balance_paise,
    createdAt: r.created_at,
  }));
}

export async function addKhataPerson(input: {
  workspaceId: number;
  name: string;
  phone?: string;
  handle?: string;
  publicCode?: string;
  isGuest?: boolean;
}): Promise<KhataPerson> {
  const db = await getDb();
  const now = new Date().toISOString();
  const cleanName = input.name.trim() || 'Person';
  const cleanPhone = (input.phone ?? '').trim();
  const cleanHandle = (input.handle ?? '').trim().replace(/^@+/, '').toLowerCase();
  const cleanCode = (input.publicCode ?? '').replace(/\s+/g, '').trim();
  const isGuest = input.isGuest ?? (!cleanHandle && !cleanCode);
  const res = await db.runAsync(
    'INSERT INTO khata_people (workspace_id, name, phone, handle, public_code, is_guest, net_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)',
    [input.workspaceId, cleanName, cleanPhone, cleanHandle, cleanCode, isGuest ? 1 : 0, now]
  );
  return {
    id: res.lastInsertRowId,
    workspaceId: input.workspaceId,
    name: cleanName,
    phone: cleanPhone,
    handle: cleanHandle,
    publicCode: cleanCode,
    isGuest,
    netBalancePaise: 0,
    createdAt: now,
  };
}

export async function getKhataEntries(personId: number): Promise<KhataEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    person_id: number;
    direction: KhataDirection;
    amount_paise: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
  }>('SELECT * FROM khata_entries WHERE person_id = ? ORDER BY date DESC, id DESC', [personId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    personId: r.person_id,
    direction: r.direction,
    amountPaise: r.amount_paise,
    paymentMode: r.payment_mode,
    note: r.note,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export interface OpenObligation {
  khataEntryId: number;
  splitExpenseId: number | null;
  type: 'loan' | 'split';
  note: string;
  date: string;
  originalAmountPaise: number;
  outstandingAmountPaise: number;
}

async function getOpenObligationsForPersonTx(
  db: SQLite.SQLiteDatabase,
  personId: number,
  workspaceId: number,
  asOfDate: string
): Promise<OpenObligation[]> {
  const rows = await db.getAllAsync<{
    id: number;
    split_expense_id: number | null;
    note: string;
    date: string;
    amount_paise: number;
  }>(
    "SELECT id, split_expense_id, note, date, amount_paise FROM khata_entries WHERE workspace_id = ? AND person_id = ? AND direction = 'you_gave' AND date <= ? ORDER BY date ASC, id ASC",
    [workspaceId, personId, asOfDate]
  );

  const result: OpenObligation[] = [];
  for (const r of rows) {
    let allocated = 0;
    if (r.split_expense_id) {
      const allocRow = await db.getFirstAsync<{ total: number | null }>(
        'SELECT COALESCE(SUM(allocated_amount_paise), 0) as total FROM repayment_allocations WHERE split_expense_id = ? AND person_id = ?',
        [r.split_expense_id, personId]
      );
      allocated = allocRow?.total ?? 0;
    } else {
      const allocRow = await db.getFirstAsync<{ total: number | null }>(
        'SELECT COALESCE(SUM(allocated_amount_paise), 0) as total FROM repayment_allocations WHERE khata_entry_id = ? AND person_id = ?',
        [r.id, personId]
      );
      allocated = allocRow?.total ?? 0;
    }
    const outstanding = Math.max(0, r.amount_paise - allocated);
    if (outstanding > 0) {
      result.push({
        khataEntryId: r.id,
        splitExpenseId: r.split_expense_id,
        type: r.split_expense_id ? 'split' : 'loan',
        note: r.note,
        date: r.date,
        originalAmountPaise: r.amount_paise,
        outstandingAmountPaise: outstanding,
      });
    }
  }
  return result;
}

export async function getOpenObligationsForPerson(
  personId: number,
  workspaceId: number,
  asOfDate = formatDate(new Date())
): Promise<OpenObligation[]> {
  const db = await getDb();
  return getOpenObligationsForPersonTx(db, personId, workspaceId, asOfDate);
}

async function recordRepaymentTx(
  db: SQLite.SQLiteDatabase,
  input: {
    workspaceId: number;
    personId: number;
    direction: KhataDirection;
    amountPaise: number;
    paymentMode: PaymentMode;
    accountId?: number | null;
    note: string;
    dateStr: string;
    createdAt: string;
    allowExcess?: boolean;
    targetObligationId?: number | null;
    allocations?: Array<{ khataEntryId: number; amountPaise: number }>;
  }
): Promise<void> {
  if (!Number.isSafeInteger(input.amountPaise) || input.amountPaise <= 0) {
    throw new Error('Amount must be a positive safe integer in paise.');
  }

  const ownedPerson = await db.getFirstAsync<{ id: number; net_balance_paise: number }>(
    'SELECT id, net_balance_paise FROM khata_people WHERE id = ? AND workspace_id = ?',
    [input.personId, input.workspaceId]
  );
  if (!ownedPerson) {
    throw new Error('Khata person must belong to the active workspace.');
  }

  let resolvedAllocations: Array<{
    khataEntryId: number;
    splitExpenseId: number | null;
    amountPaise: number;
  }> = [];

  if (input.direction === 'you_received') {
    if (ownedPerson.net_balance_paise <= 0) {
      throw new Error('This person does not owe you anything to repay.');
    }
    if (input.amountPaise > ownedPerson.net_balance_paise && !input.allowExcess) {
      throw new Error(
        `Repayment exceeds what they owe you (${fromPaise(ownedPerson.net_balance_paise).toFixed(2)}).`
      );
    }

    const openObligations = await getOpenObligationsForPersonTx(
      db,
      input.personId,
      input.workspaceId,
      input.dateStr
    );

    if (openObligations.length === 0) {
      throw new Error('No eligible open obligation exists on or before this repayment date.');
    }

    if (Array.isArray(input.allocations) && input.allocations.length > 0) {
      // Aggregate duplicate obligation IDs before validating against outstanding amounts
      const aggregated = new Map<number, number>();
      let sum = 0;
      for (const a of input.allocations) {
        if (!Number.isSafeInteger(a.amountPaise) || a.amountPaise <= 0) {
          throw new Error('Every allocation must be a positive whole paise integer.');
        }
        aggregated.set(a.khataEntryId, (aggregated.get(a.khataEntryId) ?? 0) + a.amountPaise);
        sum += a.amountPaise;
      }
      if (sum !== input.amountPaise && !input.allowExcess) {
        throw new Error('Allocated total must exactly equal the repayment amount.');
      }
      for (const [obId, totalAlloc] of aggregated.entries()) {
        const ob = openObligations.find((o) => o.khataEntryId === obId);
        if (!ob) {
          throw new Error('Selected obligation does not exist or is dated after this repayment.');
        }
        if (totalAlloc > ob.outstandingAmountPaise) {
          throw new Error('Allocated amount exceeds obligation outstanding balance.');
        }
        resolvedAllocations.push({
          khataEntryId: ob.khataEntryId,
          splitExpenseId: ob.splitExpenseId,
          amountPaise: totalAlloc,
        });
      }
    } else if (typeof input.targetObligationId === 'number') {
      const ob = openObligations.find((o) => o.khataEntryId === input.targetObligationId);
      if (!ob) {
        throw new Error('Selected obligation is not eligible on or before this repayment date.');
      }
      if (input.amountPaise > ob.outstandingAmountPaise && !input.allowExcess) {
        throw new Error('Repayment exceeds selected obligation balance.');
      }
      resolvedAllocations.push({
        khataEntryId: ob.khataEntryId,
        splitExpenseId: ob.splitExpenseId,
        amountPaise: Math.min(input.amountPaise, ob.outstandingAmountPaise),
      });
    } else {
      if (openObligations.length > 1) {
        throw new Error(
          'Multiple open obligations exist for this person. Select which obligation to apply this repayment to.'
        );
      }
      const ob = openObligations[0];
      if (input.amountPaise > ob.outstandingAmountPaise && !input.allowExcess) {
        throw new Error(
          `Repayment exceeds eligible obligation balance (${fromPaise(ob.outstandingAmountPaise).toFixed(2)}).`
        );
      }
      resolvedAllocations.push({
        khataEntryId: ob.khataEntryId,
        splitExpenseId: ob.splitExpenseId,
        amountPaise: Math.min(input.amountPaise, ob.outstandingAmountPaise),
      });
    }
  } else if (input.direction === 'you_repaid') {
    if (ownedPerson.net_balance_paise >= 0) {
      throw new Error('You do not owe this person anything to repay.');
    }
    const owed = Math.abs(ownedPerson.net_balance_paise);
    if (input.amountPaise > owed && !input.allowExcess) {
      throw new Error(
        `Repayment exceeds what you owe them (${fromPaise(owed).toFixed(2)}).`
      );
    }
  }

  const entryRes = await db.runAsync(
    'INSERT INTO khata_entries (workspace_id, person_id, direction, amount_paise, payment_mode, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    [
      input.workspaceId,
      input.personId,
      input.direction,
      input.amountPaise,
      input.paymentMode,
      input.note,
      input.dateStr,
      input.createdAt,
    ]
  );

  for (const alloc of resolvedAllocations) {
    await db.runAsync(
      'INSERT INTO repayment_allocations (workspace_id, repayment_id, split_expense_id, khata_entry_id, person_id, allocated_amount_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        entryRes.lastInsertRowId,
        alloc.splitExpenseId ?? null,
        alloc.khataEntryId,
        input.personId,
        alloc.amountPaise,
        input.createdAt,
      ]
    );
  }

  const deltaPaise = khataDirectionToDeltaPaise(input.direction, input.amountPaise);
  await db.runAsync(
    'UPDATE khata_people SET net_balance_paise = net_balance_paise + ? WHERE id = ?',
    [deltaPaise, input.personId]
  );

  const accountId = await resolveDefaultAccountId(
    db,
    input.workspaceId,
    input.paymentMode,
    input.accountId
  );
  const kind = khataDirectionToEntryKind(input.direction);
  const postings = buildJournalPostings({
    kind,
    amountPaise: input.amountPaise,
    accountId,
  });
  const ledgerRes = await db.runAsync(
    'INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, party_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      input.workspaceId,
      kind,
      input.amountPaise,
      input.personId,
      input.note || input.direction,
      input.dateStr,
      input.createdAt,
    ]
  );
  for (const line of postings) {
    await db.runAsync(
      'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
      [ledgerRes.lastInsertRowId, line.accountId, line.bucket, line.deltaPaise, input.createdAt]
    );
  }
  await recalculateAllAccountBalances(db);
  await db.runAsync(
    'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      input.workspaceId,
      'khata_entry',
      entryRes.lastInsertRowId,
      'created',
      JSON.stringify({ personId: input.personId, direction: input.direction, amountPaise: input.amountPaise }),
      input.createdAt,
    ]
  );
}

export async function addKhataEntry(input: {
  workspaceId: number;
  personId: number;
  direction: KhataDirection;
  amountRupees: number | string;
  paymentMode?: PaymentMode;
  accountId?: number | null;
  note?: string;
  date?: string;
  allowExcess?: boolean;
  targetObligationId?: number | null;
  allocations?: Array<{ khataEntryId: number; amountPaise: number }>;
}): Promise<void> {
  const amountPaise = parseStrictRupeesToPaise(input.amountRupees, 'Amount');
  if (!Number.isSafeInteger(amountPaise) || amountPaise <= 0) {
    throw new Error('Enter a valid amount greater than 0 up to two decimal places.');
  }
  const db = await getDb();
  const now = new Date().toISOString();
  const dateStr = input.date || formatDate(new Date());
  assertValidCalendarDate(dateStr);
  const mode: PaymentMode = input.paymentMode || 'UPI';
  const note = (input.note ?? '').trim();

  await db.withTransactionAsync(async () => {
    await recordRepaymentTx(db, {
      workspaceId: input.workspaceId,
      personId: input.personId,
      direction: input.direction,
      amountPaise,
      paymentMode: mode,
      accountId: input.accountId,
      note,
      dateStr,
      createdAt: now,
      allowExcess: input.allowExcess,
      targetObligationId: input.targetObligationId,
      allocations: input.allocations,
    });
  });
}

export async function enqueueSyncOperation(
  entityType: string,
  payload: Record<string, unknown>,
  operationId?: string
): Promise<string> {
  const db = await getDb();
  const opId =
    operationId ||
    `op_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  await db.runAsync(
    "INSERT OR IGNORE INTO sync_outbox (operation_id, entity_type, payload_json, status, retry_count, last_error, created_at) VALUES (?, ?, ?, 'pending', 0, '', ?)",
    [opId, entityType, JSON.stringify(payload), new Date().toISOString()]
  );
  return opId;
}

export async function getPendingSyncCount(): Promise<number> {
  const db = await getDb();
  const row = await db.getFirstAsync<{ cnt: number }>(
    "SELECT COUNT(*) as cnt FROM sync_outbox WHERE status IN ('pending', 'failed')"
  );
  return row?.cnt ?? 0;
}

export async function getSplitGroups(workspaceId = 1): Promise<SplitGroup[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    group_type: string;
    created_at: string;
  }>('SELECT * FROM split_groups WHERE workspace_id = ? ORDER BY id DESC', [workspaceId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    groupType: r.group_type,
    createdAt: r.created_at,
  }));
}

export async function getSplitExpenses(
  workspaceId = 1,
  groupId?: number | null
): Promise<SplitExpense[]> {
  const db = await getDb();
  const rows =
    typeof groupId === 'number'
      ? await db.getAllAsync<{
          id: number;
          workspace_id: number;
          group_id: number | null;
          title: string;
          total_paise: number;
          your_share_paise: number;
          method: string;
          payment_mode: PaymentMode;
          date: string;
          created_at: string;
        }>(
          'SELECT * FROM split_expenses WHERE workspace_id = ? AND group_id = ? ORDER BY date ASC, id ASC',
          [workspaceId, groupId]
        )
      : await db.getAllAsync<{
          id: number;
          workspace_id: number;
          group_id: number | null;
          title: string;
          total_paise: number;
          your_share_paise: number;
          method: string;
          payment_mode: PaymentMode;
          date: string;
          created_at: string;
        }>('SELECT * FROM split_expenses WHERE workspace_id = ? ORDER BY date ASC, id ASC', [
          workspaceId,
        ]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    groupId: r.group_id,
    title: r.title,
    totalPaise: r.total_paise,
    yourSharePaise: r.your_share_paise,
    method: r.method,
    paymentMode: r.payment_mode,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export async function createSplitGroup(input: {
  workspaceId: number;
  name: string;
  groupType?: string;
}): Promise<SplitGroup> {
  const db = await getDb();
  const now = new Date().toISOString();
  const cleanName = input.name.trim() || 'Group';
  const gType = input.groupType || 'friends';
  const res = await db.runAsync(
    'INSERT INTO split_groups (workspace_id, name, group_type, created_at) VALUES (?, ?, ?, ?)',
    [input.workspaceId, cleanName, gType, now]
  );
  return {
    id: res.lastInsertRowId,
    workspaceId: input.workspaceId,
    name: cleanName,
    groupType: gType,
    createdAt: now,
  };
}

export async function deleteKhataPerson(personId: number, workspaceId: number): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'DELETE FROM repayment_allocations WHERE person_id = ? AND workspace_id = ?',
      [personId, workspaceId]
    );
    await db.runAsync(
      'DELETE FROM khata_entries WHERE person_id = ? AND workspace_id = ?',
      [personId, workspaceId]
    );
    await db.runAsync(
      "DELETE FROM local_chat_messages WHERE channel_type = 'khata' AND channel_id = ? AND workspace_id = ?",
      [personId, workspaceId]
    );
    await db.runAsync(
      'DELETE FROM khata_people WHERE id = ? AND workspace_id = ?',
      [personId, workspaceId]
    );
  });
}

export async function deleteSplitGroup(groupId: number, workspaceId: number): Promise<void> {
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE split_expenses SET group_id = NULL WHERE group_id = ? AND workspace_id = ?',
      [groupId, workspaceId]
    );
    await db.runAsync(
      "DELETE FROM local_chat_messages WHERE channel_type = 'split_group' AND channel_id = ? AND workspace_id = ?",
      [groupId, workspaceId]
    );
    await db.runAsync(
      'DELETE FROM split_groups WHERE id = ? AND workspace_id = ?',
      [groupId, workspaceId]
    );
  });
}

/**
 * Records a split bill paid by the user (e.g., Dinner ₹1,200 with 3 friends):
 * - Logs ONLY your share (₹300) as a personal expense.
 * - Logs each friend's share (₹300 each = ₹900 total) as 'you_gave' in Personal Khata + receivable journal.
 * - Total bank/cash reduction = ₹1,200 (₹300 expense + ₹900 receivable).
 * - Enqueues an idempotent operation into sync_outbox.
 */
export async function recordSplitExpense(input: {
  workspaceId: number;
  groupId?: number | null;
  title: string;
  totalRupees: number;
  method: SplitMethod;
  includeYou: boolean;
  yourValue?: number;
  participants: Array<{ personId: number; name: string; value?: number }>;
  categoryId: number;
  paymentMode: PaymentMode;
  accountId?: number | null;
  date?: string;
}): Promise<void> {
  const personIds = input.participants.map((p) => p.personId);
  if (new Set(personIds).size !== personIds.length) {
    throw new Error('Duplicate participants are not allowed in a split.');
  }
  assertExactRupeesPrecision(input.totalRupees, 'Split total');
  const totalPaise = toPaise(input.totalRupees);
  const dateStrCheck = input.date || formatDate(new Date());
  assertValidCalendarDate(dateStrCheck);
  const participantsList = [
    ...(input.includeYou
      ? [{ participantId: 'you', name: 'You', isYou: true, value: input.yourValue }]
      : []),
    ...input.participants.map((p) => ({
      participantId: `person:${p.personId}`,
      name: p.name,
      isYou: false,
      value: p.value,
    })),
  ];

  const breakdown = calculateSplitBreakdown({
    totalPaise,
    method: input.method,
    participants: participantsList,
  });

  const db = await getDb();
  const now = new Date().toISOString();
  const dateStr = input.date || formatDate(new Date());
  const title = input.title.trim() || 'Shared Expense';

  await db.withTransactionAsync(async () => {
    if (typeof input.groupId === 'number') {
      const ownedGroup = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM split_groups WHERE id = ? AND workspace_id = ?',
        [input.groupId, input.workspaceId]
      );
      if (!ownedGroup) {
        throw new Error('Split group must belong to the active workspace.');
      }
    }

    const accountId = await resolveDefaultAccountId(
      db,
      input.workspaceId,
      input.paymentMode,
      input.accountId
    );

    const splitRes = await db.runAsync(
      'INSERT INTO split_expenses (workspace_id, group_id, title, total_paise, your_share_paise, method, payment_mode, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        input.groupId ?? null,
        title,
        breakdown.totalPaise,
        breakdown.yourExpensePaise,
        input.method,
        input.paymentMode,
        dateStr,
        now,
      ]
    );
    const splitId = splitRes.lastInsertRowId;

    if (breakdown.yourExpensePaise > 0) {
      const txnRes = await db.runAsync(
        'INSERT INTO transactions (amount, amount_paise, type, entry_kind, workspace_id, account_id, category_id, payment_mode, note, date, created_at, split_expense_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          fromPaise(breakdown.yourExpensePaise),
          breakdown.yourExpensePaise,
          'expense',
          'expense',
          input.workspaceId,
          accountId,
          input.categoryId,
          input.paymentMode,
          `${title} (Your split)`,
          dateStr,
          now,
          splitId,
        ]
      );
      await writeBalancedJournalForTxn(db, {
        workspaceId: input.workspaceId,
        transactionId: txnRes.lastInsertRowId,
        kind: 'expense',
        amountPaise: breakdown.yourExpensePaise,
        accountId,
        note: `${title} (Your split)`,
        date: dateStr,
        createdAt: now,
      });
    }

    for (const alloc of breakdown.allocations) {
      if (alloc.isYou || alloc.sharePaise <= 0) continue;
      const personId = parseInt(alloc.participantId.replace('person:', ''), 10);
      if (!Number.isFinite(personId)) continue;

      const ownedPerson = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM khata_people WHERE id = ? AND workspace_id = ?',
        [personId, input.workspaceId]
      );
      if (!ownedPerson) {
        throw new Error('Split participant must belong to the active workspace.');
      }

      await db.runAsync(
        "INSERT INTO khata_entries (workspace_id, person_id, direction, amount_paise, payment_mode, note, date, created_at, split_expense_id) VALUES (?, ?, 'you_gave', ?, ?, ?, ?, ?, ?)",
        [
          input.workspaceId,
          personId,
          alloc.sharePaise,
          input.paymentMode,
          `${title} (Split)`,
          dateStr,
          now,
          splitId,
        ]
      );
      await db.runAsync(
        'UPDATE khata_people SET net_balance_paise = net_balance_paise + ? WHERE id = ?',
        [alloc.sharePaise, personId]
      );

      const postings = buildJournalPostings({
        kind: 'loan_given',
        amountPaise: alloc.sharePaise,
        accountId,
      });
      const ledgerRes = await db.runAsync(
        "INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, transaction_id, party_id, note, date, created_at) VALUES (?, 'loan_given', ?, ?, ?, ?, ?, ?)",
        [input.workspaceId, alloc.sharePaise, -splitId, personId, `${title} (Split)`, dateStr, now]
      );
      for (const line of postings) {
        await db.runAsync(
          'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
          [ledgerRes.lastInsertRowId, line.accountId, line.bucket, line.deltaPaise, now]
        );
      }
    }

    await recalculateAllAccountBalances(db);
    const opId = `split_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    await db.runAsync(
      "INSERT OR IGNORE INTO sync_outbox (operation_id, entity_type, payload_json, status, retry_count, last_error, created_at) VALUES (?, 'split_expense', ?, 'pending', 0, '', ?)",
      [
        opId,
        JSON.stringify({
          splitId,
          title,
          totalPaise: breakdown.totalPaise,
          yourExpensePaise: breakdown.yourExpensePaise,
          allocations: breakdown.allocations,
        }),
        now,
      ]
    );
  });
}

export async function convertTransactionToSplit(input: {
  workspaceId: number;
  transactionId: number;
  groupId?: number | null;
  title?: string;
  method: SplitMethod;
  includeYou: boolean;
  yourValue?: number;
  participants: Array<{ personId: number; name: string; value?: number }>;
}): Promise<void> {
  const personIds = input.participants.map((p) => p.personId);
  if (new Set(personIds).size !== personIds.length) {
    throw new Error('Duplicate participants are not allowed in a split.');
  }

  const db = await getDb();
  const existing = await db.getFirstAsync<{
    id: number;
    amount: number;
    amount_paise: number | null;
    type: EntryType;
    entry_kind: string | null;
    workspace_id: number;
    account_id: number | null;
    category_id: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
    split_expense_id: number | null;
  }>('SELECT * FROM transactions WHERE id = ? AND workspace_id = ?', [
    input.transactionId,
    input.workspaceId,
  ]);

  if (!existing) {
    throw new Error('Selected transaction was not found in this workspace.');
  }
  if (existing.type !== 'expense' || (existing.entry_kind && existing.entry_kind !== 'expense')) {
    throw new Error('Only standard expense transactions can be converted to a split.');
  }
  if (existing.split_expense_id) {
    throw new Error('This transaction is already part of a split.');
  }

  const linkedRefund = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM transactions WHERE refund_of_transaction_id = ?',
    [existing.id]
  );
  if ((linkedRefund?.cnt ?? 0) > 0) {
    throw new Error('Cannot split a purchase that already has linked refunds.');
  }

  const totalPaise = existing.amount_paise ?? toPaise(existing.amount);
  const participantsList = [
    ...(input.includeYou
      ? [{ participantId: 'you', name: 'You', isYou: true, value: input.yourValue }]
      : []),
    ...input.participants.map((p) => ({
      participantId: `person:${p.personId}`,
      name: p.name,
      isYou: false,
      value: p.value,
    })),
  ];

  const breakdown = calculateSplitBreakdown({
    totalPaise,
    method: input.method,
    participants: participantsList,
  });

  const now = new Date().toISOString();
  const title = (input.title || existing.note || 'Shared Expense').trim() || 'Shared Expense';

  await db.withTransactionAsync(async () => {
    if (typeof input.groupId === 'number') {
      const ownedGroup = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM split_groups WHERE id = ? AND workspace_id = ?',
        [input.groupId, input.workspaceId]
      );
      if (!ownedGroup) {
        throw new Error('Split group must belong to the active workspace.');
      }
    }

    const accountId = await resolveDefaultAccountId(
      db,
      input.workspaceId,
      existing.payment_mode,
      existing.account_id
    );

    const splitRes = await db.runAsync(
      'INSERT INTO split_expenses (workspace_id, group_id, title, total_paise, your_share_paise, method, payment_mode, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        input.groupId ?? null,
        title,
        breakdown.totalPaise,
        breakdown.yourExpensePaise,
        input.method,
        existing.payment_mode,
        existing.date,
        now,
      ]
    );
    const splitId = splitRes.lastInsertRowId;

    await db.runAsync(
      'DELETE FROM ledger_postings WHERE entry_id IN (SELECT id FROM ledger_entries WHERE transaction_id = ?)',
      [existing.id]
    );
    await db.runAsync('DELETE FROM ledger_entries WHERE transaction_id = ?', [existing.id]);

    if (breakdown.yourExpensePaise > 0) {
      await db.runAsync(
        'UPDATE transactions SET amount = ?, amount_paise = ?, split_expense_id = ?, note = ? WHERE id = ?',
        [
          fromPaise(breakdown.yourExpensePaise),
          breakdown.yourExpensePaise,
          splitId,
          `${title} (Your split)`,
          existing.id,
        ]
      );
      await writeBalancedJournalForTxn(db, {
        workspaceId: input.workspaceId,
        transactionId: existing.id,
        kind: 'expense',
        amountPaise: breakdown.yourExpensePaise,
        accountId,
        note: `${title} (Your split)`,
        date: existing.date,
        createdAt: existing.created_at || now,
      });
    } else {
      await db.runAsync('DELETE FROM transactions WHERE id = ?', [existing.id]);
    }

    for (const alloc of breakdown.allocations) {
      if (alloc.isYou || alloc.sharePaise <= 0) continue;
      const personId = parseInt(alloc.participantId.replace('person:', ''), 10);
      if (!Number.isFinite(personId)) continue;

      const ownedPerson = await db.getFirstAsync<{ id: number }>(
        'SELECT id FROM khata_people WHERE id = ? AND workspace_id = ?',
        [personId, input.workspaceId]
      );
      if (!ownedPerson) {
        throw new Error('Split participant must belong to the active workspace.');
      }

      await db.runAsync(
        "INSERT INTO khata_entries (workspace_id, person_id, direction, amount_paise, payment_mode, note, date, created_at, split_expense_id) VALUES (?, ?, 'you_gave', ?, ?, ?, ?, ?, ?)",
        [
          input.workspaceId,
          personId,
          alloc.sharePaise,
          existing.payment_mode,
          `${title} (Split)`,
          existing.date,
          now,
          splitId,
        ]
      );
      await db.runAsync(
        'UPDATE khata_people SET net_balance_paise = net_balance_paise + ? WHERE id = ?',
        [alloc.sharePaise, personId]
      );

      const postings = buildJournalPostings({
        kind: 'loan_given',
        amountPaise: alloc.sharePaise,
        accountId,
      });
      const ledgerRes = await db.runAsync(
        "INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, transaction_id, party_id, note, date, created_at) VALUES (?, 'loan_given', ?, ?, ?, ?, ?, ?)",
        [input.workspaceId, alloc.sharePaise, -splitId, personId, `${title} (Split)`, existing.date, now]
      );
      for (const line of postings) {
        await db.runAsync(
          'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
          [ledgerRes.lastInsertRowId, line.accountId, line.bucket, line.deltaPaise, now]
        );
      }
    }

    await recalculateAllAccountBalances(db);
  });
}

export async function getBusinessParties(workspaceId: number): Promise<BusinessParty[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    phone: string;
    address: string;
    party_type: BusinessPartyType;
    net_balance_paise: number;
    created_at: string;
  }>('SELECT * FROM business_parties WHERE workspace_id = ? ORDER BY id DESC', [workspaceId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    phone: r.phone,
    address: r.address,
    partyType: r.party_type,
    netBalancePaise: r.net_balance_paise,
    createdAt: r.created_at,
  }));
}

export async function addBusinessParty(input: {
  workspaceId: number;
  name: string;
  phone?: string;
  address?: string;
  partyType: BusinessPartyType;
}): Promise<BusinessParty> {
  const db = await getDb();
  const now = new Date().toISOString();
  const cleanName = input.name.trim() || 'Party';
  const cleanPhone = (input.phone ?? '').trim();
  const cleanAddr = (input.address ?? '').trim();
  const res = await db.runAsync(
    'INSERT INTO business_parties (workspace_id, name, phone, address, party_type, net_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)',
    [input.workspaceId, cleanName, cleanPhone, cleanAddr, input.partyType, now]
  );
  return {
    id: res.lastInsertRowId,
    workspaceId: input.workspaceId,
    name: cleanName,
    phone: cleanPhone,
    address: cleanAddr,
    partyType: input.partyType,
    netBalancePaise: 0,
    createdAt: now,
  };
}

export async function getBusinessPartyEntries(partyId: number): Promise<BusinessPartyEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    party_id: number;
    direction: BusinessEntryDirection;
    amount_paise: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
  }>('SELECT * FROM business_party_entries WHERE party_id = ? ORDER BY date DESC, id DESC', [
    partyId,
  ]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    partyId: r.party_id,
    direction: r.direction,
    amountPaise: r.amount_paise,
    paymentMode: r.payment_mode,
    note: r.note,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export async function addBusinessPartyEntry(input: {
  workspaceId: number;
  partyId: number;
  direction: BusinessEntryDirection;
  amountRupees: number;
  paymentMode?: PaymentMode;
  accountId?: number | null;
  note?: string;
  date?: string;
}): Promise<void> {
  const amountPaise = toPaise(input.amountRupees);
  if (amountPaise <= 0) throw new Error('Amount must be greater than 0.');
  const db = await getDb();
  const now = new Date().toISOString();
  const dateStr = input.date || formatDate(new Date());
  const mode: PaymentMode = input.paymentMode || 'Cash';
  const note = (input.note ?? '').trim();

  await db.withTransactionAsync(async () => {
    const ownedParty = await db.getFirstAsync<{ id: number }>(
      'SELECT id FROM business_parties WHERE id = ? AND workspace_id = ?',
      [input.partyId, input.workspaceId]
    );
    if (!ownedParty) {
      throw new Error('Business party must belong to the active workspace.');
    }

    const res = await db.runAsync(
      'INSERT INTO business_party_entries (workspace_id, party_id, direction, amount_paise, payment_mode, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [input.workspaceId, input.partyId, input.direction, amountPaise, mode, note, dateStr, now]
    );

    const deltaPaise =
      input.direction === 'give_credit' || input.direction === 'pay_supplier'
        ? amountPaise
        : -amountPaise;

    await db.runAsync(
      'UPDATE business_parties SET net_balance_paise = net_balance_paise + ? WHERE id = ?',
      [deltaPaise, input.partyId]
    );

    // Cash/bank movement only occurs on actual payment/collection, not on credit udhaar/purchase.
    if (input.direction === 'receive_payment' || input.direction === 'pay_supplier') {
      const accountId = await resolveDefaultAccountId(
      db,
      input.workspaceId,
      mode,
      input.accountId
    );
      const kind: EntryKind =
        input.direction === 'receive_payment' ? 'loan_repayment_received' : 'loan_repayment_paid';
      const postings = buildJournalPostings({ kind, amountPaise, accountId });
      const ledgerRes = await db.runAsync(
        'INSERT INTO ledger_entries (workspace_id, entry_kind, total_paise, party_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [input.workspaceId, kind, amountPaise, input.partyId, note || input.direction, dateStr, now]
      );
      for (const line of postings) {
        await db.runAsync(
          'INSERT INTO ledger_postings (entry_id, account_id, ledger_bucket, delta_paise, created_at) VALUES (?, ?, ?, ?, ?)',
          [ledgerRes.lastInsertRowId, line.accountId, line.bucket, line.deltaPaise, now]
        );
      }
      await recalculateAllAccountBalances(db);
    }

    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        'business_party_entry',
        res.lastInsertRowId,
        'created',
        JSON.stringify({ partyId: input.partyId, direction: input.direction, amountPaise }),
        now,
      ]
    );
  });
}

export async function getAllBusinessPartyEntriesForWorkspace(
  workspaceId: number
): Promise<BusinessPartyEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    party_id: number;
    direction: BusinessEntryDirection;
    amount_paise: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
  }>('SELECT * FROM business_party_entries WHERE workspace_id = ? ORDER BY date DESC, id DESC', [
    workspaceId,
  ]);
  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    partyId: r.party_id,
    direction: r.direction,
    amountPaise: r.amount_paise,
    paymentMode: r.payment_mode,
    note: r.note,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export async function getDailyClosings(workspaceId: number): Promise<DailyClosing[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    date: string;
    opening_cash_paise: number;
    expected_closing_paise: number;
    counted_cash_paise: number;
    difference_paise: number;
    note: string;
    created_at: string;
  }>('SELECT * FROM daily_closings WHERE workspace_id = ? ORDER BY date DESC, id DESC', [
    workspaceId,
  ]);
  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    date: r.date,
    openingCashPaise: r.opening_cash_paise,
    expectedClosingPaise: r.expected_closing_paise,
    countedCashPaise: r.counted_cash_paise,
    differencePaise: r.difference_paise,
    note: r.note,
    createdAt: r.created_at,
  }));
}

export async function saveDailyClosing(input: {
  workspaceId: number;
  date: string;
  openingCashPaise: number;
  expectedClosingPaise: number;
  countedCashRupees: number;
  note?: string;
}): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const countedPaise = toPaise(input.countedCashRupees);
  const diffPaise = countedPaise - Math.round(input.expectedClosingPaise);
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO daily_closings (workspace_id, date, opening_cash_paise, expected_closing_paise, counted_cash_paise, difference_paise, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(workspace_id, date) DO UPDATE SET
         opening_cash_paise = excluded.opening_cash_paise,
         expected_closing_paise = excluded.expected_closing_paise,
         counted_cash_paise = excluded.counted_cash_paise,
         difference_paise = excluded.difference_paise,
         note = excluded.note,
         created_at = excluded.created_at`,
      [
        input.workspaceId,
        input.date,
        Math.round(input.openingCashPaise),
        Math.round(input.expectedClosingPaise),
        countedPaise,
        diffPaise,
        (input.note ?? '').trim(),
        now,
      ]
    );
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, NULL, ?, ?, ?)',
      [
        input.workspaceId,
        'daily_closing',
        'saved',
        JSON.stringify({ date: input.date, expectedClosingPaise: input.expectedClosingPaise, countedPaise, diffPaise }),
        now,
      ]
    );
  });
}

export async function getBusinessStaff(workspaceId: number): Promise<BusinessStaffMember[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    name: string;
    phone: string;
    role: StaffRole;
    created_at: string;
  }>('SELECT * FROM business_staff WHERE workspace_id = ? ORDER BY id DESC', [workspaceId]);

  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    name: r.name,
    phone: r.phone,
    role: r.role,
    createdAt: r.created_at,
  }));
}

export async function addBusinessStaff(input: {
  workspaceId: number;
  name: string;
  phone?: string;
  role: StaffRole;
}): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    const res = await db.runAsync(
      'INSERT INTO business_staff (workspace_id, name, phone, role, created_at) VALUES (?, ?, ?, ?, ?)',
      [input.workspaceId, input.name.trim() || 'Staff', (input.phone ?? '').trim(), input.role, now]
    );
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [input.workspaceId, 'business_staff', res.lastInsertRowId, 'added', JSON.stringify({ role: input.role }), now]
    );
  });
}

export async function getAuditLog(workspaceId: number, limit = 40): Promise<AuditLogEntry[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    workspace_id: number;
    entity_type: string;
    entity_id: number | null;
    action: string;
    payload_json: string;
    created_at: string;
  }>('SELECT * FROM audit_log WHERE workspace_id = ? ORDER BY id DESC LIMIT ?', [
    workspaceId,
    limit,
  ]);
  return rows.map((r) => ({
    id: r.id,
    workspaceId: r.workspace_id,
    entityType: r.entity_type,
    entityId: r.entity_id,
    action: r.action,
    payloadJson: r.payload_json,
    createdAt: r.created_at,
  }));
}

export async function importBusinessPartiesAtomic(
  workspaceId: number,
  rows: ParsedPartyImportRow[]
): Promise<number> {
  const newRows = rows.filter((r) => !r.isDuplicate);
  if (newRows.length === 0) return 0;
  const db = await getDb();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    for (const r of newRows) {
      await db.runAsync(
        'INSERT INTO business_parties (workspace_id, name, phone, address, party_type, net_balance_paise, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [workspaceId, r.name, r.phone, '', r.partyType, r.netBalancePaise, now]
      );
    }
    await db.runAsync(
      'INSERT INTO audit_log (workspace_id, entity_type, entity_id, action, payload_json, created_at) VALUES (?, ?, NULL, ?, ?, ?)',
      [workspaceId, 'import', 'completed', JSON.stringify({ importedCount: newRows.length }), now]
    );
  });

  return newRows.length;
}

function assertExactRupeesPrecision(amount: number, label = 'Amount'): void {
  if (!Number.isFinite(amount)) {
    throw new Error(`${label} must be a valid number.`);
  }
  const scaled = amount * 100;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) {
    throw new Error(`${label} cannot have fractional paise (more than 2 decimal places).`);
  }
}

function assertValidCalendarDate(dateStr: string): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Error(`Invalid date format "${dateStr}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) {
    throw new Error(`Invalid calendar date "${dateStr}".`);
  }
}

export function canonicalizeBroker(raw?: string): string {
  const cleaned = (raw ?? 'Groww').trim();
  if (!cleaned) return 'Groww';
  const lower = cleaned.toLowerCase();
  if (lower === 'groww') return 'Groww';
  if (lower === 'zerodha') return 'Zerodha';
  if (lower === 'upstox') return 'Upstox';
  if (lower === 'angel one' || lower === 'angel') return 'Angel One';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

async function assertValidFundingAccount(
  db: SQLite.SQLiteDatabase,
  workspaceId: number,
  accountId: number | null | undefined,
  allowedKinds: Account['kind'][] = ['bank', 'savings', 'current', 'wallet']
): Promise<number> {
  if (!accountId || !Number.isInteger(accountId) || accountId <= 0) {
    throw new Error('Select a valid funding bank account.');
  }
  const row = await db.getFirstAsync<{
    id: number;
    workspace_id: number;
    kind: Account['kind'];
    is_archived: number;
  }>('SELECT id, workspace_id, kind, is_archived FROM accounts WHERE id = ?', [accountId]);
  if (!row) {
    throw new Error('Funding account does not exist.');
  }
  if (row.workspace_id !== workspaceId) {
    throw new Error('Funding account belongs to a different workspace.');
  }
  if (row.is_archived === 1) {
    throw new Error('Funding account is archived.');
  }
  if (!allowedKinds.includes(row.kind)) {
    throw new Error(`Account type "${row.kind}" cannot be used for this operation.`);
  }
  return row.id;
}

async function getBrokerCashBalancePaiseTx(
  db: SQLite.SQLiteDatabase,
  workspaceId: number,
  broker?: string
): Promise<number> {
  const cleanBroker = broker ? canonicalizeBroker(broker) : '';
  const row = cleanBroker
    ? await db.getFirstAsync<{ bal: number }>(
        `SELECT COALESCE(SUM(
          CASE
            WHEN direction IN ('deposit', 'sale_credit') THEN amount_paise
            WHEN direction IN ('withdraw', 'buy_debit') THEN -amount_paise
            ELSE 0
          END
        ), 0) AS bal FROM broker_cash_events WHERE workspace_id = ? AND LOWER(broker) = LOWER(?)`,
        [workspaceId, cleanBroker]
      )
    : await db.getFirstAsync<{ bal: number }>(
        `SELECT COALESCE(SUM(
          CASE
            WHEN direction IN ('deposit', 'sale_credit') THEN amount_paise
            WHEN direction IN ('withdraw', 'buy_debit') THEN -amount_paise
            ELSE 0
          END
        ), 0) AS bal FROM broker_cash_events WHERE workspace_id = ?`,
        [workspaceId]
      );
  return Math.max(0, row?.bal ?? 0);
}

async function getBrokerCashByBrokerTx(
  db: SQLite.SQLiteDatabase,
  workspaceId: number
): Promise<Record<string, number>> {
  const rows = await db.getAllAsync<{ broker: string; bal: number }>(
    `SELECT broker, COALESCE(SUM(
      CASE
        WHEN direction IN ('deposit', 'sale_credit') THEN amount_paise
        WHEN direction IN ('withdraw', 'buy_debit') THEN -amount_paise
        ELSE 0
      END
    ), 0) AS bal FROM broker_cash_events WHERE workspace_id = ? GROUP BY LOWER(broker)`,
    [workspaceId]
  );
  const map: Record<string, number> = {};
  for (const r of rows) {
    const key = canonicalizeBroker(r.broker);
    map[key] = (map[key] ?? 0) + Math.max(0, r.bal ?? 0);
  }
  return map;
}

export async function getInvestmentPortfolio(workspaceId = 1): Promise<{
  mandates: InvestmentMandate[];
  lots: InvestmentLot[];
  disposals: InvestmentDisposal[];
  brokerCashPaise: number;
  brokerCashByBroker: Record<string, number>;
}> {
  const db = await getDb();
  const [mRows, lRows, dRows, brokerCashPaise, brokerCashByBroker] = await Promise.all([
    db.getAllAsync<any>(
      'SELECT * FROM investment_mandates WHERE workspace_id = ? ORDER BY id DESC',
      [workspaceId]
    ),
    db.getAllAsync<any>(
      'SELECT * FROM investment_lots WHERE workspace_id = ? ORDER BY trade_date ASC, id ASC',
      [workspaceId]
    ),
    db.getAllAsync<any>(
      'SELECT * FROM investment_disposals WHERE workspace_id = ? ORDER BY id DESC',
      [workspaceId]
    ),
    getBrokerCashBalancePaiseTx(db, workspaceId),
    getBrokerCashByBrokerTx(db, workspaceId),
  ]);

  return {
    mandates: mRows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      symbol: r.symbol,
      broker: r.broker,
      accountId: r.account_id ?? null,
      blockedPaise: r.blocked_paise,
      allottedPaise: r.allotted_paise,
      unitsAllotted: r.units_allotted,
      status: r.status,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    })),
    lots: lRows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      symbol: r.symbol,
      broker: r.broker,
      origin: r.origin,
      totalUnits: r.total_units,
      remainingUnits: r.remaining_units,
      totalCostPaise: r.total_cost_paise,
      remainingCostPaise: r.remaining_cost_paise,
      feesPaise: r.fees_paise,
      tradeDate: r.trade_date,
      createdAt: r.created_at,
    })),
    disposals: dRows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      lotId: r.lot_id,
      symbol: r.symbol,
      unitsSold: r.units_sold,
      grossProceedsPaise: r.gross_proceeds_paise,
      sellFeesPaise: r.sell_fees_paise,
      netProceedsPaise: r.net_proceeds_paise,
      costReleasedPaise: r.cost_released_paise,
      realisedGainPaise: r.realised_gain_paise,
      tradeDate: r.trade_date,
      createdAt: r.created_at,
    })),
    brokerCashPaise,
    brokerCashByBroker,
  };
}

export async function applyIpoMandate(input: {
  workspaceId: number;
  symbol: string;
  broker?: string;
  accountId: number | null;
  blockedRupees: number;
}): Promise<void> {
  assertExactRupeesPrecision(input.blockedRupees, 'Blocked IPO amount');
  const blockedPaise = toPaise(input.blockedRupees);
  if (blockedPaise <= 0) throw new Error('Blocked IPO amount must be greater than 0.');
  const symbol = input.symbol.trim().toUpperCase();
  if (!symbol) throw new Error('IPO symbol is required.');
  const broker = canonicalizeBroker(input.broker);
  const db = await getDb();
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    const accountId = await assertValidFundingAccount(db, input.workspaceId, input.accountId);
    await db.runAsync(
      'INSERT INTO investment_mandates (workspace_id, symbol, broker, account_id, blocked_paise, allotted_paise, units_allotted, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 0, 0, ?, ?, ?)',
      [input.workspaceId, symbol, broker, accountId, blockedPaise, 'blocked', now, now]
    );
  });
}

export async function updateIpoAllotment(input: {
  mandateId: number;
  action?: 'allot' | 'no_allotment';
  allottedRupees: number;
  unitsAllotted: number;
  tradeDate?: string;
}): Promise<void> {
  const db = await getDb();
  const now = new Date().toISOString();
  const tradeDate = input.tradeDate ?? now.slice(0, 10);
  assertValidCalendarDate(tradeDate);
  const action = input.action ?? 'allot';
  if (action === 'allot') {
    assertExactRupeesPrecision(input.allottedRupees, 'Allotted amount');
  }
  const allottedPaise = toPaise(input.allottedRupees);
  const units = Math.round(input.unitsAllotted * 10000) / 10000;

  await db.withTransactionAsync(async () => {
    const m = await db.getFirstAsync<any>(
      'SELECT * FROM investment_mandates WHERE id = ?',
      [input.mandateId]
    );
    if (!m) throw new Error('IPO mandate not found.');
    if (m.status !== 'blocked') throw new Error('Mandate is already finalized.');

    if (action === 'no_allotment') {
      if (input.allottedRupees > 0 || input.unitsAllotted > 0) {
        throw new Error('No-allotment release cannot include positive allotted amount or units.');
      }
      await db.runAsync(
        'UPDATE investment_mandates SET status = ?, allotted_paise = 0, units_allotted = 0, updated_at = ? WHERE id = ?',
        ['released', now, m.id]
      );
      return;
    }

    if (!Number.isFinite(allottedPaise) || allottedPaise <= 0) {
      throw new Error('Enter a valid allotted amount greater than 0, or choose No Allotment.');
    }
    if (!Number.isFinite(units) || units <= 0 || !Number.isInteger(units)) {
      throw new Error('IPO equity allotment requires a whole number of shares.');
    }

    if (allottedPaise > m.blocked_paise) {
      throw new Error('Allotted amount cannot exceed blocked mandate amount.');
    }

    const validAccountId = await assertValidFundingAccount(db, m.workspace_id, m.account_id);
    await writeBalancedJournalForTxn(db, {
      workspaceId: m.workspace_id,
      transactionId: null,
      kind: 'investment_purchase',
      amountPaise: allottedPaise,
      accountId: validAccountId,
      note: `IPO Allotment: ${m.symbol} (${units} units)`,
      date: tradeDate,
      createdAt: now,
      idempotencyKey: `inv-ipo-${m.id}`,
    });
    await recalculateAllAccountBalances(db);

    await db.runAsync(
      'INSERT INTO investment_lots (workspace_id, symbol, broker, origin, total_units, remaining_units, total_cost_paise, remaining_cost_paise, fees_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)',
      [m.workspace_id, m.symbol, canonicalizeBroker(m.broker), 'ipo', units, units, allottedPaise, allottedPaise, tradeDate, now]
    );

    await db.runAsync(
      'UPDATE investment_mandates SET status = ?, allotted_paise = ?, units_allotted = ?, updated_at = ? WHERE id = ?',
      ['allotted', allottedPaise, units, now, m.id]
    );
  });
}

export async function buyInvestmentLot(input: {
  workspaceId: number;
  symbol: string;
  broker?: string;
  units: number;
  totalCostRupees: number;
  feesRupees?: number;
  fundingSource: 'bank' | 'broker_cash';
  accountId?: number | null;
  tradeDate?: string;
}): Promise<void> {
  if (input.fundingSource !== 'bank' && input.fundingSource !== 'broker_cash') {
    throw new Error('Invalid investment funding source.');
  }
  const symbol = input.symbol.trim().toUpperCase();
  if (!symbol) throw new Error('Instrument symbol is required.');
  const units = parseStrictUnits(input.units, { maxDecimals: 4, label: 'Units' });
  assertExactRupeesPrecision(input.totalCostRupees, 'Purchase price');
  const feesRupees = input.feesRupees ?? 0;
  assertExactRupeesPrecision(feesRupees, 'Brokerage/fees');
  if (feesRupees < 0) throw new Error('Brokerage/fees cannot be negative.');
  const costPaise = toPaise(input.totalCostRupees);
  if (costPaise <= 0) throw new Error('Purchase price must be greater than 0.');
  const feesPaise = toPaise(feesRupees);
  const totalOutflow = costPaise + feesPaise;

  const broker = canonicalizeBroker(input.broker);
  const db = await getDb();
  const now = new Date().toISOString();
  const tradeDate = input.tradeDate ?? now.slice(0, 10);
  assertValidCalendarDate(tradeDate);

  await db.withTransactionAsync(async () => {
    let validAccountId: number | null = null;
    if (input.fundingSource === 'broker_cash') {
      const avail = await getBrokerCashBalancePaiseTx(db, input.workspaceId, broker);
      if (avail < totalOutflow) {
        throw new Error(`Insufficient settled ${broker} cash.`);
      }
      await db.runAsync(
        'INSERT INTO broker_cash_events (workspace_id, broker, direction, amount_paise, account_id, note, date, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
        [input.workspaceId, broker, 'buy_debit', totalOutflow, `Buy ${units} ${symbol}`, tradeDate, now]
      );
    } else {
      validAccountId = await assertValidFundingAccount(db, input.workspaceId, input.accountId);
    }

    const lotRes = await db.runAsync(
      'INSERT INTO investment_lots (workspace_id, symbol, broker, origin, total_units, remaining_units, total_cost_paise, remaining_cost_paise, fees_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [input.workspaceId, symbol, broker, 'market', units, units, totalOutflow, totalOutflow, feesPaise, tradeDate, now]
    );

    if (input.fundingSource === 'bank' && validAccountId) {
      await writeBalancedJournalForTxn(db, {
        workspaceId: input.workspaceId,
        transactionId: null,
        kind: 'investment_purchase',
        amountPaise: totalOutflow,
        accountId: validAccountId,
        note: `Buy ${units} ${symbol} (${broker})`,
        date: tradeDate,
        createdAt: now,
        idempotencyKey: `inv-lot-${lotRes.lastInsertRowId}`,
      });
      await recalculateAllAccountBalances(db);
    }
  });
}

export async function sellInvestmentUnits(input: {
  workspaceId: number;
  symbol: string;
  broker?: string;
  unitsToSell: number;
  grossProceedsRupees: number;
  sellFeesRupees?: number;
  tradeDate?: string;
}): Promise<void> {
  const symbol = input.symbol.trim().toUpperCase();
  const brokerFilter = input.broker ? canonicalizeBroker(input.broker) : '';
  parseStrictUnits(input.unitsToSell, { maxDecimals: 4, label: 'Units to sell' });
  assertExactRupeesPrecision(input.grossProceedsRupees, 'Gross sale proceeds');
  const sellFeesRupees = input.sellFeesRupees ?? 0;
  assertExactRupeesPrecision(sellFeesRupees, 'Sell fees');
  if (sellFeesRupees < 0) throw new Error('Sell fees cannot be negative.');
  const grossPaise = toPaise(input.grossProceedsRupees);
  const feesPaise = toPaise(sellFeesRupees);
  if (feesPaise > grossPaise) {
    throw new Error('Sell fees cannot exceed gross sale proceeds.');
  }
  const db = await getDb();
  const now = new Date().toISOString();
  const tradeDate = input.tradeDate ?? now.slice(0, 10);
  assertValidCalendarDate(tradeDate);

  await db.withTransactionAsync(async () => {
    const rows = brokerFilter
      ? await db.getAllAsync<any>(
          'SELECT * FROM investment_lots WHERE workspace_id = ? AND symbol = ? AND LOWER(broker) = LOWER(?) AND remaining_units > 0 AND trade_date <= ? ORDER BY trade_date ASC, id ASC',
          [input.workspaceId, symbol, brokerFilter, tradeDate]
        )
      : await db.getAllAsync<any>(
          'SELECT * FROM investment_lots WHERE workspace_id = ? AND symbol = ? AND remaining_units > 0 AND trade_date <= ? ORDER BY trade_date ASC, id ASC',
          [input.workspaceId, symbol, tradeDate]
        );
    if (!brokerFilter) {
      const distinctBrokers = new Set(rows.map((r) => canonicalizeBroker(r.broker)));
      if (distinctBrokers.size > 1) {
        throw new Error(`Select which broker to sell ${symbol} from.`);
      }
    }
    const lots: InvestmentLot[] = rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspace_id,
      symbol: r.symbol,
      broker: canonicalizeBroker(r.broker),
      origin: r.origin,
      totalUnits: r.total_units,
      remainingUnits: r.remaining_units,
      totalCostPaise: r.total_cost_paise,
      remainingCostPaise: r.remaining_cost_paise,
      feesPaise: r.fees_paise,
      tradeDate: r.trade_date,
      createdAt: r.created_at,
    }));

    const sale = calculateLotDisposal({
      lots,
      symbol,
      broker: brokerFilter || undefined,
      unitsToSell: input.unitsToSell,
      grossProceedsPaise: grossPaise,
      sellFeesPaise: feesPaise,
    });

    for (const alloc of sale.allocations) {
      await db.runAsync(
        'UPDATE investment_lots SET remaining_units = ?, remaining_cost_paise = ? WHERE id = ?',
        [alloc.newRemainingUnits, alloc.newRemainingCostPaise, alloc.lotId]
      );
    }

    const broker = brokerFilter || lots[0]?.broker || 'Groww';

    // Store one disposal record per lot allocation so every lot ID is preserved accurately.
    let remainingGross = sale.grossProceedsPaise;
    let remainingFees = sale.sellFeesPaise;
    for (let i = 0; i < sale.allocations.length; i++) {
      const alloc = sale.allocations[i];
      const isLast = i === sale.allocations.length - 1;
      const allocGross = isLast
        ? remainingGross
        : Math.round((sale.grossProceedsPaise * alloc.unitsSold) / sale.unitsSold);
      const allocFees = isLast
        ? remainingFees
        : Math.round((sale.sellFeesPaise * alloc.unitsSold) / sale.unitsSold);
      remainingGross -= allocGross;
      remainingFees -= allocFees;
      const allocNet = allocGross - allocFees;
      const allocGain = allocNet - alloc.costReleasedPaise;

      await db.runAsync(
        'INSERT INTO investment_disposals (workspace_id, lot_id, symbol, units_sold, gross_proceeds_paise, sell_fees_paise, net_proceeds_paise, cost_released_paise, realised_gain_paise, trade_date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [
          input.workspaceId,
          alloc.lotId,
          symbol,
          alloc.unitsSold,
          allocGross,
          allocFees,
          allocNet,
          alloc.costReleasedPaise,
          allocGain,
          tradeDate,
          now,
        ]
      );
    }

    if (sale.netProceedsPaise > 0) {
      await db.runAsync(
        'INSERT INTO broker_cash_events (workspace_id, broker, direction, amount_paise, account_id, note, date, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
        [
          input.workspaceId,
          broker,
          'sale_credit',
          sale.netProceedsPaise,
          `Sold ${sale.unitsSold} ${symbol}`,
          tradeDate,
          now,
        ]
      );
    }
  });
}

export async function transferBrokerCash(input: {
  workspaceId: number;
  direction: 'deposit' | 'withdraw';
  amountRupees: number;
  accountId: number;
  broker?: string;
  note?: string;
}): Promise<void> {
  assertExactRupeesPrecision(input.amountRupees, 'Transfer amount');
  const amountPaise = toPaise(input.amountRupees);
  if (amountPaise <= 0) throw new Error('Transfer amount must be greater than 0.');
  const broker = canonicalizeBroker(input.broker);
  const db = await getDb();
  const now = new Date().toISOString();
  const date = now.slice(0, 10);

  await db.withTransactionAsync(async () => {
    const validAccountId = await assertValidFundingAccount(db, input.workspaceId, input.accountId);
    if (input.direction === 'withdraw') {
      const avail = await getBrokerCashBalancePaiseTx(db, input.workspaceId, broker);
      if (avail < amountPaise) {
        throw new Error(`Insufficient settled ${broker} cash to withdraw.`);
      }
    }

    const evRes = await db.runAsync(
      'INSERT INTO broker_cash_events (workspace_id, broker, direction, amount_paise, account_id, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [
        input.workspaceId,
        broker,
        input.direction,
        amountPaise,
        validAccountId,
        (input.note ?? '').trim() || (input.direction === 'deposit' ? `Bank → ${broker}` : `${broker} → Bank`),
        date,
        now,
      ]
    );

    await writeBalancedJournalForTxn(db, {
      workspaceId: input.workspaceId,
      transactionId: null,
      kind: input.direction === 'deposit' ? 'investment_purchase' : 'investment_withdrawal',
      amountPaise,
      accountId: validAccountId,
      note: input.direction === 'deposit' ? `Deposit to ${broker}` : `Withdraw from ${broker}`,
      date,
      createdAt: now,
      idempotencyKey: `inv-broker-${evRes.lastInsertRowId}`,
    });
    await recalculateAllAccountBalances(db);
  });
}
