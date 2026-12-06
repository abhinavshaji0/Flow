import type { TxType } from './types';

export interface SeedCategory {
  name: string;
  /** lucide-react-native icon name (kebab-case). */
  icon: string;
  type: TxType;
  isFixed: boolean;
}

/**
 * Starter categories. This list is a first guess, not from the plan:
 * rename, add or drop freely before the first install.
 */
export const DEFAULT_CATEGORIES: readonly SeedCategory[] = [
  // Expenses: controllable
  { name: 'Food & Dining', icon: 'utensils', type: 'expense', isFixed: false },
  { name: 'Groceries', icon: 'shopping-cart', type: 'expense', isFixed: false },
  { name: 'Coffee & Snacks', icon: 'coffee', type: 'expense', isFixed: false },
  { name: 'Transport', icon: 'bus', type: 'expense', isFixed: false },
  { name: 'Fuel', icon: 'fuel', type: 'expense', isFixed: false },
  { name: 'Shopping', icon: 'shopping-bag', type: 'expense', isFixed: false },
  { name: 'Entertainment', icon: 'clapperboard', type: 'expense', isFixed: false },
  { name: 'Health', icon: 'heart-pulse', type: 'expense', isFixed: false },
  { name: 'Personal Care', icon: 'sparkles', type: 'expense', isFixed: false },
  { name: 'Gifts', icon: 'gift', type: 'expense', isFixed: false },
  { name: 'Travel', icon: 'plane', type: 'expense', isFixed: false },
  // Expenses: fixed
  { name: 'Rent', icon: 'house', type: 'expense', isFixed: true },
  { name: 'Utilities', icon: 'zap', type: 'expense', isFixed: true },
  { name: 'Internet & Phone', icon: 'wifi', type: 'expense', isFixed: true },
  { name: 'Subscriptions', icon: 'repeat', type: 'expense', isFixed: true },
  { name: 'Insurance', icon: 'shield', type: 'expense', isFixed: true },
  // Income
  { name: 'Salary', icon: 'briefcase', type: 'income', isFixed: false },
  { name: 'Freelance', icon: 'laptop', type: 'income', isFixed: false },
  { name: 'Dividends', icon: 'trending-up', type: 'income', isFixed: false },
  { name: 'Interest', icon: 'percent', type: 'income', isFixed: false },
  { name: 'Rental Income', icon: 'key-round', type: 'income', isFixed: false },
  { name: 'Other Income', icon: 'circle-plus', type: 'income', isFixed: false },
  // Assets
  { name: 'Index Funds', icon: 'chart-line', type: 'asset', isFixed: false },
  { name: 'Stocks', icon: 'chart-candlestick', type: 'asset', isFixed: false },
  { name: 'Gold', icon: 'coins', type: 'asset', isFixed: false },
  { name: 'Emergency Fund', icon: 'life-buoy', type: 'asset', isFixed: false },
  { name: 'Fixed Deposit', icon: 'landmark', type: 'asset', isFixed: false },
  // Liabilities
  { name: 'EMI', icon: 'calendar-clock', type: 'liability', isFixed: true },
  { name: 'Credit Card', icon: 'credit-card', type: 'liability', isFixed: false },
  { name: 'Loan', icon: 'hand-coins', type: 'liability', isFixed: false },
];
