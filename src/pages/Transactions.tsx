import { ChangeEvent, useMemo, useState } from 'react';
import { TxForm } from '../components/TxForm';
import { Empty, Field, Modal, PageHeader } from '../components/ui';
import { exportTransactionsCSV, importTransactionsCSV } from '../lib/csv';
import { formatDate, monthKey, monthLabel, todayISO } from '../lib/dates';
import { download } from '../lib/download';
import { useMoney } from '../lib/useMoney';
import { useStore } from '../store';
import { Transaction, TxType } from '../types';

const PAGE = 50;

export function Transactions() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const [editing, setEditing] = useState<Transaction | 'new' | null>(null);
  const [importing, setImporting] = useState(false);
  const [q, setQ] = useState('');
  const [month, setMonth] = useState('all');
  const [account, setAccount] = useState('all');
  const [category, setCategory] = useState('all');
  const [type, setType] = useState<'all' | TxType>('all');
  const [limit, setLimit] = useState(PAGE);

  const accountName = (id?: string) => state.accounts.find((a) => a.id === id)?.name ?? '—';
  const months = useMemo(() => [...new Set(state.transactions.map((t) => monthKey(t.date)))].sort().reverse(), [state.transactions]);
  const allCats = useMemo(() => [...new Set(state.transactions.map((t) => t.category))].sort(), [state.transactions]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return state.transactions.filter(
      (t) =>
        (month === 'all' || monthKey(t.date) === month) &&
        (account === 'all' || t.accountId === account || t.toAccountId === account) &&
        (category === 'all' || t.category === category) &&
        (type === 'all' || t.type === type) &&
        (!needle || t.description.toLowerCase().includes(needle) || t.notes?.toLowerCase().includes(needle) || t.category.toLowerCase().includes(needle)),
    );
  }, [state.transactions, q, month, account, category, type]);

  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of filtered) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
    }
    return { income, expense };
  }, [filtered]);

  const resetLimit = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setLimit(PAGE);
  };

  return (
    <>
      <PageHeader
        title="Transactions"
        subtitle={`${state.transactions.length} recorded`}
        actions={
          <>
            <button className="btn" onClick={() => setImporting(true)} disabled={!state.accounts.length}>Import CSV</button>
            <button
              className="btn"
              disabled={!filtered.length}
              onClick={() => download(`ledgerly-transactions-${todayISO()}.csv`, exportTransactionsCSV(filtered, accountName), 'text/csv')}
            >
              Export
            </button>
            <button className="btn primary" onClick={() => setEditing('new')}>+ Add transaction</button>
          </>
        }
      />

      <div className="filters card">
        <input className="search" type="search" placeholder="Search description, notes, category…" value={q} onChange={(e) => resetLimit(setQ)(e.target.value)} aria-label="Search transactions" />
        <select value={month} onChange={(e) => resetLimit(setMonth)(e.target.value)} aria-label="Month">
          <option value="all">All months</option>
          {months.map((m) => <option key={m} value={m}>{monthLabel(m, 'long')}</option>)}
        </select>
        <select value={type} onChange={(e) => resetLimit(setType)(e.target.value as 'all' | TxType)} aria-label="Type">
          <option value="all">All types</option>
          <option value="income">Income</option>
          <option value="expense">Expenses</option>
          <option value="transfer">Transfers</option>
        </select>
        <select value={account} onChange={(e) => resetLimit(setAccount)(e.target.value)} aria-label="Account">
          <option value="all">All accounts</option>
          {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={category} onChange={(e) => resetLimit(setCategory)(e.target.value)} aria-label="Category">
          <option value="all">All categories</option>
          {allCats.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>

      {filtered.length > 0 && (
        <div className="summary-bar">
          <span>{filtered.length} transactions</span>
          <span>In <strong>{fmt(totals.income)}</strong></span>
          <span>Out <strong>{fmt(totals.expense)}</strong></span>
          <span>Net <strong>{fmt(totals.income - totals.expense, { sign: true })}</strong></span>
        </div>
      )}

      <div className="card flush">
        {filtered.length === 0 ? (
          <Empty
            title={state.transactions.length ? 'No matches' : 'No transactions yet'}
            action={!state.transactions.length && <button className="btn primary" onClick={() => setEditing('new')}>Add your first transaction</button>}
          >
            {state.transactions.length ? 'Try clearing a filter.' : 'Record income, expenses and transfers between accounts.'}
          </Empty>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th className="hide-sm">Date</th>
                  <th>Description</th>
                  <th className="hide-sm">Category</th>
                  <th className="hide-sm">Account</th>
                  <th className="num">Amount</th>
                  <th className="hide-sm"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, limit).map((t) => (
                  <tr
                    key={t.id}
                    className="clickable"
                    tabIndex={0}
                    aria-label={`Edit ${t.description}`}
                    onClick={() => setEditing(t)}
                    onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && setEditing(t)}
                  >
                    <td className="nowrap hide-sm">{formatDate(t.date)}</td>
                    <td>
                      <div className="tx-desc">
                        {t.description}
                        {t.recurringId && <span className="recur-mark" title="Recorded by a recurring schedule" aria-label="recurring">↻</span>}
                      </div>
                      <div className="small muted show-sm">{formatDate(t.date)} · {t.category}</div>
                      {t.notes && <div className="small muted">{t.notes}</div>}
                    </td>
                    <td className="hide-sm"><span className="chip">{t.category}</span></td>
                    <td className="hide-sm small">
                      {accountName(t.accountId)}
                      {t.type === 'transfer' && <> → {accountName(t.toAccountId)}</>}
                    </td>
                    <td className={`num amount ${t.type}`}>
                      {t.type === 'income' ? '+' : t.type === 'expense' ? '−' : '⇄ '}
                      {fmt(t.amount)}
                    </td>
                    <td className="row-actions hide-sm" onClick={(e) => e.stopPropagation()}>
                      <button className="icon-btn" onClick={() => setEditing(t)} aria-label={`Edit ${t.description}`}>✎</button>
                      <button
                        className="icon-btn danger"
                        aria-label={`Delete ${t.description}`}
                        onClick={() => confirm(`Delete "${t.description}"?`) && dispatch({ type: 'deleteTx', id: t.id })}
                      >
                        🗑
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length > limit && (
              <div className="center pad">
                <button className="btn" onClick={() => setLimit(limit + PAGE)}>Show more ({filtered.length - limit} remaining)</button>
              </div>
            )}
          </div>
        )}
      </div>

      {editing && (
        <Modal title={editing === 'new' ? 'New transaction' : 'Edit transaction'} onClose={() => setEditing(null)}>
          <TxForm initial={editing === 'new' ? undefined : editing} onDone={() => setEditing(null)} />
        </Modal>
      )}
      {importing && <ImportModal onClose={() => setImporting(false)} />}
    </>
  );
}

