import { describe, expect, it } from 'vitest';
import { Account, Transaction } from '../types';
import { importTransactionsCSV, parseCSV } from './csv';
import { addMonths, lastMonths } from './dates';
import { accountBalances, budgetProgress, cashFlow, goalProgress, monthEnd, netWorth, savingsRate, spendingByCategory } from './finance';
import { toCents } from './money';
import { reducer, emptyState, sanitizeState } from '../store';

const acc = (id: string, type: Account['type'], openingBalance: number): Account => ({ id, name: id, type, openingBalance });
const tx = (p: Partial<Transaction> & Pick<Transaction, 'type' | 'amount' | 'accountId'>): Transaction => ({
  id: Math.random().toString(),
  date: '2026-03-10',
  description: 'x',
  category: 'Other',
  ...p,
});

describe('toCents', () => {
  it('parses common formats', () => {
    expect(toCents('12')).toBe(1200);
    expect(toCents('1,234.56')).toBe(123456);
    expect(toCents('$0.1')).toBe(10);
    expect(toCents('-3.5')).toBe(-350);
    expect(toCents('(4.25)')).toBe(-425);
    expect(toCents('1.005')).toBe(101);
    expect(toCents('abc')).toBeNull();
    expect(toCents('')).toBeNull();
  });
});

describe('dates', () => {
  it('adds months across years', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2025-12', 1)).toBe('2026-01');
    expect(lastMonths('2026-02', 3)).toEqual(['2025-12', '2026-01', '2026-02']);
    expect(monthEnd('2024-02')).toBe('2024-02-29');
    expect(monthEnd('2026-12')).toBe('2026-12-31');
  });
});

describe('balances & net worth', () => {
  const accounts = [acc('chk', 'checking', 100000), acc('card', 'credit', -20000), acc('sav', 'savings', 0)];
  const txs = [
    tx({ type: 'income', amount: 50000, accountId: 'chk' }),
    tx({ type: 'expense', amount: 5000, accountId: 'card' }),
    tx({ type: 'transfer', amount: 25000, accountId: 'chk', toAccountId: 'card', date: '2026-03-20' }),
    tx({ type: 'transfer', amount: 10000, accountId: 'chk', toAccountId: 'sav', date: '2026-04-02' }),
  ];

  it('applies income, expenses and transfers', () => {
    const b = accountBalances(accounts, txs);
    expect(b.get('chk')).toBe(100000 + 50000 - 25000 - 10000);
    expect(b.get('card')).toBe(-20000 - 5000 + 25000);
    expect(b.get('sav')).toBe(10000);
  });

  it('transfers do not change net worth', () => {
    const before = netWorth(accounts, txs.slice(0, 2)).net;
    expect(netWorth(accounts, txs).net).toBe(before);
    expect(before).toBe(100000 - 20000 + 50000 - 5000);
  });

  it('respects asOf date', () => {
    expect(accountBalances(accounts, txs, '2026-03-31').get('sav')).toBe(0);
  });

  it('splits assets and liabilities', () => {
    const nw = netWorth(accounts, txs.slice(0, 2));
    expect(nw.liabilities).toBe(25000);
    expect(nw.assets).toBe(150000);
  });
});

