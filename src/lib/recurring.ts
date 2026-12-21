import { Frequency, RecurringRule, Transaction } from '../types';

const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

const MONTH_STEP: Partial<Record<Frequency, number>> = { monthly: 1, quarterly: 3, yearly: 12 };
const DAY_STEP: Partial<Record<Frequency, number>> = { weekly: 7, biweekly: 14 };

/** How many times a frequency occurs per month on average — used for "monthly cost". */
export const PER_MONTH: Record<Frequency, number> = { weekly: 52 / 12, biweekly: 26 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };

/**
 * The n-th occurrence (0-based) of a schedule. Computed from the start date each time,
 * so a monthly rule on the 31st lands on Feb 28/29 and returns to the 31st in March.
 */
export function occurrence(startDate: string, frequency: Frequency, n: number): string {
  const [y, m, d] = startDate.split('-').map(Number);
  const days = DAY_STEP[frequency];
  if (days) {
    const dt = new Date(Date.UTC(y, m - 1, d + n * days));
    return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }
  const idx = y * 12 + (m - 1) + n * MONTH_STEP[frequency]!;
  const ny = Math.floor(idx / 12);
  const nm = (idx % 12) + 1;
  return iso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** Occurrences strictly after `after` (or from the start) and on or before `until`, capped at `limit`. */
export function occurrencesBetween(rule: Pick<RecurringRule, 'startDate' | 'frequency' | 'endDate'>, after: string | undefined, until: string, limit = 1000): string[] {
  const out: string[] = [];
  const stop = rule.endDate && rule.endDate < until ? rule.endDate : until;
  for (let n = 0; out.length < limit; n++) {
    const date = occurrence(rule.startDate, rule.frequency, n);
    if (date > stop) break;
    if (!after || date > after) out.push(date);
    if (n > 100000) break; // safety net against malformed input
  }
  return out;
}

/** The next pending occurrence of a rule, or null if it has ended. */
export function nextOccurrence(rule: RecurringRule): string | null {
  const after = rule.lastPosted;
  for (let n = 0; n < 100000; n++) {
    const date = occurrence(rule.startDate, rule.frequency, n);
    if (rule.endDate && date > rule.endDate) return null;
    if (!after || date > after) return date;
  }
  return null;
}

/**
 * The transaction for one occurrence of a rule. Its id is derived from the rule and the occurrence,
 * so two synced devices that both post the same bill produce the same transaction, not a duplicate.
 */
export function txFromRule(rule: RecurringRule, date: string, occurrenceDate = date): Transaction {
  return {
    id: `rec:${rule.id}:${occurrenceDate}`,
    date,
    description: rule.description,
    amount: rule.amount,
    type: rule.type,
    category: rule.category,
    accountId: rule.accountId,
    toAccountId: rule.type === 'transfer' ? rule.toAccountId : undefined,
    notes: rule.notes,
    recurringId: rule.id,
  };
}

/**
 * Post every occurrence that has come due by `today`. Returns the new transactions and the
 * updated rules; rules that had nothing due are returned unchanged (same object).
 */
export function collectDue(rules: RecurringRule[], today: string): { txs: Transaction[]; rules: RecurringRule[] } {
  const txs: Transaction[] = [];
  const next = rules.map((rule) => {
    if (!rule.active) return rule;
    const dates = occurrencesBetween(rule, rule.lastPosted, today);
    if (!dates.length) return rule;
    for (const d of dates) txs.push(txFromRule(rule, d));
    return { ...rule, lastPosted: dates[dates.length - 1] };
  });
  return { txs, rules: next };
}

export interface Upcoming {
  rule: RecurringRule;
  date: string;
}

/** Pending occurrences of active rules up to `until`, soonest first. */
export function upcoming(rules: RecurringRule[], until: string, perRule = 5): Upcoming[] {
  return rules
    .filter((r) => r.active)
    .flatMap((rule) => occurrencesBetween(rule, rule.lastPosted, until, perRule).map((date) => ({ rule, date })))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Day before an ISO date — a rule created "from today, no backfill" has lastPosted = yesterday. */
export function dayBefore(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

export function addDays(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return iso(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}
