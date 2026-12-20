import { describe, expect, it } from 'vitest';
import { emptyState, reducer, sanitizeState } from '../store';
import { RecurringRule } from '../types';
import { todayISO } from './dates';
import { buildDemoState } from './demo';
import { collectDue, nextOccurrence, occurrence, occurrencesBetween, upcoming } from './recurring';

const rule = (p: Partial<RecurringRule> = {}): RecurringRule => ({
  id: 'r1',
  description: 'Rent',
  amount: 150000,
  type: 'expense',
  category: 'Housing',
  accountId: 'a',
  frequency: 'monthly',
  startDate: '2026-01-31',
  active: true,
  ...p,
});

describe('occurrence dates', () => {
  it('clamps month-end days and returns to the anchor day', () => {
    expect([0, 1, 2, 3].map((n) => occurrence('2026-01-31', 'monthly', n))).toEqual(['2026-01-31', '2026-02-28', '2026-03-31', '2026-04-30']);
    expect(occurrence('2024-01-31', 'monthly', 1)).toBe('2024-02-29');
  });
  it('handles weekly, biweekly, quarterly and yearly', () => {
    expect(occurrence('2026-12-28', 'weekly', 1)).toBe('2027-01-04');
    expect(occurrence('2026-03-01', 'biweekly', 2)).toBe('2026-03-29');
    expect(occurrence('2026-11-15', 'quarterly', 1)).toBe('2027-02-15');
    expect(occurrence('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
    expect(occurrence('2024-02-29', 'yearly', 4)).toBe('2028-02-29');
  });
  it('respects lastPosted and endDate', () => {
    const r = rule({ startDate: '2026-01-10', endDate: '2026-04-10' });
    expect(occurrencesBetween(r, '2026-01-10', '2026-12-31')).toEqual(['2026-02-10', '2026-03-10', '2026-04-10']);
    expect(nextOccurrence({ ...r, lastPosted: '2026-04-10' })).toBeNull();
  });
});

describe('collectDue', () => {
  it('posts every missed occurrence once and advances lastPosted', () => {
    const r = rule({ startDate: '2026-01-05', lastPosted: '2026-01-05' });
    const first = collectDue([r], '2026-03-20');
    expect(first.txs.map((t) => t.date)).toEqual(['2026-02-05', '2026-03-05']);
    expect(first.txs[0]).toMatchObject({ amount: 150000, type: 'expense', recurringId: 'r1' });
    expect(first.rules[0].lastPosted).toBe('2026-03-05');
    // Running again on the same day posts nothing and keeps the same rule object.
    const second = collectDue(first.rules, '2026-03-20');
    expect(second.txs).toHaveLength(0);
    expect(second.rules[0]).toBe(first.rules[0]);
  });
  it('ignores paused rules', () => {
    expect(collectDue([rule({ active: false })], '2026-12-31').txs).toHaveLength(0);
  });
  it('lists upcoming occurrences soonest first', () => {
    const list = upcoming(
      [rule({ id: 'a', startDate: '2026-03-20', lastPosted: '2026-03-20' }), rule({ id: 'b', startDate: '2026-03-01', frequency: 'weekly', lastPosted: '2026-03-15' })],
      '2026-04-05',
    );
    expect(list.map((u) => `${u.rule.id}:${u.date}`)).toEqual(['b:2026-03-22', 'b:2026-03-29', 'b:2026-04-05']);
  });
});

describe('recurring store actions', () => {
  const base = () => reducer(emptyState(), { type: 'upsertRule', rule: rule({ startDate: '2026-01-05', lastPosted: '2026-02-05' }) });

  it('runRecurring is idempotent', () => {
    const s1 = reducer(base(), { type: 'runRecurring', today: '2026-04-06' });
    expect(s1.transactions.map((t) => t.date)).toEqual(['2026-04-05', '2026-03-05']);
    expect(reducer(s1, { type: 'runRecurring', today: '2026-04-06' })).toBe(s1);
  });

  it('record-now posts today and is not posted again when due', () => {
    let s = reducer(base(), { type: 'postNow', id: 'r1', today: '2026-03-01' });
    expect(s.transactions).toHaveLength(1);
    expect(s.transactions[0].date).toBe('2026-03-01');
    s = reducer(s, { type: 'runRecurring', today: '2026-03-10' });
    expect(s.transactions).toHaveLength(1);
  });

  it('skip-next skips exactly one occurrence', () => {
    let s = reducer(base(), { type: 'skipNext', id: 'r1' });
    s = reducer(s, { type: 'runRecurring', today: '2026-04-10' });
    expect(s.transactions.map((t) => t.date)).toEqual(['2026-04-05']);
  });

  it('resuming does not back-post what was missed while paused', () => {
    let s = reducer(base(), { type: 'setRuleActive', id: 'r1', active: false, today: '2026-02-10' });
    s = reducer(s, { type: 'runRecurring', today: '2026-06-01' });
    expect(s.transactions).toHaveLength(0);
    s = reducer(s, { type: 'setRuleActive', id: 'r1', active: true, today: '2026-06-01' });
    s = reducer(s, { type: 'runRecurring', today: '2026-07-06' });
    expect(s.transactions.map((t) => t.date)).toEqual(['2026-07-05', '2026-06-05']);
  });

  it('deleting a rule keeps its posted transactions', () => {
    let s = reducer(base(), { type: 'runRecurring', today: '2026-03-06' });
    s = reducer(s, { type: 'deleteRule', id: 'r1' });
    expect(s.recurring).toHaveLength(0);
    expect(s.transactions).toHaveLength(1);
    expect(s.transactions[0].recurringId).toBeUndefined();
  });

  it('deleting an account removes its rules', () => {
    let s = reducer(base(), { type: 'upsertAccount', account: { id: 'a', name: 'A', type: 'checking', openingBalance: 0 } });
    s = reducer(s, { type: 'deleteAccount', id: 'a' });
    expect(s.recurring).toHaveLength(0);
  });

  it('loads older backups without a recurring field', () => {
    expect(sanitizeState({ version: 1 }).recurring).toEqual([]);
  });

  it('demo data has nothing left to post', () => {
    const demo = buildDemoState();
    const today = todayISO();
    expect(demo.recurring.length).toBeGreaterThan(0);
    expect(reducer(demo, { type: 'runRecurring', today })).toBe(demo);
  });
});
