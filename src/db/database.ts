import * as SQLite from 'expo-sqlite';
import { AppSettings, Category, EntryType, GestureType, PaymentMode, PendingTransaction, Transaction } from '../types';

let dbInstance: SQLite.SQLiteDatabase | null = null;

async function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbInstance) {
    dbInstance = await SQLite.openDatabaseAsync('tacker_offline.db');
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
      user_name TEXT NOT NULL DEFAULT 'Aryan',
      monthly_budget INTEGER NOT NULL DEFAULT 30000,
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
  `);

  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN gesture_enabled INTEGER NOT NULL DEFAULT 0;');
  } catch {}
  try {
    await db.execAsync("ALTER TABLE settings ADD COLUMN gesture_type TEXT NOT NULL DEFAULT 'overlay';");
  } catch {}
  try {
    await db.execAsync('ALTER TABLE settings ADD COLUMN profile_done INTEGER NOT NULL DEFAULT 0;');
  } catch {}

  const existingSettings = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM settings WHERE id = 1'
  );
  if (!existingSettings) {
    await db.runAsync(
      'INSERT INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type) VALUES (1, ?, ?, ?, ?, 0, ?)',
      ['light', 'Aryan', 30000, '₹', 'overlay']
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

export async function getTransactions(): Promise<Transaction[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    amount: number;
    type: EntryType;
    category_id: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
  }>('SELECT * FROM transactions ORDER BY date DESC, id DESC');

  return rows.map((r) => ({
    id: r.id,
    amount: r.amount,
    type: r.type,
    categoryId: r.category_id,
    paymentMode: r.payment_mode,
    note: r.note,
    date: r.date,
    createdAt: r.created_at,
  }));
}

export async function addTransaction(input: {
  amount: number;
  type: EntryType;
  categoryId: number;
  paymentMode: PaymentMode;
  note: string;
  date?: string;
  createdAt?: string;
}): Promise<void> {
  const db = await getDb();
  const dateStr = input.date || formatDate(new Date());
  await db.runAsync(
    'INSERT INTO transactions (amount, type, category_id, payment_mode, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [
      input.amount,
      input.type,
      input.categoryId,
      input.paymentMode,
      input.note.trim(),
      dateStr,
      input.createdAt || new Date().toISOString(),
    ]
  );
}

export async function updateTransaction(
  id: number,
  data: {
    amount: number;
    type: EntryType;
    categoryId: number;
    paymentMode: PaymentMode;
    note: string;
  }
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'UPDATE transactions SET amount = ?, type = ?, category_id = ?, payment_mode = ?, note = ? WHERE id = ?',
    [data.amount, data.type, data.categoryId, data.paymentMode, data.note.trim(), id]
  );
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
  await db.runAsync('DELETE FROM transactions WHERE id = ?', [id]);
}

export async function clearAllTransactions(): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM transactions');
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
  }>('SELECT * FROM settings WHERE id = 1');

  if (!row) {
    return {
      themeMode: 'light',
      userName: 'Aryan',
      monthlyBudget: 30000,
      currency: '₹',
      gestureEnabled: false,
      gestureType: 'overlay',
      profileDone: false,
    };
  }
  return {
    themeMode: row.theme_mode,
    userName: row.user_name,
    monthlyBudget: row.monthly_budget,
    currency: row.currency,
    gestureEnabled: row.gesture_enabled === 1,
    gestureType: row.gesture_type ?? 'overlay',
    profileDone: row.profile_done === 1 || row.gesture_enabled === 1,
  };
}

export async function updateSettings(partial: Partial<AppSettings>): Promise<void> {
  const db = await getDb();
  const current = await getSettings();
  const next = { ...current, ...partial };
  await db.runAsync(
    'INSERT OR REPLACE INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type, profile_done) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
    [
      next.themeMode,
      next.userName,
      next.monthlyBudget,
      next.currency,
      next.gestureEnabled ? 1 : 0,
      next.gestureType,
      next.profileDone ? 1 : 0,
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
    payment_mode: PaymentMode;
    note: string;
    merchant_hint: string;
    date: string;
    created_at: string;
  }>('SELECT * FROM pending_transactions ORDER BY id DESC');

  return rows.map((r) => ({
    id: r.id,
    amount: r.amount,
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
  date?: string;
  createdAt?: string;
}): Promise<void> {
  const db = await getDb();
  const dateStr = input.date || formatDate(new Date());
  await db.runAsync(
    'INSERT INTO pending_transactions (amount, payment_mode, note, merchant_hint, date, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [
      input.amount,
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
  customNote?: string
): Promise<void> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: number;
    amount: number;
    payment_mode: PaymentMode;
    note: string;
    date: string;
    created_at: string;
  }>(
    'SELECT id, amount, payment_mode, note, date, created_at FROM pending_transactions WHERE id = ?',
    [pendingId]
  );
  if (!row) return;

  const finalNote = (customNote ?? row.note ?? '').trim() || 'Auto-logged';
  await addTransaction({
    amount: row.amount,
    type: 'expense',
    categoryId,
    paymentMode: row.payment_mode,
    note: finalNote,
    date: row.date,
    createdAt: row.created_at,
  });
  if (row.note) {
    await saveMerchantRule(row.note, categoryId);
  }
  await db.runAsync('DELETE FROM pending_transactions WHERE id = ?', [pendingId]);
}

export async function dismissPendingTransaction(pendingId: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM pending_transactions WHERE id = ?', [pendingId]);
}

export interface TrackerBackupPayload {
  version: number;
  exportedAt: string;
  settings: AppSettings;
  categories: Category[];
  transactions: Transaction[];
  pendingTransactions: PendingTransaction[];
  merchantRules: Array<[string, number]>;
}

export async function exportBackupSnapshot(): Promise<TrackerBackupPayload> {
  const [settings, categories, transactions, pendingTransactions, rulesMap] =
    await Promise.all([
      getSettings(),
      getCategories(),
      getTransactions(),
      getPendingTransactions(),
      getMerchantRules(),
    ]);

  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    settings,
    categories,
    transactions,
    pendingTransactions,
    merchantRules: Array.from(rulesMap.entries()),
  };
}

export async function restoreBackupSnapshot(
  payload: TrackerBackupPayload
): Promise<void> {
  if (!payload || !Array.isArray(payload.categories) || !Array.isArray(payload.transactions)) {
    throw new Error('Invalid backup file format.');
  }

  const db = await getDb();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM transactions');
    await db.runAsync('DELETE FROM pending_transactions');
    await db.runAsync('DELETE FROM merchant_rules');
    await db.runAsync('DELETE FROM categories');

    for (const c of payload.categories) {
      await db.runAsync(
        'INSERT INTO categories (id, name, emoji, color, monthly_budget, is_custom) VALUES (?, ?, ?, ?, ?, ?)',
        [c.id, c.name, c.emoji, c.color, c.monthlyBudget ?? 0, c.isCustom ? 1 : 0]
      );
    }

    for (const t of payload.transactions) {
      await db.runAsync(
        'INSERT INTO transactions (id, amount, type, category_id, payment_mode, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        [
          t.id,
          t.amount,
          t.type,
          t.categoryId,
          t.paymentMode || 'UPI',
          t.note || '',
          t.date,
          t.createdAt || new Date().toISOString(),
        ]
      );
    }

    if (Array.isArray(payload.pendingTransactions)) {
      for (const p of payload.pendingTransactions) {
        await db.runAsync(
          'INSERT INTO pending_transactions (id, amount, payment_mode, note, merchant_hint, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
          [
            p.id,
            p.amount,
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
        'INSERT OR REPLACE INTO settings (id, theme_mode, user_name, monthly_budget, currency, gesture_enabled, gesture_type, profile_done) VALUES (1, ?, ?, ?, ?, ?, ?, ?)',
        [
          s.themeMode || 'light',
          s.userName || 'Aryan',
          s.monthlyBudget || 30000,
          s.currency || '₹',
          1,
          s.gestureType || 'all',
          1,
        ]
      );
    }
  });
}
