import { useMemo, useState } from 'react';
import { RuleForm } from '../components/RuleForm';
import { Empty, Modal, PageHeader, StatTile } from '../components/ui';
import { formatDate, todayISO } from '../lib/dates';
import { addDays, nextOccurrence, PER_MONTH, upcoming } from '../lib/recurring';
import { useMoney } from '../lib/useMoney';
import { useStore } from '../store';
import { FREQUENCY_LABELS, RecurringRule } from '../types';

export function Recurring() {
  const { state, dispatch } = useStore();
  const fmt = useMoney();
  const today = todayISO();
  const [editing, setEditing] = useState<RecurringRule | 'new' | null>(null);
  const accountName = (id?: string) => state.accounts.find((a) => a.id === id)?.name ?? '—';

  const { perMonth, soon } = useMemo(() => {
    const perMonth = { income: 0, expense: 0, transfer: 0 };
    for (const r of state.recurring) if (r.active && nextOccurrence(r)) perMonth[r.type] += r.amount * PER_MONTH[r.frequency];
    return { perMonth, soon: upcoming(state.recurring, addDays(today, 30)) };
  }, [state.recurring, today]);

  const sorted = [...state.recurring].sort((a, b) => Number(b.active) - Number(a.active) || (nextOccurrence(a) ?? '9').localeCompare(nextOccurrence(b) ?? '9'));
  const sign = (r: RecurringRule) => (r.type === 'income' ? '+' : r.type === 'expense' ? '−' : '⇄ ');

  return (
    <>
      <PageHeader
        title="Recurring"
        subtitle="Bills, paychecks and transfers that repeat. They’re recorded automatically when due."
        actions={<button className="btn primary" onClick={() => setEditing('new')}>+ New recurring</button>}
      />

      {state.recurring.length === 0 ? (
        <div className="card">
          <Empty title="Nothing recurring yet" action={<button className="btn primary" onClick={() => setEditing('new')}>Add rent, a paycheck or a subscription</button>}>
            Set it up once and Ledgerly records it on schedule, so your balances and budgets stay current without manual entry.
          </Empty>
        </div>
      ) : (
        <>
          <section className="stats">
            <StatTile label="Recurring income / month" value={fmt(Math.round(perMonth.income))} />
            <StatTile label="Recurring bills / month" value={fmt(Math.round(perMonth.expense))} />
            <StatTile label="Scheduled transfers / month" value={fmt(Math.round(perMonth.transfer))} sub="Savings, investing, debt payments" />
          </section>

          <section className="grid-2 recurring-layout">
            <div className="card">
              <h2 className="card-title">Next 30 days</h2>
              <p className="card-sub">{soon.length ? `${soon.length} scheduled` : 'Nothing due in the next 30 days.'}</p>
              <ul className="tx-mini">
                {soon.slice(0, 12).map(({ rule, date }) => (
                  <li key={rule.id + date}>
                    <div>
                      <div className="tx-desc">{rule.description}</div>
                      <div className="small muted">{formatDate(date)} · {daysAway(today, date)}</div>
                    </div>
                    <span className={`amount ${rule.type}`}>{sign(rule)}{fmt(rule.amount)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="card flush">
              <h2 className="card-title pad-x">All schedules</h2>
              <ul className="rule-list">
                {sorted.map((r) => {
                  const next = nextOccurrence(r);
                  return (
                    <li key={r.id} className={r.active ? '' : 'paused'}>
                      <div className="rule-main">
                        <div className="row between">
                          <span className="tx-desc">{r.description}</span>
                          <span className={`amount ${r.type}`}>{sign(r)}{fmt(r.amount)}</span>
                        </div>
                        <div className="small muted">
                          {FREQUENCY_LABELS[r.frequency]} · {r.type === 'transfer' ? `${accountName(r.accountId)} → ${accountName(r.toAccountId)}` : `${r.category} · ${accountName(r.accountId)}`}
                        </div>
                        <div className="small">
                          {!r.active ? <span className="badge">⏸ Paused</span> : next ? <>Next: <strong>{formatDate(next)}</strong></> : <span className="badge">Ended</span>}
                          {r.endDate && next && <span className="muted"> · ends {formatDate(r.endDate)}</span>}
                        </div>
                      </div>
                      <div className="rule-actions">
                        {r.active && next && (
                          <>
                            <button className="btn small-btn" onClick={() => dispatch({ type: 'postNow', id: r.id, today })} title={`Record the ${formatDate(next)} occurrence now`}>Record now</button>
                            <button className="btn small-btn" onClick={() => dispatch({ type: 'skipNext', id: r.id })} title={`Skip ${formatDate(next)}`}>Skip next</button>
                          </>
                        )}
                        {next && (
                          <button className="btn small-btn" onClick={() => dispatch({ type: 'setRuleActive', id: r.id, active: !r.active, today })}>
                            {r.active ? 'Pause' : 'Resume'}
                          </button>
                        )}
                        <button className="icon-btn" onClick={() => setEditing(r)} aria-label={`Edit ${r.description}`}>✎</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </>
      )}

      {editing && (
        <Modal title={editing === 'new' ? 'New recurring transaction' : 'Edit recurring transaction'} onClose={() => setEditing(null)}>
          <RuleForm
            initial={editing === 'new' ? undefined : editing}
            onDone={() => setEditing(null)}
            onDelete={
              editing !== 'new'
                ? () => {
                    if (confirm(`Delete "${editing.description}"? Transactions already recorded are kept.`)) {
                      dispatch({ type: 'deleteRule', id: editing.id });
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

export function daysAway(today: string, date: string): string {
  const ms = Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`);
  const d = Math.round(ms / 86400000);
  return d === 0 ? 'today' : d === 1 ? 'tomorrow' : d < 0 ? `${-d} days ago` : `in ${d} days`;
}
