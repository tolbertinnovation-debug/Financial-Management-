/**
 * Progressive-web-app plumbing: service worker registration, update prompt, install prompt,
 * online status and persistent storage. State lives at module level (not in React) because
 * browser events such as `beforeinstallprompt` can fire before the app has mounted.
 */
import { useSyncExternalStore } from 'react';
import { isNative } from './native';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface PwaState {
  /** a new version is installed and waiting for the user to reload */
  updateReady: boolean;
  /** the browser offers a native install prompt (Chrome, Edge, Android) */
  canInstall: boolean;
  /** running as an installed app */
  installed: boolean;
  online: boolean;
  /** true: storage won't be cleared automatically; null: unknown/unsupported */
  persisted: boolean | null;
}

const standalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);

let state: PwaState = {
  updateReady: false,
  canInstall: false,
  installed: isNative() || standalone(),
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  persisted: null,
};
const listeners = new Set<() => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let waitingWorker: ServiceWorker | null = null;

export function usePwa(): PwaState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}

/** iPhone/iPad Safari has no install prompt; users add it via Share → Add to Home Screen. */
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function promptInstall(): Promise<boolean> {
  if (!deferredPrompt) return false;
  await deferredPrompt.prompt();
  const { outcome } = await deferredPrompt.userChoice;
  deferredPrompt = null;
  set({ canInstall: false });
  return outcome === 'accepted';
}

/** Activate the waiting service worker; the page reloads once it takes control. */
export function applyUpdate() {
  if (!waitingWorker) return window.location.reload();
  waitingWorker.postMessage('SKIP_WAITING');
}

/** Ask the browser not to evict this site's storage under disk pressure. */
export async function requestPersistence(): Promise<boolean> {
  if (!navigator.storage?.persist) return false;
  const ok = await navigator.storage.persist();
  set({ persisted: ok });
  return ok;
}

export function initPwa() {
  window.addEventListener('online', () => set({ online: true }));
  window.addEventListener('offline', () => set({ online: false }));
  // The Android app ships its files inside the APK and its storage is never evicted:
  // no service worker, install prompt or storage request needed.
  if (isNative()) return set({ persisted: true });

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // show our own Install button instead of the mini-infobar
    deferredPrompt = e as BeforeInstallPromptEvent;
    set({ canInstall: true });
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    set({ canInstall: false, installed: true });
    void requestPersistence(); // installed apps are usually granted this
  });
  window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', () => set({ installed: standalone() }));
  navigator.storage?.persisted?.().then((p) => set({ persisted: p }));

  // The service worker only exists in production builds.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;

  let reloading = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // First install takes control silently; only reload when replacing an older version.
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js', { scope: './' });
      const track = (worker: ServiceWorker | null) => {
        if (!worker) return;
        const check = () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) {
            waitingWorker = worker;
            set({ updateReady: true });
          }
        };
        check();
        worker.addEventListener('statechange', check);
      };
      track(reg.waiting);
      reg.addEventListener('updatefound', () => track(reg.installing));
      // Installed apps can stay open for days: look for new versions periodically.
      const update = () => reg.update().catch(() => {});
      setInterval(update, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && update());
    } catch {
      /* the app works fine without offline support */
    }
  });
}
