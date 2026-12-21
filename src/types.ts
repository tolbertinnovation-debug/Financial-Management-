export type AccountType = 'checking' | 'savings' | 'credit' | 'investment' | 'cash' | 'loan';
export type TxType = 'income' | 'expense' | 'transfer';

export interface Account {
  id: string;
  /** ms timestamp of the last change; used to merge devices during sync */
  updatedAt?: number;
  name: string;
  type: AccountType;
  /** cents; negative for money owed (credit card, loan) */
  openingBalance: number;
}

export interface Transaction {
  id: string;
  /** ms timestamp of the last change; used to merge devices during sync */
  updatedAt?: number;
  /** YYYY-MM-DD */
  date: string;
  description: string;
  /** cents, always positive; direction comes from `type` */
  amount: number;
  type: TxType;
  category: string;
  accountId: string;
  /** destination account for transfers */
  toAccountId?: string;
  notes?: string;
  /** set when the transaction was posted by a recurring rule */
  recurringId?: string;
}

export type Frequency = 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'yearly';

export const FREQUENCY_LABELS: Record<Frequency, string> = {
  weekly: 'Weekly',
  biweekly: 'Every 2 weeks',
  monthly: 'Monthly',
  quarterly: 'Every 3 months',
  yearly: 'Yearly',
};

/** A schedule that posts a transaction automatically each time it comes due. */
export interface RecurringRule {
  id: string;
  /** ms timestamp of the last change; used to merge devices during sync */
  updatedAt?: number;
  description: string;
  /** cents, positive */
  amount: number;
  type: TxType;
  category: string;
  accountId: string;
  toAccountId?: string;
  notes?: string;
  frequency: Frequency;
  /** first occurrence, YYYY-MM-DD; also the anchor day for monthly schedules */
  startDate: string;
  /** last allowed occurrence (inclusive) */
  endDate?: string;
  /** date of the latest occurrence already posted or skipped; occurrences after it are pending */
  lastPosted?: string;
  active: boolean;
}

export interface Budget {
  id: string;
  /** ms timestamp of the last change; used to merge devices during sync */
  updatedAt?: number;
  category: string;
  /** cents per month */
  limit: number;
}

export interface Goal {
  id: string;
  /** ms timestamp of the last change; used to merge devices during sync */
  updatedAt?: number;
  name: string;
  /** cents */
  target: number;
  /** cents */
  saved: number;
  /** YYYY-MM-DD */
  deadline?: string;
}

export type Theme = 'system' | 'light' | 'dark';

export interface Settings {
  currency: string;
  theme: Theme;
}

export interface Categories {
  income: string[];
  expense: string[];
}

export interface AppState {
  version: 1;
  accounts: Account[];
  transactions: Transaction[];
  budgets: Budget[];
  goals: Goal[];
  categories: Categories;
  recurring: RecurringRule[];
  settings: Settings;
  /** ms timestamp of the last change to settings or categories (synced as one unit) */
  prefsUpdatedAt?: number;
  /** id -> ms timestamp of deletion, so deletes propagate between synced devices */
  deleted?: Record<string, number>;
}

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Checking',
  savings: 'Savings',
  credit: 'Credit card',
  investment: 'Investment',
  cash: 'Cash',
  loan: 'Loan',
};

export const LIABILITY_TYPES: AccountType[] = ['credit', 'loan'];

export const DEFAULT_CATEGORIES: Categories = {
  income: ['Salary', 'Freelance', 'Investments', 'Gifts', 'Other income'],
  expense: [
    'Housing',
    'Utilities',
    'Groceries',
    'Dining out',
    'Transport',
    'Health',
    'Insurance',
    'Shopping',
    'Entertainment',
    'Subscriptions',
    'Travel',
    'Education',
    'Debt payments',
    'Other',
  ],
};
