import type { EntryKind } from './domain/accounting';

export type ThemeMode = 'light' | 'dark';
export type PeriodType = 'daily' | 'weekly' | 'monthly' | 'custom';
export type EntryType = 'expense' | 'income';
export type PaymentMode = 'UPI' | 'Cash' | 'Card';
export type ScreenTab = 'home' | 'plan' | 'split' | 'khata' | 'activity' | 'transactions' | 'calendar' | 'investments' | 'pending' | 'accounts' | 'settings' | 'add_expense' | 'add_income' | 'category_transactions' | 'plan_bucket_transactions';
export type WorkspaceType = 'personal' | 'business';
export type AccountKind = 'cash' | 'bank' | 'savings' | 'current' | 'credit_card' | 'wallet';

export interface Workspace {
  id: number;
  name: string;
  type: WorkspaceType;
  currency: string;
  isDefault: boolean;
  createdAt: string;
}

export interface Account {
  id: number;
  workspaceId: number;
  name: string;
  kind: AccountKind;
  maskedId: string;
  openingBalancePaise: number;
  currentBalancePaise: number;
  color: string;
  isArchived: boolean;
  balanceSource?: 'sms_confirmed' | 'estimated' | 'manual';
  balanceUpdatedAt?: string;
  createdAt: string;
}

export interface SavingsGoal {
  id: number;
  workspaceId: number;
  name: string;
  targetPaise: number;
  currentPaise: number;
  targetDate: string;
  createdAt: string;
}

export interface RecurringBill {
  id: number;
  workspaceId: number;
  title: string;
  amountPaise: number;
  dueDay: number;
  paidCycleKey: string;
  createdAt: string;
}

export type KhataDirection =
  | 'you_gave'
  | 'you_received'
  | 'you_borrowed'
  | 'you_repaid';

export interface KhataPerson {
  id: number;
  workspaceId: number;
  name: string;
  phone: string;
  handle?: string;
  publicCode?: string;
  isGuest?: boolean;
  /** Positive = you will receive; Negative = you will pay; 0 = settled */
  netBalancePaise: number;
  createdAt: string;
}

export interface KhataEntry {
  id: number;
  workspaceId: number;
  personId: number;
  direction: KhataDirection;
  amountPaise: number;
  paymentMode: PaymentMode;
  note: string;
  date: string;
  createdAt: string;
}

export interface SplitGroup {
  id: number;
  workspaceId: number;
  name: string;
  groupType: string;
  createdAt: string;
}

export interface SplitExpense {
  id: number;
  workspaceId: number;
  groupId: number | null;
  title: string;
  totalPaise: number;
  yourSharePaise: number;
  method: string;
  paymentMode: PaymentMode;
  date: string;
  createdAt: string;
}

export interface SplitExpense {
  id: number;
  workspaceId: number;
  groupId: number | null;
  title: string;
  totalPaise: number;
  yourSharePaise: number;
  method: string;
  paymentMode: PaymentMode;
  date: string;
  createdAt: string;
}

export interface SplitExpense {
  id: number;
  workspaceId: number;
  groupId: number | null;
  title: string;
  totalPaise: number;
  yourSharePaise: number;
  method: string;
  paymentMode: PaymentMode;
  date: string;
  createdAt: string;
}

export type BusinessPartyType = 'customer' | 'supplier' | 'both';
export type BusinessEntryDirection =
  | 'give_credit'
  | 'receive_payment'
  | 'supplier_purchase'
  | 'pay_supplier';

export interface BusinessParty {
  id: number;
  workspaceId: number;
  name: string;
  phone: string;
  address: string;
  partyType: BusinessPartyType;
  /** Positive = customer owes you; Negative = you owe supplier */
  netBalancePaise: number;
  createdAt: string;
}

export interface BusinessPartyEntry {
  id: number;
  workspaceId: number;
  partyId: number;
  direction: BusinessEntryDirection;
  amountPaise: number;
  paymentMode: PaymentMode;
  note: string;
  date: string;
  createdAt: string;
}

export interface DailyClosing {
  id: number;
  workspaceId: number;
  date: string;
  openingCashPaise: number;
  expectedClosingPaise: number;
  countedCashPaise: number;
  differencePaise: number;
  note: string;
  createdAt: string;
}

export interface BusinessStaffMember {
  id: number;
  workspaceId: number;
  name: string;
  phone: string;
  role: 'owner' | 'manager' | 'employee' | 'accountant' | 'customer';
  createdAt: string;
}

export interface AuditLogEntry {
  id: number;
  workspaceId: number;
  entityType: string;
  entityId: number | null;
  action: string;
  payloadJson: string;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  emoji: string;
  color: string;
  monthlyBudget: number;
  isCustom: boolean;
}

export interface Transaction {
  id: number;
  amount: number;
  amountPaise?: number;
  type: EntryType;
  entryKind?: EntryKind;
  workspaceId?: number;
  accountId?: number | null;
  categoryId: number;
  paymentMode: PaymentMode;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
  splitExpenseId?: number | null;
  refundOfTransactionId?: number | null;
}

export interface PendingTransaction {
  id: number;
  amount: number;
  amountPaise?: number;
  direction?: 'credit' | 'debit' | 'unknown';
  accountId?: number | null;
  referenceId?: string;
  source?: 'sms' | 'notification' | 'manual';
  paymentMode: PaymentMode;
  note: string;
  merchantHint: string;
  date: string;
  createdAt: string;
}

export type GestureType = 'shake' | 'volume' | 'overlay' | 'double_tap' | 'all';
export type WorkspaceUsageMode = 'personal' | 'business' | 'both';

export interface AppSettings {
  themeMode: ThemeMode;
  userName: string;
  monthlyBudget: number;
  currency: string;
  gestureEnabled: boolean;
  gestureType: GestureType;
  profileDone?: boolean;
  activeWorkspaceId?: number;
  workspaceMode?: WorkspaceUsageMode;
  language?: 'en' | 'gu' | 'hi';
  appPinHash?: string;
  lastBackupAt?: string;
  userHandle?: string;
  publicCode?: string;
  userPhone?: string;
  phoneVerified?: boolean;
  driveEmail?: string;
  splitOnlyPersonIds?: number[];
}

export interface InvestmentMandate {
  id: number;
  workspaceId: number;
  symbol: string;
  broker: string;
  accountId: number | null;
  blockedPaise: number;
  allottedPaise: number;
  unitsAllotted: number;
  status: 'blocked' | 'allotted' | 'released';
  createdAt: string;
  updatedAt: string;
}

export interface InvestmentLot {
  id: number;
  workspaceId: number;
  symbol: string;
  broker: string;
  origin: 'ipo' | 'market';
  totalUnits: number;
  remainingUnits: number;
  totalCostPaise: number;
  remainingCostPaise: number;
  feesPaise: number;
  tradeDate: string;
  createdAt: string;
}

export type LocalChatChannelType = 'khata' | 'split_group';

export interface LocalChatMessage {
  id: number;
  workspaceId: number;
  channelType: LocalChatChannelType;
  channelId: number;
  senderName: string;
  message: string;
  createdAt: string;
}

export interface InvestmentDisposal {
  id: number;
  workspaceId: number;
  lotId: number;
  symbol: string;
  unitsSold: number;
  grossProceedsPaise: number;
  sellFeesPaise: number;
  netProceedsPaise: number;
  costReleasedPaise: number;
  realisedGainPaise: number;
  tradeDate: string;
  createdAt: string;
}
