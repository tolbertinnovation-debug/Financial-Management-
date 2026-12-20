import { FormEvent, useState } from 'react';
import { Empty, Field, Modal, PageHeader, Progress, StatusBadge } from '../components/ui';
import { formatDate } from '../lib/dates';
import { goalProgress } from '../lib/finance';
import { uid } from '../lib/id';
import { centsToInput, toCents } from '../lib/money';
import { useMoney } from '../lib/useMoney';
import { useStore } from '../store';
import { Goal } from '../types';

export function Goals() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const [editing, setEditing] = useState<Goal | 'new' | null>(null);
  const [contributing, setContributing] = useState<Goal | null>(null);

  return (
    <>
      <PageHeader title="Savings goals" subtitle="Track what you’re saving for and what it takes to get there." actions={<button className="btn primary" onClick={() => setEditing('new')}>+ New goal</button>} />
      {state.goals.length === 0 ? (
        <div className="card">
          <Empty title="No goals yet" action={<button className="btn primary" onClick={() => setEditing('new')}>Set a goal</button>}>
            An emergency fund, a trip, a down payment — set a target and a date and we’ll tell you how much to save each month.
          </Empty>
        </div>
      ) : (
        <div className="goal-grid">
          {state.goals.map((g) => {
            const p = goalProgress(g);
            const done = p.remaining === 0;
            return (
              <div key={g.id} className="card goal-card">
                <div className="row between">
                  <h3>{g.name}</h3>
                  <button className="icon-btn" onClick={() => setEditing(g)} aria-label={`Edit ${g.name}`}>✎</button>
                </div>
                <div className="goal-amount">
                  {fmt(g.saved)} <span className="muted">of {fmt(g.target)}</span>
                </div>
                <Progress ratio={p.ratio} status={done ? 'good' : p.overdue ? 'critical' : 'neutral'} />
                <div className="row between small">
                  <span className="muted">{Math.round(p.ratio * 100)}% saved</span>
                  {g.deadline && <span className="muted">By {formatDate(g.deadline)}</span>}
                </div>
                <div className="goal-foot">
                  {done ? (
                    <StatusBadge status="good" text="Goal reached" />
                  ) : p.overdue ? (
                    <StatusBadge status="critical" text={`Past deadline · ${fmt(p.remaining)} to go`} />
                  ) : p.monthlyNeeded ? (
                    <span className="small">Save <strong>{fmt(p.monthlyNeeded)}</strong>/month to stay on track</span>
                  ) : (
                    <span className="small muted">{fmt(p.remaining)} to go</span>
                  )}
                  {!done && <button className="btn small-btn" onClick={() => setContributing(g)}>+ Add money</button>}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New goal' : 'Edit goal'} onClose={() => setEditing(null)}>
          <GoalForm
            initial={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
            onDelete={editing !== 'new' ? () => { if (confirm(`Delete goal "${editing.name}"?`)) { dispatch({ type: 'deleteGoal', id: editing.id }); setEditing(null); } } : undefined}
          />
        </Modal>
      )}
      {contributing && <ContributeModal goal={contributing} onClose={() => setContributing(null)} />}
    </>
  );
}

function ContributeModal({ goal, onClose }: { goal: Goal; onClose: () => void }) {
  const { dispatch } = useStore();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  return (
    <Modal title={`Add to ${goal.name}`} onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          const cents = toCents(amount);
          if (cents === null || cents === 0) return setError('Enter an amount (negative to withdraw).');
          dispatch({ type: 'upsertGoal', goal: { ...goal, saved: Math.max(0, goal.saved + cents) } });
          onClose();
        }}
      >
        <Field label="Amount" hint="Use a negative number to record a withdrawal.">
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" autoFocus />
        </Field>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="form-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn primary">Save</button>
        </div>
      </form>
    </Modal>
  );
}

function GoalForm({ initial, onDone, onDelete }: { initial?: Goal; onDone: () => void; onDelete?: () => void }) {
  const { dispatch } = useStore();
  const [name, setName] = useState(initial?.name ?? '');
  const [target, setTarget] = useState(initial ? centsToInput(initial.target) : '');
  const [saved, setSaved] = useState(initial ? centsToInput(initial.saved) : '');
  const [deadline, setDeadline] = useState(initial?.deadline ?? '');
  const [error, setError] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const t = toCents(target);
    const s = saved.trim() ? toCents(saved) : 0;
    if (!name.trim()) return setError('Name your goal.');
    if (t === null || t <= 0) return setError('Target must be a positive amount.');
    if (s === null || s < 0) return setError('Saved so far must be zero or more.');
    dispatch({ type: 'upsertGoal', goal: { id: initial?.id ?? uid(), name: name.trim(), target: t, saved: s, deadline: deadline || undefined } });
    onDone();
  }

  return (
    <form className="form" onSubmit={submit}>
      <Field label="Goal name">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Emergency fund" autoFocus required />
      </Field>
      <div className="form-grid">
        <Field label="Target amount">
          <input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="0.00" required />
        </Field>
        <Field label="Saved so far">
          <input inputMode="decimal" value={saved} onChange={(e) => setSaved(e.target.value)} placeholder="0.00" />
        </Field>
      </div>
      <Field label="Target date (optional)">
        <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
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
