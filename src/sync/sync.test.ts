import { describe, expect, it } from 'vitest';
import { mergeStates, sameData } from '../lib/merge';
import { emptyState, reducer } from '../store';
import { Account, AppState, RecurringRule, Transaction } from '../types';
import { decrypt, deriveKey, encrypt, newSalt, parseEnvelope, WrongPassphraseError } from './crypto';

const acc = (id: string): Account => ({ id, name: id, type: 'checking', openingBalance: 0 });
const tx = (id: string, p: Partial<Transaction> = {}): Transaction => ({
  id,
  date: '2026-03-10',
  description: id,
  amount: 100,
  type: 'expense',
  category: 'Other',
  accountId: 'a',
  ...p,
});

/** A device whose clock we control, so "newer" is deterministic in tests. */
function device(start: AppState) {
  let state = start;
  let t = 1_000;
  const realNow = Date.now;
  return {
    get state() {
      return state;
    },
    at(time: number) {
      t = time;
      return this;
    },
    do(action: Parameters<typeof reducer>[1]) {
      Date.now = () => t;
      try {
        state = reducer(state, action);
      } finally {
        Date.now = realNow;
      }
      return this;
    },
  };
}

describe('change tracking', () => {
  it('stamps only the records that changed and records deletions', () => {
    const d = device(emptyState())
      .at(100).do({ type: 'upsertAccount', account: acc('a') })
      .at(200).do({ type: 'addTxs', txs: [tx('t1'), tx('t2')] })
      .at(300).do({ type: 'upsertTx', tx: tx('t1', { amount: 5 }) })
      .at(400).do({ type: 'deleteTx', id: 't2' });
    const s = d.state;
    expect(s.accounts[0].updatedAt).toBe(100);
    expect(s.transactions.map((t) => [t.id, t.updatedAt])).toEqual([['t1', 300]]);
    expect(s.deleted).toEqual({ t2: 400 });
  });

  it('records deletions when the whole state is replaced (erase all)', () => {
    const d = device(emptyState()).at(100).do({ type: 'upsertAccount', account: acc('a') }).at(500).do({ type: 'replace', state: emptyState() });
    expect(d.state.deleted).toEqual({ a: 500 });
  });

  it('stamps settings and categories as one unit', () => {
    const d = device(emptyState()).at(700).do({ type: 'settings', settings: { currency: 'EUR' } });
    expect(d.state.prefsUpdatedAt).toBe(700);
  });
});

describe('merging two devices', () => {
  const base = device(emptyState()).at(100).do({ type: 'upsertAccount', account: acc('a') }).do({ type: 'addTxs', txs: [tx('t1'), tx('t2')] }).state;

  it('keeps edits made on each device, newest edit per record wins', () => {
    const phone = device(base).at(200).do({ type: 'upsertTx', tx: tx('t1', { amount: 111 }) }).at(210).do({ type: 'addTxs', txs: [tx('p1')] });
    const laptop = device(base).at(300).do({ type: 'upsertTx', tx: tx('t1', { amount: 333 }) }).at(305).do({ type: 'addTxs', txs: [tx('l1')] });
    const m = mergeStates(phone.state, laptop.state, 1_000);
    expect(m.transactions.find((t) => t.id === 't1')?.amount).toBe(333);
    expect(m.transactions.map((t) => t.id).sort()).toEqual(['l1', 'p1', 't1', 't2']);
  });

  it('is symmetric and repeatable', () => {
    const a = device(base).at(200).do({ type: 'deleteTx', id: 't1' }).state;
    const b = device(base).at(250).do({ type: 'settings', settings: { theme: 'dark' } }).state;
    const ab = mergeStates(a, b, 1_000);
    expect(sameData(ab, mergeStates(b, a, 1_000))).toBe(true);
    expect(sameData(mergeStates(ab, ab, 1_000), ab)).toBe(true);
    expect(ab.settings.theme).toBe('dark');
  });

  it('a deletion on one device removes the record on the other', () => {
    const phone = device(base).at(200).do({ type: 'deleteTx', id: 't2' });
    const m = mergeStates(phone.state, base, 1_000);
    expect(m.transactions.map((t) => t.id)).toEqual(['t1']);
  });

  it('an edit made after the deletion brings the record back', () => {
    const phone = device(base).at(200).do({ type: 'deleteTx', id: 't2' });
    const laptop = device(base).at(300).do({ type: 'upsertTx', tx: tx('t2', { amount: 9 }) });
    expect(mergeStates(phone.state, laptop.state, 1_000).transactions.find((t) => t.id === 't2')?.amount).toBe(9);
  });

  it('applyRemote merges into the current state and is a no-op when nothing is new', () => {
    const phone = device(base).at(200).do({ type: 'addTxs', txs: [tx('p1')] });
    const laptop = device(base).do({ type: 'applyRemote', state: phone.state });
    expect(laptop.state.transactions.map((t) => t.id).sort()).toEqual(['p1', 't1', 't2']);
    const again = reducer(laptop.state, { type: 'applyRemote', state: phone.state });
    expect(again).toBe(laptop.state);
  });
});

