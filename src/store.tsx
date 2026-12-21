import { createContext, ReactNode, useContext, useEffect, useMemo, useReducer } from 'react';
import { todayISO } from './lib/dates';
import { mergeStates, sameData, trackChanges } from './lib/merge';
import { collectDue, dayBefore, nextOccurrence, txFromRule } from './lib/recurring';
import { Account, AppState, Budget, DEFAULT_CATEGORIES, Goal, RecurringRule, Settings, Transaction, TxType } from './types';

const STORAGE_KEY = 'ledgerly:v1';

export function emptyState(): AppState {
  return {
    version: 1,
    accounts: [],
    transactions: [],
    budgets: [],
    goals: [],
    recurring: [],
    categories: structuredClone(DEFAULT_CATEGORIES),
    settings: { currency: 'USD', theme: 'system' },
    deleted: {},
  };
}

/** Validate and fill in an untrusted state object (from storage or a backup file). Throws on garbage. */
export function sanitizeState(raw: unknown): AppState {
  if (!raw || typeof raw !== 'object') throw new Error('Not a Ledgerly backup.');
  const r = raw as Partial<AppState>;
  if (r.version !== 1) throw new Error('Unsupported backup version.');
  const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
  const base = emptyState();
  return {
    version: 1,
    accounts: arr<Account>(r.accounts).filter((a) => a && typeof a.id === 'string' && Number.isFinite(a.openingBalance)),
    transactions: arr<Transaction>(r.transactions).filter(
      (t) => t && typeof t.id === 'string' && typeof t.date === 'string' && Number.isFinite(t.amount) && ['income', 'expense', 'transfer'].includes(t.type),
    ),
    budgets: arr<Budget>(r.budgets).filter((b) => b && Number.isFinite(b.limit)),
    goals: arr<Goal>(r.goals).filter((g) => g && Number.isFinite(g.target) && Number.isFinite(g.saved)),
    // Older backups have no `recurring` field — they load with none.
    recurring: arr<RecurringRule>(r.recurring).filter(
      (x) => x && typeof x.id === 'string' && typeof x.startDate === 'string' && Number.isFinite(x.amount) && ['weekly', 'biweekly', 'monthly', 'quarterly', 'yearly'].includes(x.frequency),
    ),
    categories: {
      income: arr<string>(r.categories?.income).length ? arr<string>(r.categories?.income) : base.categories.income,
      expense: arr<string>(r.categories?.expense).length ? arr<string>(r.categories?.expense) : base.categories.expense,
    },
    settings: { ...base.settings, ...(r.settings ?? {}) },
    prefsUpdatedAt: Number.isFinite(r.prefsUpdatedAt) ? r.prefsUpdatedAt : undefined,
    deleted:
      r.deleted && typeof r.deleted === 'object'
        ? Object.fromEntries(Object.entries(r.deleted).filter(([, t]) => Number.isFinite(t)))
        : {},
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? sanitizeState(JSON.parse(raw)) : emptyState();
  } catch {
    return emptyState();
  }
}

export type Action =
  | { type: 'replace'; state: AppState }
  /** merge in a copy from another device (cloud sync); not itself tracked as a local change */
  | { type: 'applyRemote'; state: AppState }
  | { type: 'upsertAccount'; account: Account }
  | { type: 'deleteAccount'; id: string }
  | { type: 'upsertTx'; tx: Transaction }
  | { type: 'addTxs'; txs: Transaction[] }
  | { type: 'deleteTx'; id: string }
  | { type: 'upsertBudget'; budget: Budget }
  | { type: 'deleteBudget'; id: string }
  | { type: 'upsertGoal'; goal: Goal }
  | { type: 'deleteGoal'; id: string }
  | { type: 'settings'; settings: Partial<Settings> }
  | { type: 'upsertRule'; rule: RecurringRule }
  | { type: 'deleteRule'; id: string }
  | { type: 'runRecurring'; today: string }
  | { type: 'postNow'; id: string; today: string }
  | { type: 'skipNext'; id: string }
  | { type: 'setRuleActive'; id: string; active: boolean; today: string }
  | { type: 'addCategory'; kind: Exclude<TxType, 'transfer'>; name: string }
  | { type: 'removeCategory'; kind: Exclude<TxType, 'transfer'>; name: string };

function upsert<T extends { id: string }>(list: T[], item: T): T[] {
  const i = list.findIndex((x) => x.id === item.id);
  if (i < 0) return [...list, item];
  const copy = list.slice();
  copy[i] = item;
  return copy;
}

const byDateDesc = (a: Transaction, b: Transaction) => b.date.localeCompare(a.date);

/**
 * Every local change is stamped (updatedAt / deletion records) by trackChanges, so it can be merged
 * with other devices. Data arriving from another device is merged, not stamped.
 */
export function reducer(state: AppState, action: Action): AppState {
  if (action.type === 'applyRemote') {
    const merged = mergeStates(state, action.state);
    return sameData(merged, state) ? state : merged;
  }
  return trackChanges(state, baseReducer(state, action), Date.now());
}

