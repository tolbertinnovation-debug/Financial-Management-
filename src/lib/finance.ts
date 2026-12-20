import { Account, AppState, Budget, Goal, Transaction } from '../types';
import { addMonths, currentMonth, monthKey, monthsBetween } from './dates';

/** Signed effect of a transaction on a given account, in cents. */
export function effectOn(tx: Transaction, accountId: string): number {
  if (tx.type === 'income') return tx.accountId === accountId ? tx.amount : 0;
  if (tx.type === 'expense') return tx.accountId === accountId ? -tx.amount : 0;
  // transfer
  let delta = 0;
  if (tx.accountId === accountId) delta -= tx.amount;
  if (tx.toAccountId === accountId) delta += tx.amount;
  return delta;
}

/** Balance of every account, optionally only counting transactions on or before `asOf` (YYYY-MM-DD). */
export function accountBalances(accounts: Account[], txs: Transaction[], asOf?: string): Map<string, number> {
  const balances = new Map(accounts.map((a) => [a.id, a.openingBalance]));
  for (const tx of txs) {
    if (asOf && tx.date > asOf) continue;
    if (balances.has(tx.accountId)) balances.set(tx.accountId, balances.get(tx.accountId)! + effectOn(tx, tx.accountId));
    if (tx.type === 'transfer' && tx.toAccountId && tx.toAccountId !== tx.accountId && balances.has(tx.toAccountId)) {
      balances.set(tx.toAccountId, balances.get(tx.toAccountId)! + effectOn(tx, tx.toAccountId));
    }
  }
  return balances;
}

export interface NetWorth {
  assets: number;
  liabilities: number; // positive number owed
  net: number;
}

export function netWorth(accounts: Account[], txs: Transaction[], asOf?: string): NetWorth {
  const balances = accountBalances(accounts, txs, asOf);
  let assets = 0;
  let liabilities = 0;
  for (const a of accounts) {
    const b = balances.get(a.id) ?? 0;
    // Classified by sign, not type: an overpaid card is an asset, an overdrawn checking account a liability.
    if (b >= 0) assets += b;
    else liabilities += -b;
  }
  return { assets, liabilities, net: assets - liabilities };
}

/** Last day of a YYYY-MM month as YYYY-MM-DD. */
export function monthEnd(month: string): string {
  return prevDay(`${addMonths(month, 1)}-01`);
}

function prevDay(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function netWorthSeries(state: Pick<AppState, 'accounts' | 'transactions'>, months: string[]) {
  return months.map((m) => ({ month: m, ...netWorth(state.accounts, state.transactions, monthEnd(m)) }));
}

export interface MonthFlow {
  month: string;
  income: number;
  expense: number;
  net: number;
}

/** Income and spending per month. Transfers are excluded — they move money, they don't earn or spend it. */
export function cashFlow(txs: Transaction[], months: string[]): MonthFlow[] {
  const map = new Map(months.map((m) => [m, { month: m, income: 0, expense: 0, net: 0 }]));
  for (const tx of txs) {
    const row = map.get(monthKey(tx.date));
    if (!row) continue;
    if (tx.type === 'income') row.income += tx.amount;
    else if (tx.type === 'expense') row.expense += tx.amount;
  }
  for (const row of map.values()) row.net = row.income - row.expense;
  return [...map.values()];
}

/** Expense totals by category for one month, largest first. */
export function spendingByCategory(txs: Transaction[], month: string): { category: string; amount: number }[] {
  const totals = new Map<string, number>();
  for (const tx of txs) {
    if (tx.type !== 'expense' || monthKey(tx.date) !== month) continue;
    totals.set(tx.category, (totals.get(tx.category) ?? 0) + tx.amount);
  }
  return [...totals.entries()].map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount);
}

/** Share of income kept (0..1, can be negative). null when there's no income. */
export function savingsRate(flow: Pick<MonthFlow, 'income' | 'expense'>): number | null {
  if (flow.income <= 0) return null;
  return (flow.income - flow.expense) / flow.income;
}

export type BudgetStatus = 'good' | 'warning' | 'critical';

export interface BudgetProgress {
  budget: Budget;
  spent: number;
  remaining: number;
  ratio: number;
  status: BudgetStatus;
}

export function budgetProgress(budgets: Budget[], txs: Transaction[], month: string): BudgetProgress[] {
  const spent = new Map(spendingByCategory(txs, month).map((r) => [r.category, r.amount]));
  return budgets.map((budget) => {
    const s = spent.get(budget.category) ?? 0;
    const ratio = budget.limit > 0 ? s / budget.limit : s > 0 ? Infinity : 0;
    const status: BudgetStatus = ratio > 1 ? 'critical' : ratio >= 0.8 ? 'warning' : 'good';
    return { budget, spent: s, remaining: budget.limit - s, ratio, status };
  });
}

export interface GoalProgress {
  goal: Goal;
  ratio: number;
  remaining: number;
  monthsLeft: number | null;
  /** cents per month needed to hit the deadline; null if no deadline or already done */
  monthlyNeeded: number | null;
  overdue: boolean;
}

export function goalProgress(goal: Goal, nowMonth = currentMonth()): GoalProgress {
  const remaining = Math.max(0, goal.target - goal.saved);
  const ratio = goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 1;
  if (!goal.deadline) return { goal, ratio, remaining, monthsLeft: null, monthlyNeeded: null, overdue: false };
  const monthsLeft = monthsBetween(nowMonth, monthKey(goal.deadline));
  const overdue = monthsLeft < 0 && remaining > 0;
  const monthlyNeeded = remaining === 0 ? null : Math.ceil(remaining / Math.max(1, monthsLeft + 1));
  return { goal, ratio, remaining, monthsLeft, monthlyNeeded, overdue };
}