describe('recurring bills on two devices', () => {
  const rule: RecurringRule = {
    id: 'rent',
    description: 'Rent',
    amount: 150000,
    type: 'expense',
    category: 'Housing',
    accountId: 'a',
    frequency: 'monthly',
    startDate: '2026-01-05',
    lastPosted: '2026-01-05',
    active: true,
  };
  const base = device(emptyState()).at(100).do({ type: 'upsertAccount', account: acc('a') }).do({ type: 'upsertRule', rule }).state;

  it('both devices posting the same bill produce one transaction after sync', () => {
    const phone = device(base).at(200).do({ type: 'runRecurring', today: '2026-03-06' });
    const laptop = device(base).at(300).do({ type: 'runRecurring', today: '2026-03-07' });
    const m = mergeStates(phone.state, laptop.state, 1_000);
    expect(m.transactions.map((t) => t.date)).toEqual(['2026-03-05', '2026-02-05']);
    // and the rule does not post them a third time
    expect(reducer(m, { type: 'runRecurring', today: '2026-03-07' }).transactions).toHaveLength(2);
  });

  it('a deleted bill stays deleted even if the other device posted it later', () => {
    const phone = device(base).at(200).do({ type: 'runRecurring', today: '2026-02-06' }).at(250).do({ type: 'deleteTx', id: 'rec:rent:2026-02-05' });
    const laptop = device(base).at(900).do({ type: 'runRecurring', today: '2026-02-06' });
    expect(mergeStates(phone.state, laptop.state, 1_000).transactions).toHaveLength(0);
  });

  it('the merged rule never moves back to an occurrence it already posted', () => {
    const phone = device(base).at(200).do({ type: 'runRecurring', today: '2026-04-06' }); // lastPosted Apr 5
    const laptop = device(base).at(300).do({ type: 'upsertRule', rule: { ...rule, amount: 160000 } }); // newer edit, older lastPosted
    const merged = mergeStates(phone.state, laptop.state, 1_000).recurring[0];
    expect(merged.amount).toBe(160000);
    expect(merged.lastPosted).toBe('2026-04-05');
  });
});

describe('encryption', () => {
  it('round-trips and rejects a wrong passphrase', async () => {
    const salt = newSalt();
    const key = await deriveKey('correct horse battery staple', salt, 1000);
    const env = parseEnvelope(JSON.stringify(await encrypt({ hello: 'world', n: 42 }, key, salt, 1000)));
    expect(env.data).not.toContain('world');
    expect(await decrypt(env, await deriveKey('correct horse battery staple', env.kdf.salt, 1000))).toEqual({ hello: 'world', n: 42 });
    await expect(decrypt(env, await deriveKey('wrong passphrase!', env.kdf.salt, 1000))).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('uses a fresh IV for every upload', async () => {
    const salt = newSalt();
    const key = await deriveKey('pw-pw-pw-pw', salt, 1000);
    const [a, b] = await Promise.all([encrypt({ x: 1 }, key, salt, 1000), encrypt({ x: 1 }, key, salt, 1000)]);
    expect(a.iv).not.toBe(b.iv);
    expect(a.data).not.toBe(b.data);
  });

  it('detects a tampered file', async () => {
    const salt = newSalt();
    const key = await deriveKey('pw-pw-pw-pw', salt, 1000);
    const env = await encrypt({ x: 1 }, key, salt, 1000);
    const bytes = Uint8Array.from(atob(env.data), (c) => c.charCodeAt(0));
    bytes[0] ^= 1;
    await expect(decrypt({ ...env, data: btoa(String.fromCharCode(...bytes)) }, key)).rejects.toBeInstanceOf(WrongPassphraseError);
  });

  it('rejects files that are not Ledgerly sync files', () => {
    expect(() => parseEnvelope('{"hello":1}')).toThrow(/sync file/);
  });
});
