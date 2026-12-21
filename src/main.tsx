import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { initPwa } from './pwa';
import { StoreProvider } from './store';
import { SyncBridge } from './sync/SyncBridge';
import './styles.css';

initPwa();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <SyncBridge />
      <App />
    </StoreProvider>
  </StrictMode>,
);
