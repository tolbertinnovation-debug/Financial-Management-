import { FormEvent, useState } from 'react';
import { todayISO, isValidISODate } from '../lib/dates';
import { uid } from '../lib/id';
import { centsToInput, toCents } from '../lib/money';
import { useStore } from '../store';
import { Frequency, FREQUENCY_LABELS, Transaction, TxType } from '../types';
import { Field } from './ui';

export function TxForm({ initial, onDone }: { initial?: Transaction; onDone: () => void }) {
  const { state, dispatch } = useStore();
  const [type, setType] = useState<TxType>(initial?.type ?? 'expense');
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? state.accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(initial?.toAccountId ?? state.accounts[1]?.id ?? '');
  const [notes, setNotes] = useState(initial?.notes ?? '');
  const [repeat, setRepeat] = useState<Frequency | 'none'>('none');
  const [error, setError] = useState('');

  const cats = type === 'transfer' ? ['Transfer', 'Debt payments'] : state.categories[type];
  const effectiveCategory = cats.includes(category) ? category : cats[0];

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(amount);
    if (!isValidISODate(date)) return setError('Enter a valid date.');
    if (!description.trim()) return setError('Add a description.');
    if (cents === null || cents <= 0) return setError('Amount must be a positive number.');
    if (!accountId) return setError('Choose an account.');
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) return setError('Choose a different destination account.');
    const base = {
      description: description.trim(),
      amount: cents,
      type,
      category: effectiveCategory,
      accountId,
      toAccountId: type === 'transfer' ? toAccountId : undefined,
      notes: notes.trim() || undefined,
    };
    let recurringId = initial?.recurringId;
    if (!initial && repeat !== 'none') {
      // This transaction is the first occurrence; the rule takes over from the next one.
      recurringId = uid();
      dispatch({ type: 'upsertRule', rule: { id: recurringId, ...base, frequency: repeat, startDate: date, lastPosted: date, active: true } });
    }
    dispatch({
      type: 'upsertTx',
      tx: {
        recurringId,
        id: initial?.id ?? uid(),
        date,
        description: description.trim(),
        amount: cents,
        type,
        category: effectiveCategory,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        notes: notes.trim() || undefined,
      },
    });
    onDone();
  }

  if (state.accounts.length === 0) {
    return (
      <p>
        Add an account first. <a href="#/accounts" onClick={onDone}>Go to accounts</a>
      </p>
    );
  }

  return (
    <form onSubmit={submit} className="form">
      <div className="segmented" role="radiogroup" aria-label="Transaction type">
        {(['expense', 'income', 'transfer'] as TxType[]).map((t) => (
          <button type="button" key={t} role="radio" aria-checked={type === t} className={type === t ? 'active' : ''} onClick={() => setType(t)}>
            {t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <Field label="Amount">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus required />
        </Field>
        <Field label="Date">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
      </div>
      <Field label="Description">
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={type === 'income' ? 'e.g. Paycheck' : 'e.g. Groceries at Market'} required />
      </Field>
      <div className="form-grid">
        <Field label={type === 'transfer' ? 'From account' : 'Account'}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {state.accounts.map((a) => (
              <option key={a.id} value={a.id}>{a.name}</option>
            ))}
          </select>
        </Field>
        {type === 'transfer' ? (
          <Field label="To account">
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
              {state.accounts.map((a) => (
                <option key={a.id} value={a.id}>{a.name}</option>
              ))}
            </select>
          </Field>
        ) : (
          <Field label="Category">
            <select value={effectiveCategory} onChange={(e) => setCategory(e.target.value)}>
              {cats.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </Field>
        )}
      </div>
      {type === 'transfer' && (
        <Field label="Purpose">
          <select value={effectiveCategory} onChange={(e) => setCategory(e.target.value)}>
            {cats.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </Field>
      )}
      {!initial && (
        <Field label="Repeat" hint={repeat === 'none' ? undefined : 'Future occurrences are recorded automatically. Manage them under Recurring.'}>
          <select value={repeat} onChange={(e) => setRepeat(e.target.value as Frequency | 'none')}>
            <option value="none">Doesn’t repeat</option>
            {Object.entries(FREQUENCY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      )}
      <Field label="Notes (optional)">
        <input value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {initial && (
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (confirm(`Delete "${initial.description}"?`)) {
                dispatch({ type: 'deleteTx', id: initial.id });
                onDone();
              }
            }}
          >
            Delete
          </button>
        )}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary">{initial ? 'Save changes' : 'Add transaction'}</button>
      </div>
    </form>
  );
}
