import { AppState, DEFAULT_CATEGORIES, Transaction } from '../types';
import { addMonths, currentMonth, todayISO } from './dates';
import { uid } from './id';

/** Deterministic PRNG so the demo looks the same each time. */
function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildDemoState(currency = 'USD'): AppState {
  const rand = mulberry32(42);
  const between = (min: number, max: number) => Math.round((min + rand() * (max - min)) * 100);
  const today = todayISO();
  const thisMonth = currentMonth();

  const checking = { id: uid(), name: 'Everyday Checking', type: 'checking' as const, openingBalance: 320000 };
  const savings = { id: uid(), name: 'High-Yield Savings', type: 'savings' as const, openingBalance: 850000 };
  const card = { id: uid(), name: 'Rewards Card', type: 'credit' as const, openingBalance: -45000 };
  const brokerage = { id: uid(), name: 'Index Fund Brokerage', type: 'investment' as const, openingBalance: 1500000 };
  const carLoan = { id: uid(), name: 'Car Loan', type: 'loan' as const, openingBalance: -1420000 };

  const txs: Transaction[] = [];
  const add = (date: string, description: string, amount: number, type: Transaction['type'], category: string, accountId: string, toAccountId?: string) => {
    if (date > today) return;
    txs.push({ id: uid(), date, description, amount, type, category, accountId, toAccountId });
  };
  const day = (month: string, d: number) => `${month}-${String(d).padStart(2, '0')}`;

  for (let i = 11; i >= 0; i--) {
    const m = addMonths(thisMonth, -i);
    add(day(m, 1), 'Paycheck — Acme Co.', 285000, 'income', 'Salary', checking.id);
    add(day(m, 15), 'Paycheck — Acme Co.', 285000, 'income', 'Salary', checking.id);
    if (rand() > 0.55) add(day(m, 20), 'Freelance design project', between(300, 1200), 'income', 'Freelance', checking.id);
    add(day(m, 2), 'Rent', 185000, 'expense', 'Housing', checking.id);
    add(day(m, 5), 'Electric & gas', between(80, 160), 'expense', 'Utilities', checking.id);
    add(day(m, 6), 'Internet', 6500, 'expense', 'Utilities', checking.id);
    add(day(m, 8), 'Phone plan', 4500, 'expense', 'Utilities', card.id);
    add(day(m, 3), 'Streaming services', 2799, 'expense', 'Subscriptions', card.id);
    add(day(m, 10), 'Gym membership', 4000, 'expense', 'Health', card.id);
    add(day(m, 12), 'Car insurance', 13200, 'expense', 'Insurance', checking.id);
    add(day(m, 14), 'Car loan payment', 38000, 'transfer', 'Debt payments', checking.id, carLoan.id);
    add(day(m, 16), 'Transfer to savings', 60000, 'transfer', 'Transfer', checking.id, savings.id);
    add(day(m, 17), 'Monthly index fund buy', 50000, 'transfer', 'Transfer', checking.id, brokerage.id);
    for (const d of [4, 11, 18, 25]) add(day(m, d), 'Grocery store', between(70, 150), 'expense', 'Groceries', card.id);
    for (let k = 0; k < 4; k++) add(day(m, 1 + Math.floor(rand() * 27)), ['Thai place', 'Coffee shop', 'Pizza night', 'Brunch'][k], between(12, 70), 'expense', 'Dining out', card.id);
    for (let k = 0; k < 3; k++) add(day(m, 1 + Math.floor(rand() * 27)), 'Fuel', between(35, 60), 'expense', 'Transport', card.id);
    if (rand() > 0.4) add(day(m, 1 + Math.floor(rand() * 27)), 'Online order', between(25, 220), 'expense', 'Shopping', card.id);
    if (rand() > 0.5) add(day(m, 1 + Math.floor(rand() * 27)), 'Concert / movies', between(20, 120), 'expense', 'Entertainment', card.id);
    if (i === 5) add(day(m, 22), 'Summer trip — flights & hotel', 142000, 'expense', 'Travel', card.id);
    add(day(m, 26), 'Credit card payment', between(900, 1300), 'transfer', 'Transfer', checking.id, card.id);
    add(day(m, 28), 'Savings interest', between(25, 35), 'income', 'Investments', savings.id);
  }

  return {
    version: 1,
    accounts: [checking, savings, card, brokerage, carLoan],
    transactions: txs.sort((a, b) => b.date.localeCompare(a.date)),
    budgets: [
      { id: uid(), category: 'Groceries', limit: 50000 },
      { id: uid(), category: 'Dining out', limit: 15000 },
      { id: uid(), category: 'Transport', limit: 18000 },
      { id: uid(), category: 'Shopping', limit: 15000 },
      { id: uid(), category: 'Entertainment', limit: 10000 },
      { id: uid(), category: 'Utilities', limit: 30000 },
    ],
    goals: [
      { id: uid(), name: 'Emergency fund (6 months)', target: 2400000, saved: 1570000, deadline: `${addMonths(thisMonth, 10)}-01` },
      { id: uid(), name: 'New laptop', target: 220000, saved: 140000, deadline: `${addMonths(thisMonth, 3)}-01` },
      { id: uid(), name: 'Japan trip', target: 600000, saved: 95000, deadline: `${addMonths(thisMonth, 14)}-01` },
    ],
    categories: structuredClone(DEFAULT_CATEGORIES),
    settings: { currency, theme: 'system' },
  };
}
