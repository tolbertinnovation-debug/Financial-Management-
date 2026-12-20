import { ChangeEvent, useState } from 'react';
import { Field, PageHeader } from '../components/ui';
import { buildDemoState } from '../lib/demo';
import { todayISO } from '../lib/dates';
import { download } from '../lib/download';
import { emptyState, sanitizeState, useStore } from '../store';
import { Theme } from '../types';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'INR', 'NGN', 'ZAR', 'MXN', 'BRL', 'CHF', 'CNY', 'KES', 'GHS'];

export function Settings() {
  const { state, dispatch } = useStore();
  const [msg, setMsg] = useState('');
  const [newCat, setNewCat] = useState({ income: '', expense: '' });

  async function restore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = sanitizeState(JSON.parse(await file.text()));
      if (confirm('Replace all current data with this backup?')) {
        dispatch({ type: 'replace', state: next });
        setMsg(`Restored ${next.accounts.length} accounts and ${next.transactions.length} transactions.`);
      }
    } catch (err) {
      setMsg(`Could not restore: ${(err as Error).message}`);
    }
  }

  const inUse = new Set(state.transactions.map((t) => t.category).concat(state.budgets.map((b) => b.category)));

  return (
    <>
      <PageHeader title="Settings" subtitle="Preferences, categories and your data." />

      <section className="card settings-section">
        <h2 className="card-title">Preferences</h2>
        <div className="form-grid">
          <Field label="Currency">
            <select value={state.settings.currency} onChange={(e) => dispatch({ type: 'settings', settings: { currency: e.target.value } })}>
              {CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </Field>
          <Field label="Theme">
            <select value={state.settings.theme} onChange={(e) => dispatch({ type: 'settings', settings: { theme: e.target.value as Theme } })}>
              <option value="system">Match system</option>
              <option value="light">Light</option>
              <option value="dark">Dark</option>
            </select>
          </Field>
        </div>
      </section>

      <section className="card settings-section">
        <h2 className="card-title">Categories</h2>
        <div className="grid-2 tight">
          {(['expense', 'income'] as const).map((kind) => (
            <div key={kind}>
              <h3 className="small-heading">{kind === 'expense' ? 'Expense' : 'Income'} categories</h3>
              <div className="chips">
                {state.categories[kind].map((c) => (
                  <span key={c} className="chip">
                    {c}
                    {!inUse.has(c) && (
                      <button className="chip-x" aria-label={`Remove ${c}`} onClick={() => dispatch({ type: 'removeCategory', kind, name: c })}>×</button>
                    )}
                  </span>
                ))}
              </div>
              <form
                className="row gap add-cat"
                onSubmit={(e) => {
                  e.preventDefault();
                  dispatch({ type: 'addCategory', kind, name: newCat[kind] });
                  setNewCat({ ...newCat, [kind]: '' });
                }}
              >
                <input value={newCat[kind]} onChange={(e) => setNewCat({ ...newCat, [kind]: e.target.value })} placeholder="New category" aria-label={`New ${kind} category`} />
                <button className="btn" type="submit">Add</button>
              </form>
            </div>
          ))}
        </div>
        <p className="small muted">Categories used by a transaction or budget can’t be removed.</p>
      </section>

      <section className="card settings-section">
        <h2 className="card-title">Your data</h2>
        <p className="muted small">
          Everything is stored only in this browser. Download a backup regularly — clearing browser data will erase it.
        </p>
        <div className="row gap wrap">
          <button className="btn primary" onClick={() => download(`ledgerly-backup-${todayISO()}.json`, JSON.stringify(state, null, 2), 'application/json')}>
            Download backup
          </button>
          <label className="btn">
            Restore from backup
            <input type="file" accept="application/json,.json" onChange={restore} hidden />
          </label>
          <button
            className="btn"
            onClick={() => confirm('Replace all current data with demo data?') && dispatch({ type: 'replace', state: buildDemoState(state.settings.currency) })}
          >
            Load demo data
          </button>
          <button
            className="btn danger"
            onClick={() => confirm('Erase ALL accounts, transactions, budgets and goals? This cannot be undone.') && dispatch({ type: 'replace', state: { ...emptyState(), settings: state.settings } })}
          >
            Erase all data
          </button>
        </div>
        {msg && <p className="small" role="status">{msg}</p>}
      </section>
    </>
  );
}
