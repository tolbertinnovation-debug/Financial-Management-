import { FormEvent, useMemo, useState } from 'react';
import { Empty, Field, Modal, PageHeader } from '../components/ui';
import { accountBalances, netWorth } from '../lib/finance';
import { uid } from '../lib/id';
import { centsToInput, toCents } from '../lib/money';
import { useMoney } from '../lib/useMoney';
import { useStore } from '../store';
import { Account, ACCOUNT_TYPE_LABELS, AccountType, LIABILITY_TYPES } from '../types';

export function Accounts() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const [editing, setEditing] = useState<Account | 'new' | null>(null);
  const balances = useMemo(() => accountBalances(state.accounts, state.transactions), [state.accounts, state.transactions]);
  const nw = useMemo(() => netWorth(state.accounts, state.transactions), [state.accounts, state.transactions]);
  const txCount = (id: string) => state.transactions.filter((t) => t.accountId === id || t.toAccountId === id).length;

  const groups: { title: string; accounts: Account[] }[] = [
    { title: 'Cash & savings', accounts: state.accounts.filter((a) => ['checking', 'savings', 'cash'].includes(a.type)) },
    { title: 'Investments', accounts: state.accounts.filter((a) => a.type === 'investment') },
    { title: 'Debts', accounts: state.accounts.filter((a) => LIABILITY_TYPES.includes(a.type)) },
  ].filter((g) => g.accounts.length);

  return (
    <>
      <PageHeader title="Accounts" subtitle="Balances update automatically from your transactions." actions={<button className="btn primary" onClick={() => setEditing('new')}>+ Add account</button>} />

      {state.accounts.length > 0 && (
        <section className="stats">
          <div className="stat card"><div className="stat-label">Assets</div><div className="stat-value">{fmt(nw.assets)}</div></div>
          <div className="stat card"><div className="stat-label">Liabilities</div><div className="stat-value">{fmt(nw.liabilities)}</div></div>
          <div className="stat card"><div className="stat-label">Net worth</div><div className="stat-value">{fmt(nw.net)}</div></div>
        </section>
      )}

      {state.accounts.length === 0 ? (
        <div className="card">
          <Empty title="No accounts yet" action={<button className="btn primary" onClick={() => setEditing('new')}>Add an account</button>}>
            Start with your checking account, then add savings, credit cards and loans.
          </Empty>
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.title} className="card flush account-group">
            <h2 className="card-title pad-x">{g.title}</h2>
            <ul className="account-list">
              {g.accounts.map((a) => {
                const bal = balances.get(a.id) ?? 0;
                return (
                  <li key={a.id}>
                    <div>
                      <div className="tx-desc">{a.name}</div>
                      <div className="small muted">{ACCOUNT_TYPE_LABELS[a.type]} · {txCount(a.id)} transactions</div>
                    </div>
                    <div className="row gap">
                      <span className={`amount ${bal < 0 ? 'expense' : ''}`}>{fmt(bal)}</span>
                      <a className="icon-btn" href="#/transactions" title="View transactions" aria-label={`View ${a.name} transactions`}>↗</a>
                      <button className="icon-btn" onClick={() => setEditing(a)} aria-label={`Edit ${a.name}`}>✎</button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New account' : 'Edit account'} onClose={() => setEditing(null)}>
          <AccountForm
            initial={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
            onDelete={
              editing !== 'new'
                ? () => {
                    const n = txCount(editing.id);
                    if (confirm(`Delete "${editing.name}"${n ? ` and its ${n} transactions` : ''}? This cannot be undone.`)) {
                      dispatch({ type: 'deleteAccount', id: editing.id });
                      setEditing(null);
                    }
                  }
                : undefined
            }
          />
        </Modal>
      )}
    </>
  );
}

function AccountForm({ initial, onDone, onDelete }: { initial?: Account; onDone: () => void; onDelete?: () => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState(initial?.name ?? '');
  const [type, setType] = useState<AccountType>(initial?.type ?? 'checking');
  const isDebt = LIABILITY_TYPES.includes(type);
  // Debts are entered as a positive "amount owed" and stored negative.
  const [opening, setOpening] = useState(initial ? centsToInput(Math.abs(initial.openingBalance)) : '');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = opening.trim() ? toCents(opening) : 0;
    if (!name.trim()) return setError('Give the account a name.');
    if (cents === null) return setError('Enter a valid balance.');
    dispatch({
      type: 'upsertAccount',
      account: { id: initial?.id ?? uid(), name: name.trim(), type, openingBalance: isDebt ? -Math.abs(cents) : cents },
    });
    onDone();
  }

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Name">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Chase Checking" autoFocus required />
      </Field>
      <Field label="Type">
        <select value={type} onChange={(e) => setType(e.target.value as AccountType)}>
          {Object.entries(ACCOUNT_TYPE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Field>
      <Field label={isDebt ? 'Amount owed at start' : 'Starting balance'} hint="The balance before the first transaction you record here.">
        <input inputMode="decimal" value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="0.00" />
      </Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary">{initial ? 'Save' : 'Add account'}</button>
      </div>
    </form>
  );
}
