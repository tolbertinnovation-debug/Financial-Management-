/**
 * Cloud sync: keeps this device's data merged with one encrypted file in the user's Dropbox.
 *
 * One sync = download the file → decrypt → merge with local data → apply to this device →
 * upload the merged copy if it differs, only if nobody uploaded in between (else retry).
 * State lives at module level (like pwa.ts) and is exposed to React with useSyncStatus().
 */
import { useSyncExternalStore } from 'react';
import { mergeStates, sameData } from '../lib/merge';
import { isNative } from '../native';
import { isIOS } from '../pwa';
import type { Action } from '../store';
import { sanitizeState } from '../store';
import type { AppState } from '../types';
import { decrypt, deriveKey, encrypt, KDF_ITERATIONS, newSalt, parseEnvelope, WrongPassphraseError } from './crypto';
import * as dbx from './dropbox';
import { clearKey, loadKey, saveKey, StoredKey } from './keystore';

export type SyncPhase =
  | 'off' // not connected
  | 'awaiting-code' // sign-in started; waiting for the user to paste Dropbox's code
  | 'needs-passphrase' // connected; this device needs the passphrase
  | 'idle'
  | 'syncing'
  | 'error';

export interface SyncStatus {
  configured: boolean;
  phase: SyncPhase;
  /** for needs-passphrase: whether a cloud copy already exists (enter vs create a passphrase) */
  cloudExists: boolean | null;
  lastSyncAt: number | null;
  account: string | null;
  error: string | null;
  offline: boolean;
}

const META_KEY = 'ledgerly:sync-meta';
const meta = (() => {
  try {
    return JSON.parse(localStorage.getItem(META_KEY) ?? '{}') as { lastSyncAt?: number; account?: string };
  } catch {
    return {};
  }
})();

let status: SyncStatus = {
  configured: dbx.isConfigured(),
  phase: dbx.isConfigured() && dbx.isConnected() ? 'syncing' : 'off',
  cloudExists: null,
  lastSyncAt: meta.lastSyncAt ?? null,
  account: meta.account ?? null,
  error: null,
  offline: typeof navigator !== 'undefined' && !navigator.onLine,
};
const listeners = new Set<() => void>();
function set(patch: Partial<SyncStatus>) {
  status = { ...status, ...patch };
  localStorage.setItem(META_KEY, JSON.stringify({ lastSyncAt: status.lastSyncAt, account: status.account }));
  listeners.forEach((l) => l());
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => status,
  );
}

// ---- connection to the app's data (set by <SyncBridge/>) ----
let getState: (() => AppState) | null = null;
let dispatch: ((a: Action) => void) | null = null;
let key: StoredKey | null = null;
/** the data as of the last successful sync; skip syncing when local data still equals it */
let lastSynced: AppState | null = null;

export const isActive = () => status.phase === 'idle' || status.phase === 'syncing' || status.phase === 'error';

/** Called once at startup with access to the store. */
let initialized = false;
export async function initSync(store: { getState: () => AppState; dispatch: (a: Action) => void }) {
  getState = store.getState;
  dispatch = store.dispatch;
  if (!status.configured || initialized) return;
  initialized = true;
  window.addEventListener('online', () => {
    set({ offline: false });
    void syncNow();
  });
  window.addEventListener('offline', () => set({ offline: true }));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  setInterval(() => document.visibilityState === 'visible' && void syncNow(), 5 * 60 * 1000);

  try {
    if (await dbx.completeRedirect()) {
      location.hash = '#/settings';
      void dbx.accountName().then((account) => account && set({ account }));
    }
  } catch (e) {
    set({ phase: 'off', error: (e as Error).message });
    return;
  }
  if (!dbx.isConnected()) return set({ phase: 'off' });
  key = (await loadKey()) ?? null;
  if (!key) return askForPassphrase();
  await syncNow();
}

async function askForPassphrase() {
  set({ phase: 'needs-passphrase', cloudExists: null, error: null });
  try {
    set({ cloudExists: (await dbx.download()) !== null });
  } catch (e) {
    handleError(e);
  }
}

// ---- sign-in ----
/** Installed on iPhone/iPad: Safari can't hand the sign-in back to the app, so paste a code instead. */
/** The Android app can't receive the redirect either: it opens Dropbox in the browser and takes a code. */
const needsCodeFlow = () => isNative() || (isIOS() && window.matchMedia?.('(display-mode: standalone)').matches);