describe('cash flow, categories, budgets', () => {
  const txs = [
    tx({ type: 'income', amount: 400000, accountId: 'a' }),
    tx({ type: 'expense', amount: 30000, accountId: 'a', category: 'Groceries' }),
    tx({ type: 'expense', amount: 12000, accountId: 'a', category: 'Groceries' }),
    tx({ type: 'expense', amount: 9000, accountId: 'a', category: 'Dining out' }),
    tx({ type: 'transfer', amount: 99999, accountId: 'a', toAccountId: 'b' }),
    tx({ type: 'expense', amount: 1, accountId: 'a', date: '2026-02-28' }),
  ];

  it('excludes transfers from cash flow', () => {
    const [mar] = cashFlow(txs, ['2026-03']);
    expect(mar).toEqual({ month: '2026-03', income: 400000, expense: 51000, net: 349000 });
    expect(savingsRate(mar)).toBeCloseTo(0.8725);
    expect(savingsRate({ income: 0, expense: 5 })).toBeNull();
  });

  it('ranks spending by category', () => {
    expect(spendingByCategory(txs, '2026-03')).toEqual([
      { category: 'Groceries', amount: 42000 },
      { category: 'Dining out', amount: 9000 },
    ]);
  });

  it('flags budget status', () => {
    const p = budgetProgress(
      [
        { id: '1', category: 'Groceries', limit: 40000 },
        { id: '2', category: 'Dining out', limit: 10000 },
        { id: '3', category: 'Travel', limit: 10000 },
      ],
      txs,
      '2026-03',
    );
    expect(p.map((x) => x.status)).toEqual(['critical', 'warning', 'good']);
    expect(p[0].remaining).toBe(-2000);
  });
});

describe('goals', () => {
  it('computes monthly contribution needed', () => {
    const g = goalProgress({ id: 'g', name: 'g', target: 120000, saved: 20000, deadline: '2026-12-15' }, '2026-03');
    // 9 months away -> Mar..Dec inclusive = 10 contributions
    expect(g.monthlyNeeded).toBe(10000);
    expect(g.ratio).toBeCloseTo(1 / 6);
  });
  it('marks overdue goals', () => {
    expect(goalProgress({ id: 'g', name: 'g', target: 100, saved: 0, deadline: '2025-01-01' }, '2026-03').overdue).toBe(true);
  });
});

describe('CSV import', () => {
  it('parses quoted fields', () => {
    expect(parseCSV('a,"b,c","d ""e"""\r\n1,2,3\n')).toEqual([
      ['a', 'b,c', 'd "e"'],
      ['1', '2', '3'],
    ]);
  });

  it('imports signed amounts and maps categories', () => {
    const csv = 'Date,Description,Amount,Category\n03/05/2026,Coffee,-4.50,dining out\n2026-03-06,Paycheck,"2,000.00",\nbad,row,1,\n';
    const r = importTransactionsCSV(csv, 'acct', { income: ['Salary', 'Other income'], expense: ['Dining out', 'Other'] });
    expect(r.transactions).toHaveLength(2);
    expect(r.transactions[0]).toMatchObject({ date: '2026-03-05', amount: 450, type: 'expense', category: 'Dining out' });
    expect(r.transactions[1]).toMatchObject({ amount: 200000, type: 'income', category: 'Other income' });
    expect(r.errors).toHaveLength(1);
  });

  it('supports debit/credit columns', () => {
    const r = importTransactionsCSV('date,payee,debit,credit\n2026-01-02,Rent,1500,\n2026-01-03,Refund,,20', 'a', { income: [], expense: [] });
    expect(r.transactions.map((t) => [t.type, t.amount])).toEqual([
      ['expense', 150000],
      ['income', 2000],
    ]);
  });

  it('rejects files without required headers', () => {
    expect(importTransactionsCSV('foo,bar\n1,2', 'a', { income: [], expense: [] }).errors[0]).toMatch(/Header/);
  });
});

describe('store', () => {
  it('deleting an account removes its transactions', () => {
    let s = reducer(emptyState(), { type: 'upsertAccount', account: acc('a', 'checking', 0) });
    s = reducer(s, { type: 'upsertAccount', account: acc('b', 'savings', 0) });
    s = reducer(s, { type: 'addTxs', txs: [tx({ type: 'transfer', amount: 1, accountId: 'b', toAccountId: 'a' }), tx({ type: 'income', amount: 1, accountId: 'b' })] });
    s = reducer(s, { type: 'deleteAccount', id: 'a' });
    expect(s.transactions).toHaveLength(1);
  });

  it('rejects bad backups', () => {
    expect(() => sanitizeState({ foo: 1 })).toThrow();
    expect(sanitizeState({ version: 1, transactions: [{ bad: true }] }).transactions).toEqual([]);
  });
});
