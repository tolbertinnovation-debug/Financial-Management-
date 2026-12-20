import { useEffect, useState } from 'react';
import { TxForm } from './components/TxForm';
import { Modal } from './components/ui';
import { Accounts } from './pages/Accounts';
import { Budgets } from './pages/Budgets';
import { Dashboard } from './pages/Dashboard';
import { Goals } from './pages/Goals';
import { Recurring } from './pages/Recurring';
import { Settings } from './pages/Settings';
import { Transactions } from './pages/Transactions';
import { applyUpdate, promptInstall, usePwa } from './pwa';
import { useStore } from './store';

const ROUTES = [
  { path: 'dashboard', label: 'Dashboard', icon: <><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>, Page: Dashboard },
  { path: 'transactions', label: 'Transactions', icon: <><path d="M4 7h16M4 12h16M4 17h10"/></>, Page: Transactions },
  { path: 'recurring', label: 'Recurring', icon: <><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></>, Page: Recurring },
  { path: 'accounts', label: 'Accounts', icon: <><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/></>, Page: Accounts },
  { path: 'budgets', label: 'Budgets', icon: <><circle cx="12" cy="12" r="9"/><path d="M12 3v9h9"/></>, Page: Budgets },
  { path: 'goals', label: 'Goals', icon: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>, Page: Goals },
  { path: 'settings', label: 'Settings', icon: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></>, Page: Settings },
] as const;

function useHashRoute() {
  const read = () => window.location.hash.replace(/^#\/?/, '') || 'dashboard';
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const on = () => {
      setRoute(read());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function App() {
  const { state } = useStore();
  const route = useHashRoute();
  const [quickAdd, setQuickAdd] = useState(false);
  const pwa = usePwa();
  const [updateDismissed, setUpdateDismissed] = useState(false);

  // Home-screen shortcut "Add transaction" opens ./#/add.
  useEffect(() => {
    if (route !== 'add') return;
    history.replaceState(null, '', '#/dashboard');
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    if (state.accounts.length) setQuickAdd(true);
  }, [route, state.accounts.length]);
  const current = ROUTES.find((r) => r.path === route) ?? ROUTES[0];

  useEffect(() => {
    const root = document.documentElement;
    if (state.settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.settings.theme);
  }, [state.settings.theme]);

  useEffect(() => {
    document.title = `${current.label} · Ledgerly`;
  }, [current]);

  return (
    <div className="app">
      <aside className="sidebar">
        <a className="brand" href="#/dashboard">
          <img className="brand-mark" src="./icons/icon-192.png" alt="" width="32" height="32" />
          <span>Ledgerly</span>
        </a>
        <nav aria-label="Main">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#/${r.path}`} className={r === current ? 'nav-link active' : 'nav-link'} aria-current={r === current ? 'page' : undefined}>
              <span className="nav-icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{r.icon}</svg>
              </span>
              <span className="nav-label">{r.label}</span>
            </a>
          ))}
        </nav>
        <div className="sidebar-foot small muted">
          {pwa.canInstall && (
            <button className="btn install-btn" onClick={() => void promptInstall()}>
              ⬇ Install app
            </button>
          )}
          {!pwa.online && <div className="offline-pill" role="status">● Offline — changes are saved</div>}
          <div>🔒 Stored only on this device</div>
        </div>
      </aside>
      <main className="main">
        <current.Page />
      </main>
      {state.accounts.length > 0 && (
        <button className="fab" onClick={() => setQuickAdd(true)} aria-label="Quick add transaction" title="Add transaction">+</button>
      )}
      {pwa.updateReady && !updateDismissed && (
        <div className="toast" role="status">
          <span>A new version of Ledgerly is ready.</span>
          <button className="btn primary small-btn" onClick={applyUpdate}>Reload</button>
          <button className="icon-btn" onClick={() => setUpdateDismissed(true)} aria-label="Later">×</button>
        </div>
      )}
      {quickAdd && (
        <Modal title="New transaction" onClose={() => setQuickAdd(false)}>
          <TxForm onDone={() => setQuickAdd(false)} />
        </Modal>
      )}
    </div>
  );
}