export async function connect(): Promise<void> {
  set({ error: null });
  if (needsCodeFlow()) {
    const url = await dbx.beginAuth(false);
    if (isNative()) await (await import('@capacitor/browser')).Browser.open({ url });
    else window.open(url, '_blank', 'noopener');
    set({ phase: 'awaiting-code' });
  } else {
    location.assign(await dbx.beginAuth(true));
  }
}

export async function submitCode(code: string) {
  try {
    await dbx.completeWithCode(code);
    void dbx.accountName().then((account) => account && set({ account }));
    await askForPassphrase();
  } catch (e) {
    set({ error: (e as Error).message });
  }
}

export function cancelConnect() {
  set({ phase: 'off', error: null });
}

/** Unlock sync on this device: check the passphrase against the cloud copy, or create the first one. */
export async function submitPassphrase(passphrase: string): Promise<void> {
  set({ error: null });
  const remote = await dbx.download();
  if (remote) {
    const env = parseEnvelope(remote.text);
    const candidate = { key: await deriveKey(passphrase, env.kdf.salt, env.kdf.iterations), salt: env.kdf.salt, iterations: env.kdf.iterations };
    await decrypt(env, candidate.key); // throws WrongPassphraseError
    key = candidate;
  } else {
    const salt = newSalt();
    key = { key: await deriveKey(passphrase, salt), salt, iterations: KDF_ITERATIONS };
  }
  await saveKey(key);
  lastSynced = null;
  set({ phase: 'syncing' });
  await syncNow();
}

// ---- syncing ----
let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Called on every local change: sync a few seconds after the user stops editing. */
export function scheduleSync(state: AppState) {
  if (!isActive() || !key) return;
  if (lastSynced && sameData(state, lastSynced)) return;
  clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), 3000);
}

export function syncNow(): Promise<void> {
  if (!key || !getState || !dispatch || !dbx.isConnected()) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    set({ phase: 'syncing', error: null });
    try {
      for (let attempt = 0; ; attempt++) {
        const remote = await dbx.download();
        const local = getState!();
        let merged = local;
        let remoteState: AppState | null = null;
        if (remote) {
          const env = parseEnvelope(remote.text);
          // Cloud copy re-created with a different passphrase on another device.
          if (env.kdf.salt !== key!.salt) throw new WrongPassphraseError();
          remoteState = sanitizeState(await decrypt(env, key!.key));
          merged = mergeStates(local, remoteState);
          dispatch!({ type: 'applyRemote', state: remoteState });
        }
        if (!remoteState || !sameData(merged, remoteState)) {
          const body = JSON.stringify(await encrypt(merged, key!.key, key!.salt, key!.iterations));
          try {
            await dbx.upload(body, remote?.rev ?? null);
          } catch (e) {
            // Another device saved between our download and upload: merge again with its copy.
            if (e instanceof dbx.ConflictError && attempt < 4) continue;
            throw e;
          }
        }
        lastSynced = merged;
        set({ phase: 'idle', lastSyncAt: Date.now(), offline: false });
        break;
      }
    } catch (e) {
      handleError(e);
    } finally {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

function handleError(e: unknown) {
  if (e instanceof dbx.AuthError) {
    void clearKey();
    key = null;
    return set({ phase: 'off', error: e.message, account: null });
  }
  if (e instanceof WrongPassphraseError) {
    void clearKey();
    key = null;
    return set({ phase: 'needs-passphrase', cloudExists: true, error: 'The cloud copy was locked with a different passphrase. Enter the current one.' });
  }
  if (!navigator.onLine) {
    // Offline: changes stay on this device; the 'online' event syncs them later.
    return set({ phase: key ? 'idle' : status.phase, offline: true });
  }
  const message = e instanceof TypeError ? 'Couldn’t reach Dropbox. Check your connection and try again.' : (e as Error).message || 'Sync failed.';
  set({ phase: key ? 'error' : status.phase, error: message });
}

/** Stop syncing on this device. Data on this device is kept. Optionally delete the cloud copy too. */
export async function disconnect({ deleteCloudCopy }: { deleteCloudCopy: boolean }) {
  clearTimeout(timer);
  if (deleteCloudCopy) await dbx.deleteSyncFile();
  await dbx.signOut();
  await clearKey();
  key = null;
  lastSynced = null;
  set({ phase: 'off', cloudExists: null, lastSyncAt: null, account: null, error: null });
}
