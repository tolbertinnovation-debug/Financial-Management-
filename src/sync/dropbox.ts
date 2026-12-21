/**
 * Minimal Dropbox client for a static site: OAuth 2 with PKCE (no client secret), refresh tokens,
 * and one file in the app's own folder. With "App folder" access Ledgerly can't see any other files.
 */
import { DROPBOX_APP_KEY } from '../config';

const AUTH_URL = 'https://www.dropbox.com/oauth2/authorize';
const TOKEN_URL = 'https://api.dropboxapi.com/oauth2/token';
const API = 'https://api.dropboxapi.com/2';
const CONTENT = 'https://content.dropboxapi.com/2';
export const SYNC_PATH = '/ledgerly-sync.json';

const TOKENS_KEY = 'ledgerly:dropbox';
const PENDING_KEY = 'ledgerly:dropbox-pending';

interface Tokens {
  refreshToken: string;
  accessToken?: string;
  expiresAt?: number;
}

export class ConflictError extends Error {}
export class AuthError extends Error {
  constructor() {
    super('Dropbox access was revoked or expired. Connect again.');
  }
}

export const isConfigured = () => DROPBOX_APP_KEY.length > 0;

function readTokens(): Tokens | null {
  try {
    const t = JSON.parse(localStorage.getItem(TOKENS_KEY) ?? 'null');
    return t?.refreshToken ? t : null;
  } catch {
    return null;
  }
}
const writeTokens = (t: Tokens | null) => (t ? localStorage.setItem(TOKENS_KEY, JSON.stringify(t)) : localStorage.removeItem(TOKENS_KEY));
export const isConnected = () => readTokens() !== null;

/** The page address Dropbox sends the user back to; must be registered in the Dropbox app. */
export const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function pkce() {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const challenge = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  return { verifier, challenge };
}

/**
 * Start sign-in. With a redirect the browser leaves and comes back with ?code=…; without one
 * (installed iPhone app, whose storage Safari can't reach) Dropbox shows a code to paste instead.
 */
export async function beginAuth(useRedirect: boolean): Promise<string> {
  const { verifier, challenge } = await pkce();
  const state = b64url(crypto.getRandomValues(new Uint8Array(16)));
  localStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, redirect: useRedirect }));
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: DROPBOX_APP_KEY,
    response_type: 'code',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    token_access_type: 'offline', // gives a refresh token so the user stays connected
    ...(useRedirect ? { redirect_uri: redirectUri(), state } : {}),
  }).toString();
  return url.toString();
}

async function exchange(code: string, verifier: string, withRedirect: boolean) {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      code: code.trim(),
      grant_type: 'authorization_code',
      client_id: DROPBOX_APP_KEY,
      code_verifier: verifier,
      ...(withRedirect ? { redirect_uri: redirectUri() } : {}),
    }),
  });
  if (!res.ok) throw new Error('Dropbox didn’t accept that sign-in. Try connecting again.');
  const j = await res.json();
  writeTokens({ refreshToken: j.refresh_token, accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in - 60) * 1000 });
  localStorage.removeItem(PENDING_KEY);
}

/** Finish a redirect sign-in if this page load is Dropbox sending the user back. Returns true if it was. */
export async function completeRedirect(): Promise<boolean> {
  const params = new URLSearchParams(location.search);
  const code = params.get('code');
  const returned = params.get('state');
  const errorParam = params.get('error');
  if (!code && !errorParam) return false;
  // Remove ?code=… from the address bar right away; keep the hash route.
  history.replaceState(null, '', location.pathname + location.hash); // the caller then routes to Settings
  if (errorParam) throw new Error('Dropbox sign-in was cancelled.');
  const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null');
  if (!pending || pending.state !== returned) throw new Error('This sign-in link is out of date. Connect again.');
  await exchange(code!, pending.verifier, true);
  return true;
}

/** Finish a paste-the-code sign-in. */
export async function completeWithCode(code: string) {
  const pending = JSON.parse(localStorage.getItem(PENDING_KEY) ?? 'null');
  if (!pending) throw new Error('Start by tapping “Connect Dropbox”.');
  await exchange(code, pending.verifier, false);
}

async function accessToken(): Promise<string> {
  const t = readTokens();
  if (!t) throw new AuthError();
  if (t.accessToken && t.expiresAt && Date.now() < t.expiresAt) return t.accessToken;
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: t.refreshToken, client_id: DROPBOX_APP_KEY }),
  });
  if (res.status === 400 || res.status === 401) {
    writeTokens(null);
    throw new AuthError();
  }
  if (!res.ok) throw new Error(`Dropbox is unavailable (${res.status}).`);
  const j = await res.json();
  writeTokens({ ...t, accessToken: j.access_token, expiresAt: Date.now() + (j.expires_in - 60) * 1000 });
  return j.access_token;
}

async function call(url: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
  const send = async () => fetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await accessToken()}` } });
  let res = await send();
  if (res.status === 401) {
    // Access token may have expired early: refresh once.
    const t = readTokens();
    if (t) writeTokens({ refreshToken: t.refreshToken });
    res = await send();
    if (res.status === 401) {
      writeTokens(null);
      throw new AuthError();
    }
  }
  return res;
}

/** Dropbox-API-Arg must be ASCII; escape anything else as JSON allows. */
const apiArg = (v: unknown) => JSON.stringify(v).replace(/[\u007f-\uffff]/g, (c) => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));

export async function download(): Promise<{ rev: string; text: string } | null> {
  const res = await call(`${CONTENT}/files/download`, { method: 'POST', headers: { 'Dropbox-API-Arg': apiArg({ path: SYNC_PATH }) } });
  if (res.status === 409) {
    const err = await res.json().catch(() => ({}));
    if (String(err.error_summary ?? '').startsWith('path/not_found')) return null;
    throw new Error('Dropbox couldn’t read the sync file.');
  }
  if (!res.ok) throw new Error(`Dropbox is unavailable (${res.status}).`);
  const meta = JSON.parse(res.headers.get('Dropbox-API-Result') ?? '{}');
  return { rev: meta.rev, text: await res.text() };
}

/** Upload only if the file is still at `rev` (or doesn't exist yet when rev is null). */
export async function upload(text: string, rev: string | null): Promise<string> {
  const res = await call(`${CONTENT}/files/upload`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/octet-stream',
      'Dropbox-API-Arg': apiArg({ path: SYNC_PATH, mode: rev ? { '.tag': 'update', update: rev } : 'add', autorename: false, mute: true }),
    },
    body: text,
  });
  if (res.status === 409) throw new ConflictError('Another device saved first.');
  if (!res.ok) throw new Error(`Dropbox upload failed (${res.status}).`);
  return (await res.json()).rev;
}

export async function accountName(): Promise<string | null> {
  const res = await call(`${API}/users/get_current_account`, { method: 'POST' });
  if (!res.ok) return null;
  const j = await res.json();
  return j.name?.display_name ?? j.email ?? null;
}

export async function deleteSyncFile() {
  const res = await call(`${API}/files/delete_v2`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: SYNC_PATH }) });
  if (!res.ok && res.status !== 409) throw new Error('Couldn’t delete the cloud copy.');
}

/** Forget this device's Dropbox access, and revoke it with Dropbox when online. */
export async function signOut() {
  try {
    await call(`${API}/auth/token/revoke`, { method: 'POST' });
  } catch {
    /* already invalid or offline: forgetting locally is enough */
  }
  writeTokens(null);
  localStorage.removeItem(PENDING_KEY);
}
