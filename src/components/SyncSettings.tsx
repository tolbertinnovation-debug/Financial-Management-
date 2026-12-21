import { FormEvent, useEffect, useState } from 'react';
import { cancelConnect, connect, disconnect, submitCode, submitPassphrase, syncNow, useSyncStatus } from '../sync/engine';
import { WrongPassphraseError } from '../sync/crypto';
import { Field } from './ui';

const MIN_LENGTH = 10;

export function timeAgo(ms: number | null): string {
  if (!ms) return 'never';
  const s = Math.round((Date.now() - ms) / 1000);
  if (s < 45) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(ms).toLocaleDateString();
}

/** Re-render every 30s so "2 min ago" stays true. */
function useTick() {
  const [, set] = useState(0);
  useEffect(() => {
    const id = setInterval(() => set((n) => n + 1), 30000);
    return () => clearInterval(id);
  }, []);
}

export function SyncSettings() {
  const s = useSyncStatus();
  useTick();
  if (!s.configured) return null;

  return (
    <section className="card settings-section" aria-labelledby="sync-title">
      <h2 className="card-title" id="sync-title">Cloud sync</h2>
      {s.phase === 'off' && <Off error={s.error} />}
      {s.phase === 'awaiting-code' && <PasteCode error={s.error} />}
      {s.phase === 'needs-passphrase' && <Passphrase cloudExists={s.cloudExists} error={s.error} account={s.account} />}
      {(s.phase === 'idle' || s.phase === 'syncing' || s.phase === 'error') && <Connected />}
    </section>
  );
}

function Off({ error }: { error: string | null }) {
  return (
    <>
      <p className="m0">
        Keep your phone and computer in sync through your own Dropbox. Your data is encrypted on this device with a passphrase only you know,
        so Dropbox stores a file it can’t read.
      </p>
      <ul className="small muted sync-points">
        <li>Ledgerly gets its own app folder in your Dropbox and can’t see your other files.</li>
        <li>Use the same passphrase on each device. If you forget it, the cloud copy can’t be opened, but your data on each device is unaffected.</li>
      </ul>
      {error && <p className="error" role="alert">{error}</p>}
      <button className="btn primary" onClick={() => void connect()}>Connect Dropbox</button>
    </>
  );
}

function PasteCode({ error }: { error: string | null }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="form"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        await submitCode(code);
        setBusy(false);
      }}
    >
      <p className="m0">
        Dropbox opened in your browser. Sign in, tap <strong>Allow</strong>, then copy the code it shows and paste it here.
      </p>
      <Field label="Code from Dropbox">
        <input value={code} onChange={(e) => setCode(e.target.value)} autoComplete="one-time-code" autoFocus required />
      </Field>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn" onClick={cancelConnect}>Cancel</button>
        <button className="btn primary" disabled={busy || !code.trim()}>{busy ? 'Connecting…' : 'Connect'}</button>
      </div>
    </form>
  );
}

function Passphrase({ cloudExists, error, account }: { cloudExists: boolean | null; error: string | null; account: string | null }) {
  const [pass, setPass] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');
  const creating = cloudExists === false;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLocalError('');
    if (creating && pass.length < MIN_LENGTH) return setLocalError(`Use at least ${MIN_LENGTH} characters. A short sentence works well.`);
    if (creating && pass !== confirm) return setLocalError('The two passphrases don’t match.');
    setBusy(true);
    try {
      await submitPassphrase(pass);
    } catch (err) {
      setLocalError(err instanceof WrongPassphraseError ? 'That passphrase doesn’t match the one used on your other device.' : (err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (cloudExists === null && !error) return <p className="muted m0">Checking your Dropbox…</p>;

  return (
    <form className="form" onSubmit={submit}>
      <p className="m0">
        {account ? <>Connected to Dropbox as <strong>{account}</strong>. </> : 'Connected to Dropbox. '}
        {creating
          ? 'Create a passphrase to encrypt your data. You’ll enter the same one on your other devices.'
          : 'Enter the passphrase you chose on your other device to unlock your synced data.'}
      </p>
      <Field label={creating ? 'New sync passphrase' : 'Sync passphrase'} hint={creating ? `At least ${MIN_LENGTH} characters. It can’t be recovered if you forget it.` : undefined}>
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete={creating ? 'new-password' : 'current-password'} autoFocus required />
      </Field>
      {creating && (
        <Field label="Type it again">
          <input type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required />
        </Field>
      )}
      {(localError || error) && <p className="error" role="alert">{localError || error}</p>}
      <div className="form-actions">
        <button type="button" className="btn" onClick={() => void disconnect({ deleteCloudCopy: false })}>Cancel</button>
        <button className="btn primary" disabled={busy}>
          {busy ? 'Unlocking…' : creating ? 'Turn on sync' : 'Unlock and sync'}
        </button>
      </div>
    </form>
  );
}

function Connected() {
  const s = useSyncStatus();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <div className="sync-status" role="status">
        {s.phase === 'syncing' ? (
          <span>⟳ Syncing…</span>
        ) : s.phase === 'error' ? (
          <span className="error">! {s.error}</span>
        ) : s.offline ? (
          <span className="muted">● Offline. Changes are saved here and will sync when you’re back online.</span>
        ) : (
          <span className="ok">✓ Synced {timeAgo(s.lastSyncAt)}</span>
        )}
      </div>
      <p className="small muted m0">
        {s.account ? <>Dropbox: <strong>{s.account}</strong> · </> : null}
        End-to-end encrypted. Changes sync automatically a few seconds after you make them.
      </p>
      <div className="row gap wrap mt">
        <button className="btn" onClick={() => void syncNow()} disabled={s.phase === 'syncing'}>Sync now</button>
        {!confirming ? (
          <button className="btn" onClick={() => setConfirming(true)}>Turn off sync…</button>
        ) : (
          <div className="sync-off">
            <p className="small m0">Your data stays on this device either way.</p>
            <div className="row gap wrap">
              <button className="btn" onClick={() => void disconnect({ deleteCloudCopy: false })}>Disconnect this device</button>
              <button
                className="btn danger"
                onClick={() =>
                  confirm('Delete the encrypted copy from Dropbox? Other devices will stop syncing until you set sync up again.') &&
                  void disconnect({ deleteCloudCopy: true })
                }
              >
                Delete cloud copy too
              </button>
              <button className="btn" onClick={() => setConfirming(false)}>Keep syncing</button>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
