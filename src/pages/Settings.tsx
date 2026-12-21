import { ChangeEvent, useState } from 'react';
import { SyncSettings } from '../components/SyncSettings';
import { Field, PageHeader } from '../components/ui';
import { buildDemoState } from '../lib/demo';
import { todayISO } from '../lib/dates';
import { download } from '../lib/download';
import { isNative } from '../native';
import { isIOS, promptInstall, requestPersistence, usePwa } from '../pwa';
import { emptyState, sanitizeState, useStore } from '../store';
import { useSyncStatus } from '../sync/engine';
import { Theme } from '../types';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'JPY', 'INR', 'NGN', 'ZAR', 'MXN', 'BRL', 'CHF', 'CNY', 'KES', 'GHS'];

export function Settings() {
  const { state, dispatch } = useStore();
  const [msg, setMsg] = useState('');
  const [newCat, setNewCat] = useState({ income: '', expense: '' });
  const pwa = usePwa();
  const sync = useSyncStatus();
  const synced = sync.phase === 'idle' || sync.phase === 'syncing' || sync.phase === 'error';
  const everywhere = synced ? ' This also changes your other synced devices.' : '';

  async function restore(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const next = sanitizeState(JSON.parse(await file.text()));
      if (confirm(`Replace all current data with this backup?${everywhere}`)) {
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
        <h2 className="card-title">App</h2>
        <div className="app-row">
          <img src="./icons/icon-192.png" alt="" width="56" height="56" className="app-icon" />
          <div>
            {pwa.installed ? (
              <p className="m0"><strong>✓ Installed on this device.</strong> Ledgerly opens in its own window and works offline.</p>
            ) : pwa.canInstall ? (
              <>
                <p className="m0">Install Ledgerly to open it from your home screen or dock, in its own window, even offline.</p>
                <button className="btn primary mt" onClick={() => void promptInstall()}>⬇ Install app</button>
              </>
            ) : isIOS() ? (
              <p className="m0">
                To install on iPhone or iPad: open this page in <strong>Safari</strong>, tap <strong>Share</strong> <span aria-hidden="true">⎋</span>, then <strong>Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="m0">
                To install: use your browser’s menu and choose <strong>Install app</strong> or <strong>Add to Home screen</strong>. Works in Chrome, Edge, Samsung Internet and Safari.
              </p>
            )}
            {!isNative() && /android/i.test(navigator.userAgent) && (
              <p className="small m0 mt">
                Prefer a regular Android app?{' '}
                <a href="https://github.com/tolbertinnovation-debug/Financial-Management-/releases/latest/download/Ledgerly.apk">Download Ledgerly.apk</a>
              </p>
            )}
            <p className="small muted m0 mt">
              {pwa.online ? 'Works offline once loaded — changes are saved on this device.' : '● You’re offline. Everything still works and is saved on this device.'}
            </p>
          </div>
        </div>
        <div className="persist-row">
          {pwa.persisted ? (
            <span className="small"><strong>✓ Storage protected.</strong> Your browser won’t clear Ledgerly’s data to free up space.</span>
          ) : pwa.persisted === false ? (
            <>
              <span className="small muted">Browsers may clear site data when the device runs low on space.</span>
              <button className="btn small-btn" onClick={async () => setMsg((await requestPersistence()) ? 'Storage is now protected.' : 'Your browser declined. Installing the app usually allows it. Keep downloading backups.')}>
                Protect my data
              </button>
            </>
          ) : null}
        </div>
      </section>

      <SyncSettings />

      <section className="card settings-section">
        <h2 className="card-title">Your data</h2>
        <p className="muted small">
          {synced
            ? 'Your data is stored in this browser and synced, encrypted, through Dropbox. A downloaded backup is still a good idea.'
            : 'Everything is stored only in this browser. Download a backup regularly — clearing browser data will erase it.'}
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
            disabled={synced}
            title={synced ? 'Turn off sync to load demo data' : undefined}
            onClick={() => confirm('Replace all current data with demo data?') && dispatch({ type: 'replace', state: buildDemoState(state.settings.currency) })}
          >
            Load demo data
          </button>
          <button
            className="btn danger"
            onClick={() => confirm(`Erase ALL accounts, transactions, budgets and goals? This cannot be undone.${everywhere}`) && dispatch({ type: 'replace', state: { ...emptyState(), settings: state.settings } })}
          >
            Erase all data
          </button>
        </div>
        {msg && <p className="small" role="status">{msg}</p>}
      </section>
    </>
  );
}
