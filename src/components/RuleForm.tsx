import { FormEvent, useState } from 'react';
import { isValidISODate, todayISO } from '../lib/dates';
import { uid } from '../lib/id';
import { centsToInput, toCents } from '../lib/money';
import { dayBefore } from '../lib/recurring';
import { useStore } from '../store';
import { Frequency, FREQUENCY_LABELS, RecurringRule, TxType } from '../types';
import { Field } from './ui';

export function RuleForm({ initial, onDone, onDelete }: { initial?: RecurringRule; onDone: () => void; onDelete?: () => void }) {
  const { state, dispatch } = useStore();
  const today = todayISO();
  const [type, setType] = useState<TxType>(initial?.type ?? 'expense');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [amount, setAmount] = useState(initial ? centsToInput(initial.amount) : '');
  const [category, setCategory] = useState(initial?.category ?? '');
  const [accountId, setAccountId] = useState(initial?.accountId ?? state.accounts[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState(initial?.toAccountId ?? state.accounts[1]?.id ?? '');
  const [frequency, setFrequency] = useState<Frequency>(initial?.frequency ?? 'monthly');
  const [startDate, setStartDate] = useState(initial?.startDate ?? today);
  const [endDate, setEndDate] = useState(initial?.endDate ?? '');
  const [backfill, setBackfill] = useState(false);
  const [error, setError] = useState('');

  const cats = type === 'transfer' ? ['Transfer', 'Debt payments'] : state.categories[type];
  const effectiveCategory = cats.includes(category) ? category : cats[0];
  const startsInPast = !initial && startDate < today;

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(amount);
    if (!description.trim()) return setError('Add a description.');
    if (cents === null || cents <= 0) return setError('Amount must be a positive number.');
    if (!isValidISODate(startDate)) return setError('Enter a valid start date.');
    if (endDate && (!isValidISODate(endDate) || endDate < startDate)) return setError('End date must be on or after the start date.');
    if (!accountId) return setError('Choose an account.');
    if (type === 'transfer' && (!toAccountId || toAccountId === accountId)) return setError('Choose a different destination account.');

    // New rule: start posting today unless the user asks to record past occurrences.
    // Edited rule: keep its position so nothing already posted is posted again.
    const lastPosted = initial ? initial.lastPosted : startsInPast && !backfill ? dayBefore(today) : undefined;

    dispatch({
      type: 'upsertRule',
      rule: {
        id: initial?.id ?? uid(),
        description: description.trim(),
        amount: cents,
        type,
        category: effectiveCategory,
        accountId,
        toAccountId: type === 'transfer' ? toAccountId : undefined,
        frequency,
        startDate,
        endDate: endDate || undefined,
        lastPosted,
        active: initial?.active ?? true,
      },
    });
    onDone();
  }

  if (state.accounts.length === 0) return <p>Add an account first. <a href="#/accounts" onClick={onDone}>Go to accounts</a></p>;

  const accountOptions = state.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>);

  return (
    <form className="form" onSubmit={submit}>
      <div className="segmented" role="radiogroup" aria-label="Type">
        {(['expense', 'income', 'transfer'] as TxType[]).map((t) => (
          <button type="button" key={t} role="radio" aria-checked={type === t} className={type === t ? 'active' : ''} onClick={() => setType(t)}>
            {t === 'expense' ? 'Bill / expense' : t[0].toUpperCase() + t.slice(1)}
          </button>
        ))}
      </div>
      <Field label="Description">
        <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder={type === 'income' ? 'e.g. Salary' : 'e.g. Rent, Netflix'} autoFocus required />
      </Field>
      <div className="form-grid">
        <Field label="Amount">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" required />
        </Field>
        <Field label="Repeats">
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as Frequency)}>
            {Object.entries(FREQUENCY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Field>
      </div>
      <div className="form-grid">
        <Field label={type === 'transfer' ? 'From account' : 'Account'}>
          <select value={accountId} onChange={(e) => setAccountId(e.target.value)}>{accountOptions}</select>
        </Field>
        {type === 'transfer' ? (
          <Field label="To account">
            <select value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>{accountOptions}</select>
          </Field>
        ) : (
          <Field label="Category">
            <select value={effectiveCategory} onChange={(e) => setCategory(e.target.value)}>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
        )}
      </div>
      <div className="form-grid">
        <Field label="First date" hint={frequency === 'monthly' || frequency === 'quarterly' || frequency === 'yearly' ? 'Repeats on this day; short months use their last day.' : undefined}>
          <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required />
        </Field>
        <Field label="End date (optional)">
          <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
        </Field>
      </div>
      {startsInPast && (
        <label className="check">
          <input type="checkbox" checked={backfill} onChange={(e) => setBackfill(e.target.checked)} />
          <span>Also record the past occurrences since {startDate}</span>
        </label>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary">{initial ? 'Save' : 'Create'}</button>
      </div>
    </form>
  );
}
