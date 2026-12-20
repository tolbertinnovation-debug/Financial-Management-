import { FormEvent, useMemo, useState } from 'react';
import { Empty, Field, Modal, PageHeader, Progress, StatusBadge } from '../components/ui';
import { addMonths, currentMonth, monthLabel } from '../lib/dates';
import { budgetProgress } from '../lib/finance';
import { uid } from '../lib/id';
import { centsToInput, toCents } from '../lib/money';
import { useMoney } from '../lib/useMoney';
import { useStore } from '../store';
import { Budget } from '../types';

export function Budgets() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const [month, setMonth] = useState(currentMonth());
  const [editing, setEditing] = useState<Budget | 'new' | null>(null);
  const progress = useMemo(() => budgetProgress(state.budgets, state.transactions, month), [state.budgets, state.transactions, month]);
  const totalLimit = progress.reduce((s, p) => s + p.budget.limit, 0);
  const totalSpent = progress.reduce((s, p) => s + p.spent, 0);
  const isCurrent = month === currentMonth();

  return (
    <>
      <PageHeader
        title="Budgets"
        subtitle="Monthly spending limits per category."
        actions={<button className="btn primary" onClick={() => setEditing('new')}>+ New budget</button>}
      />
      <div className="month-nav">
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, -1))} aria-label="Previous month">‹</button>
        <strong>{monthLabel(month, 'long')}</strong>
        <button className="icon-btn" onClick={() => setMonth(addMonths(month, 1))} disabled={isCurrent} aria-label="Next month">›</button>
      </div>

      {progress.length === 0 ? (
        <div className="card">
          <Empty title="No budgets yet" action={<button className="btn primary" onClick={() => setEditing('new')}>Create a budget</button>}>
            Pick a category like Groceries or Dining out and set a monthly limit. You’ll see progress as you spend.
          </Empty>
        </div>
      ) : (
        <>
          <div className="card budget-total">
            <div className="row between">
              <span>Total budgeted spending</span>
              <span><strong>{fmt(totalSpent)}</strong> of {fmt(totalLimit)}</span>
            </div>
            <Progress ratio={totalLimit ? totalSpent / totalLimit : 0} status={totalSpent > totalLimit ? 'critical' : totalSpent >= totalLimit * 0.8 ? 'warning' : 'good'} />
          </div>
          <div className="budget-grid">
            {progress.map((p) => (
              <button key={p.budget.id} className="card budget-card" onClick={() => setEditing(p.budget)} aria-label={`Edit ${p.budget.category} budget`}>
                <div className="row between">
                  <strong>{p.budget.category}</strong>
                  <StatusBadge status={p.status} />
                </div>
                <div className="budget-amount">
                  {fmt(p.spent)} <span className="muted">/ {fmt(p.budget.limit)}</span>
                </div>
                <Progress ratio={p.ratio} status={p.status} />
                <div className="small muted">
                  {p.remaining >= 0 ? `${fmt(p.remaining)} left` : `${fmt(-p.remaining)} over budget`} · {Math.round(p.ratio * 100)}% used
                </div>
              </button>
            ))}
          </div>
        </>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New budget' : `Edit ${editing.category} budget`} onClose={() => setEditing(null)}>
          <BudgetForm
            initial={editing === 'new' ? undefined : editing}
            taken={state.budgets.filter((b) => editing === 'new' || b.id !== editing.id).map((b) => b.category)}
            onDone={() => setEditing(null)}
            onDelete={editing !== 'new' ? () => { dispatch({ type: 'deleteBudget', id: editing.id }); setEditing(null); } : undefined}
          />
        </Modal>
      )}
    </>
  );
}

function BudgetForm({ initial, taken, onDone, onDelete }: { initial?: Budget; taken: string[]; onDone: () => void; onDelete?: () => void }) {
  const { state, dispatch } = useStore();
  const options = state.categories.expense.filter((c) => !taken.includes(c));
  const [category, setCategory] = useState(initial?.category ?? options[0] ?? '');
  const [limit, setLimit] = useState(initial ? centsToInput(initial.limit) : '');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const cents = toCents(limit);
    if (!category) return setError('Choose a category.');
    if (cents === null || cents <= 0) return setError('Enter a positive monthly limit.');
    dispatch({ type: 'upsertBudget', budget: { id: initial?.id ?? uid(), category, limit: cents } });
    onDone();
  }

  if (!options.length && !initial) return <p>Every expense category already has a budget. Add categories in Settings.</p>;

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Category">
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {(initial && !options.includes(initial.category) ? [initial.category, ...options] : options).map((c) => <option key={c}>{c}</option>)}
        </select>
      </Field>
      <Field label="Monthly limit">
        <input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="0.00" autoFocus required />
      </Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        {onDelete && <button type="button" className="btn danger" onClick={onDelete}>Delete</button>}
        <span className="spacer" />
        <button type="button" className="btn" onClick={onDone}>Cancel</button>
        <button type="submit" className="btn primary">Save</button>
      </div>
    </form>
  );
}
