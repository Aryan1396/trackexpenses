export type ThemeMode = 'light' | 'dark';
export type PeriodType = 'daily' | 'weekly' | 'monthly' | 'custom';
export type EntryType = 'expense' | 'income';
export type PaymentMode = 'UPI' | 'Cash' | 'Card';
export type ScreenTab = 'home' | 'calendar' | 'pending' | 'analytics' | 'settings';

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
  type: EntryType;
  categoryId: number;
  paymentMode: PaymentMode;
  note: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

export interface PendingTransaction {
  id: number;
  amount: number;
  paymentMode: PaymentMode;
  note: string;
  merchantHint: string;
  date: string;
  createdAt: string;
}

export type GestureType = 'shake' | 'volume' | 'overlay' | 'double_tap' | 'all';

export interface AppSettings {
  themeMode: ThemeMode;
  userName: string;
  monthlyBudget: number;
  currency: string;
  gestureEnabled: boolean;
  gestureType: GestureType;
  profileDone?: boolean;
}
