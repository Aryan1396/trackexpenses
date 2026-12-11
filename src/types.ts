export type ThemeMode = 'light' | 'dark';
export type PeriodType = 'daily' | 'weekly' | 'monthly' | 'custom';
export type EntryType = 'expense' | 'income';
export type PaymentMode = 'UPI' | 'Cash' | 'Card';
export type ScreenTab = 'home' | 'calendar' | 'analytics' | 'settings';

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

export type GestureType = 'overlay' | 'shake' | 'tile';

export interface AppSettings {
  themeMode: ThemeMode;
  userName: string;
  monthlyBudget: number;
  currency: string;
  gestureEnabled: boolean;
  gestureType: GestureType;
}
