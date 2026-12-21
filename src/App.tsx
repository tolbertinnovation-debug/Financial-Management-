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
import { useSyncStatus } from './sync/engine';

const ROUTES = [
  { path: 'dashboard', label: 'Dashboard', short: 'Home', phone: 'bar', icon: <><rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/></>, Page: Dashboard },
  { path: 'transactions', label: 'Transactions', short: 'Activity', phone: 'bar', icon: <><path d="M4 7h16M4 12h16M4 17h10"/></>, Page: Transactions },
  { path: 'recurring', label: 'Recurring', short: 'Recurring', phone: 'bar', icon: <><path d="M17 2l3 3-3 3"/><path d="M4 11V9a4 4 0 0 1 4-4h12"/><path d="M7 22l-3-3 3-3"/><path d="M20 13v2a4 4 0 0 1-4 4H4"/></>, Page: Recurring },
  { path: 'accounts', label: 'Accounts', short: 'Accounts', phone: 'more', icon: <><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M7 15h3"/></>, Page: Accounts },
  { path: 'budgets', label: 'Budgets', short: 'Budgets', phone: 'bar', icon: <><circle cx="12" cy="12" r="9"/><path d="M12 3v9h9"/></>, Page: Budgets },
  { path: 'goals', label: 'Goals', short: 'Goals', phone: 'more', icon: <><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/></>, Page: Goals },
  { path: 'settings', label: 'Settings', short: 'Settings', phone: 'more', icon: <><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1"/></>, Page: Settings },
] as const;

const MORE_ICON = <><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></>;

function NavIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="nav-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
    </span>
  );
}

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
  const [moreOpen, setMoreOpen] = useState(false);

  // Close the More panel on navigation or Escape.
  useEffect(() => setMoreOpen(false), [route]);
  useEffect(() => {
    if (!moreOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMoreOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [moreOpen]);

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
          <img className="brand-mark" src="./icons/wallet.svg" alt="" width="36" height="36" />
          <span>Ledgerly</span>
        </a>
        {/* Computers: every page in the sidebar. */}
        <nav className="nav-full" aria-label="Main">
          {ROUTES.map((r) => (
            <a key={r.path} href={`#/${r.path}`} className={r === current ? 'nav-link active' : 'nav-link'} aria-current={r === current ? 'page' : undefined}>
              <NavIcon>{r.icon}</NavIcon>
              <span className="nav-label">{r.label}</span>
            </a>
          ))}
        </nav>
        {/* Phones: four pages in the bottom bar, the rest under More. */}
        <nav className="nav-bar" aria-label="Main">
          {ROUTES.filter((r) => r.phone === 'bar').map((r) => (
            <a key={r.path} href={`#/${r.path}`} className={r === current ? 'nav-link active' : 'nav-link'} aria-current={r === current ? 'page' : undefined}>
              <NavIcon>{r.icon}</NavIcon>
              <span className="nav-label">{r.short}</span>
            </a>
          ))}
          <button
            type="button"
            className={current.phone === 'more' || moreOpen ? 'nav-link active' : 'nav-link'}
            aria-expanded={moreOpen}
            aria-controls="more-sheet"
            onClick={() => setMoreOpen((o) => !o)}
          >
            <NavIcon>{MORE_ICON}</NavIcon>
            <span className="nav-label">{current.phone === 'more' ? current.short : 'More'}</span>
          </button>
        </nav>
        <div className="sidebar-foot small muted">
          {pwa.canInstall && (
            <button className="btn install-btn" onClick={() => void promptInstall()}>
              ⬇ Install app
            </button>
          )}
          {!pwa.online && <div className="offline-pill" role="status">● Offline — changes are saved</div>}
          <SyncFoot />
        </div>
      </aside>
      {moreOpen && (
        <>
          <div className="sheet-backdrop" onClick={() => setMoreOpen(false)} />
          <div className="more-sheet" id="more-sheet" role="menu">
            {ROUTES.filter((r) => r.phone === 'more').map((r) => (
              <a key={r.path} role="menuitem" href={`#/${r.path}`} className={r === current ? 'sheet-link active' : 'sheet-link'} onClick={() => setMoreOpen(false)}>
                <NavIcon>{r.icon}</NavIcon>
                {r.label}
              </a>
            ))}
            {pwa.canInstall && (
              <button className="sheet-link" role="menuitem" onClick={() => { setMoreOpen(false); void promptInstall(); }}>
                <NavIcon><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></NavIcon>
                Install app
              </button>
            )}
          </div>
        </>
      )}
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

function SyncFoot() {
  const s = useSyncStatus();
  if (s.phase === 'idle' || s.phase === 'syncing') return <a href="#/settings" className="sync-foot">🔒 Encrypted sync on{s.phase === 'syncing' ? ' · syncing…' : ''}</a>;
  if (s.phase === 'error') return <a href="#/settings" className="sync-foot error">! Sync problem — see Settings</a>;
  if (s.phase === 'needs-passphrase') return <a href="#/settings" className="sync-foot">🔑 Enter sync passphrase</a>;
  return <div>🔒 Stored only on this device</div>;
}
