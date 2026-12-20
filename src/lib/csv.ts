import { Transaction, TxType } from '../types';
import { isValidISODate } from './dates';
import { uid } from './id';
import { toCents } from './money';

/** RFC-4180-ish CSV parser: quoted fields, escaped quotes, CRLF. */
export function parseCSV(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') {
      row.push(field);
      field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += c;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/** Accepts YYYY-MM-DD, MM/DD/YYYY, M/D/YY. */
export function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  if (isValidISODate(s)) return s;
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
  if (!m) return null;
  const year = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const iso = `${year}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
  return isValidISODate(iso) ? iso : null;
}

export interface CsvImportResult {
  transactions: Transaction[];
  errors: string[];
}

const find = (headers: string[], names: string[]) => headers.findIndex((h) => names.includes(h));

/**
 * Import bank-style CSV. Needs a header row with at least date, description and amount
 * (or separate debit/credit columns). Negative amounts are expenses, positive are income,
 * unless a `type` column says otherwise.
 */
export function importTransactionsCSV(
  text: string,
  accountId: string,
  knownCategories: { income: string[]; expense: string[] },
): CsvImportResult {
  const rows = parseCSV(text);
  const errors: string[] = [];
  if (rows.length < 2) return { transactions: [], errors: ['The file has no data rows.'] };

  const headers = rows[0].map((h) => h.trim().toLowerCase());
  const iDate = find(headers, ['date', 'transaction date', 'posted date', 'posting date']);
  const iDesc = find(headers, ['description', 'payee', 'name', 'memo', 'details']);
  const iAmount = find(headers, ['amount', 'value']);
  const iDebit = find(headers, ['debit', 'withdrawal', 'withdrawals']);
  const iCredit = find(headers, ['credit', 'deposit', 'deposits']);
  const iCat = find(headers, ['category']);
  const iType = find(headers, ['type']);

  if (iDate < 0 || iDesc < 0 || (iAmount < 0 && iDebit < 0 && iCredit < 0)) {
    return {
      transactions: [],
      errors: ['Header row must include "date", "description" and "amount" (or "debit"/"credit") columns.'],
    };
  }

  const transactions: Transaction[] = [];
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const date = normalizeDate(r[iDate] ?? '');
    if (!date) return void errors.push(`Line ${line}: invalid date "${r[iDate] ?? ''}".`);

    let signed: number | null;
    if (iAmount >= 0) signed = toCents(r[iAmount] ?? '');
    else {
      const debit = iDebit >= 0 && r[iDebit]?.trim() ? toCents(r[iDebit]) : 0;
      const credit = iCredit >= 0 && r[iCredit]?.trim() ? toCents(r[iCredit]) : 0;
      signed = debit === null || credit === null ? null : (credit ?? 0) - Math.abs(debit ?? 0);
    }
    if (signed === null || signed === 0) return void errors.push(`Line ${line}: invalid amount.`);

    const rawType = iType >= 0 ? (r[iType] ?? '').trim().toLowerCase() : '';
    const type: TxType = rawType === 'income' || rawType === 'expense' ? rawType : signed > 0 ? 'income' : 'expense';

    const rawCat = iCat >= 0 ? (r[iCat] ?? '').trim() : '';
    const list = knownCategories[type as 'income' | 'expense'];
    const category = list.find((c) => c.toLowerCase() === rawCat.toLowerCase()) ?? (type === 'income' ? 'Other income' : 'Other');

    transactions.push({
      id: uid(),
      date,
      description: (r[iDesc] ?? '').trim() || '(no description)',
      amount: Math.abs(signed),
      type,
      category,
      accountId,
    });
  });
  return { transactions, errors };
}

function esc(v: string | number): string {
  const s = String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function exportTransactionsCSV(txs: Transaction[], accountName: (id: string) => string): string {
  const header = ['date', 'description', 'amount', 'type', 'category', 'account', 'to account', 'notes'];
  const lines = txs.map((t) =>
    [
      t.date,
      t.description,
      ((t.type === 'expense' ? -t.amount : t.amount) / 100).toFixed(2),
      t.type,
      t.category,
      accountName(t.accountId),
      t.toAccountId ? accountName(t.toAccountId) : '',
      t.notes ?? '',
    ]
      .map(esc)
      .join(','),
  );
  return [header.join(','), ...lines].join('\n');
}