function ImportModal({ onClose }: { onClose: () => void }) {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const [accountId, setAccountId] = useState(state.accounts[0]?.id ?? '');
  const [result, setResult] = useState<ReturnType<typeof importTransactionsCSV> | null>(null);

  async function onFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setResult(importTransactionsCSV(await file.text(), accountId, state.categories));
  }

  return (
    <Modal title="Import transactions from CSV" onClose={onClose}>
      <div className="form">
        <p className="small muted">
          Export a CSV from your bank. It needs a header row with <code>date</code>, <code>description</code> and <code>amount</code> (negative = spending),
          or separate <code>debit</code>/<code>credit</code> columns. Optional: <code>category</code>, <code>type</code>.
        </p>
        <Field label="Import into account">
          <select value={accountId} onChange={(e) => { setAccountId(e.target.value); setResult(null); }}>
            {state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </Field>
        <Field label="CSV file">
          <input type="file" accept=".csv,text/csv" onChange={onFile} />
        </Field>
        {result && (
          <div className="import-result">
            <p><strong>{result.transactions.length}</strong> transactions ready to import.</p>
            {result.transactions.length > 0 && (
              <ul className="small muted">
                {result.transactions.slice(0, 3).map((t) => (
                  <li key={t.id}>{t.date} · {t.description} · {t.type === 'expense' ? '−' : '+'}{fmt(t.amount)} · {t.category}</li>
                ))}
                {result.transactions.length > 3 && <li>…and {result.transactions.length - 3} more</li>}
              </ul>
            )}
            {result.errors.length > 0 && (
              <details className="error">
                <summary>{result.errors.length} rows skipped</summary>
                <ul className="small">{result.errors.slice(0, 20).map((e) => <li key={e}>{e}</li>)}</ul>
              </details>
            )}
          </div>
        )}
        <div className="form-actions">
          <button className="btn" onClick={onClose}>Cancel</button>
          <button
            className="btn primary"
            disabled={!result?.transactions.length}
            onClick={() => {
              dispatch({ type: 'addTxs', txs: result!.transactions });
              onClose();
            }}
          >
            Import
          </button>
        </div>
      </div>
    </Modal>
  );
}
