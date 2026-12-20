export type AccountType = 'checking' | 'savings' | 'credit' | 'investment' | 'cash' | 'loan';
export type TxType = 'income' | 'expense' | 'transfer';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  /** cents; negative for money owed (credit card, loan) */
  openingBalance: number;
}

export interface Transaction {
  id: string;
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
}

export interface Budget {
  id: string;
  category: string;
  /** cents per month */
  limit: number;
}

export interface Goal {
  id: string;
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
  settings: Settings;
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