const notIn = (txs: Transaction[]) => {
  const ids = new Set(txs.map((t) => t.id));
  return (t: Transaction) => !ids.has(t.id);
};

function baseReducer(state: AppState, action: Exclude<Action, { type: 'applyRemote' }>): AppState {
  switch (action.type) {
    case 'replace':
      return action.state;
    case 'upsertAccount':
      return { ...state, accounts: upsert(state.accounts, action.account) };
    case 'deleteAccount':
      // Removing an account removes its transactions too, so balances never reference a missing account.
      return {
        ...state,
        accounts: state.accounts.filter((a) => a.id !== action.id),
        transactions: state.transactions.filter((t) => t.accountId !== action.id && t.toAccountId !== action.id),
        recurring: state.recurring.filter((r) => r.accountId !== action.id && r.toAccountId !== action.id),
      };
    case 'upsertTx':
      return { ...state, transactions: upsert(state.transactions, action.tx).sort(byDateDesc) };
    case 'addTxs':
      return { ...state, transactions: [...state.transactions, ...action.txs.filter(notIn(state.transactions))].sort(byDateDesc) };
    case 'deleteTx':
      return { ...state, transactions: state.transactions.filter((t) => t.id !== action.id) };
    case 'upsertBudget':
      return { ...state, budgets: upsert(state.budgets, action.budget) };
    case 'deleteBudget':
      return { ...state, budgets: state.budgets.filter((b) => b.id !== action.id) };
    case 'upsertGoal':
      return { ...state, goals: upsert(state.goals, action.goal) };
    case 'deleteGoal':
      return { ...state, goals: state.goals.filter((g) => g.id !== action.id) };
    case 'upsertRule':
      return { ...state, recurring: upsert(state.recurring, action.rule) };
    case 'deleteRule':
      // Transactions already posted stay — they happened. They just lose their link.
      return {
        ...state,
        recurring: state.recurring.filter((r) => r.id !== action.id),
        transactions: state.transactions.map((t) => (t.recurringId === action.id ? { ...t, recurringId: undefined } : t)),
      };
    case 'runRecurring': {
      const { txs, rules } = collectDue(state.recurring, action.today);
      if (!txs.length) return state; // same object: no re-render, no save loop
      // Another synced device may already have posted some of these occurrences.
      const fresh = txs.filter(notIn(state.transactions));
      return { ...state, recurring: rules, transactions: [...state.transactions, ...fresh].sort(byDateDesc) };
    }
    case 'postNow': {
      // Record the next pending occurrence early, dated today.
      const rule = state.recurring.find((r) => r.id === action.id);
      const next = rule && nextOccurrence(rule);
      if (!rule || !next) return state;
      const tx = txFromRule(rule, action.today, next);
      return {
        ...state,
        recurring: state.recurring.map((r) => (r.id === rule.id ? { ...r, lastPosted: next } : r)),
        transactions: [...state.transactions, tx].sort(byDateDesc),
      };
    }
    case 'skipNext': {
      const rule = state.recurring.find((r) => r.id === action.id);
      const next = rule && nextOccurrence(rule);
      if (!rule || !next) return state;
      return { ...state, recurring: state.recurring.map((r) => (r.id === rule.id ? { ...r, lastPosted: next } : r)) };
    }
    case 'setRuleActive':
      return {
        ...state,
        recurring: state.recurring.map((r) => {
          if (r.id !== action.id) return r;
          if (!action.active) return { ...r, active: false };
          // Resuming does not back-post what was missed while paused.
          const yesterday = dayBefore(action.today);
          return { ...r, active: true, lastPosted: !r.lastPosted || r.lastPosted < yesterday ? yesterday : r.lastPosted };
        }),
      };
    case 'settings':
      return { ...state, settings: { ...state.settings, ...action.settings } };
    case 'addCategory': {
      const name = action.name.trim();
      const list = state.categories[action.kind];
      if (!name || list.some((c) => c.toLowerCase() === name.toLowerCase())) return state;
      return { ...state, categories: { ...state.categories, [action.kind]: [...list, name] } };
    }
    case 'removeCategory':
      return {
        ...state,
        categories: { ...state.categories, [action.kind]: state.categories[action.kind].filter((c) => c !== action.name) },
      };
  }
}

const Ctx = createContext<{ state: AppState; dispatch: (a: Action) => void } | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, load);

  // Post recurring transactions that have come due: on load, whenever rules change,
  // and when the tab regains focus (the app may have stayed open past midnight).
  useEffect(() => {
    dispatch({ type: 'runRecurring', today: todayISO() });
  }, [state.recurring]);
  useEffect(() => {
    const run = () => document.visibilityState === 'visible' && dispatch({ type: 'runRecurring', today: todayISO() });
    document.addEventListener('visibilitychange', run);
    return () => document.removeEventListener('visibilitychange', run);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full or disabled — the app keeps working in memory */
    }
  }, [state]);
  const value = useMemo(() => ({ state, dispatch }), [state]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useStore outside StoreProvider');
  return ctx;
}
