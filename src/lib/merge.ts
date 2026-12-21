import { AppState } from '../types';

/** The record lists that sync record-by-record. */
export const COLLECTIONS = ['accounts', 'transactions', 'budgets', 'goals', 'recurring'] as const;
type Collection = (typeof COLLECTIONS)[number];
type AnyRecord = { id: string; updatedAt?: number };

/** Deletions older than this are forgotten, to keep the sync file small. */
const TOMBSTONE_TTL = 365 * 24 * 60 * 60 * 1000;

const byDateDescThenId = (a: { date: string; id: string }, b: { date: string; id: string }) =>
  b.date.localeCompare(a.date) || a.id.localeCompare(b.id);

/** Posted by a recurring rule; the same occurrence always gets the same id on every device. */
const isRecurringPosting = (id: string) => id.startsWith('rec:');

/**
 * Record what an action changed: records that are new objects get `updatedAt = now`, records that
 * disappeared get a deletion entry, and a change to settings/categories stamps `prefsUpdatedAt`.
 * Relies on the reducer keeping unchanged records as the same objects (it does: it only maps/filters).
 */
export function trackChanges(prev: AppState, next: AppState, now: number): AppState {
  if (prev === next) return next;
  // Keep earlier deletions even when the whole state is replaced (restore, erase).
  let deleted = next.deleted === prev.deleted ? prev.deleted ?? {} : { ...prev.deleted, ...next.deleted };
  let deletedChanged = next.deleted !== prev.deleted;
  const out = { ...next } as AppState;

  for (const key of COLLECTIONS) {
    const before = prev[key] as AnyRecord[];
    const after = next[key] as AnyRecord[];
    if (before === after) continue;
    const old = new Map(before.map((r) => [r.id, r]));
    const ids = new Set<string>();
    let changed = false;
    const stamped = after.map((r) => {
      ids.add(r.id);
      if (old.get(r.id) === r) return r;
      changed = true;
      return { ...r, updatedAt: now };
    });
    if (changed) (out as Record<Collection, AnyRecord[]>)[key] = stamped;
    for (const id of old.keys()) {
      if (!ids.has(id)) {
        if (!deletedChanged) deleted = { ...deleted };
        deleted[id] = now;
        deletedChanged = true;
      }
    }
  }
  if (deletedChanged) out.deleted = deleted;
  if (prev.settings !== next.settings || prev.categories !== next.categories) out.prefsUpdatedAt = now;
  return out;
}

function mergeList<T extends AnyRecord>(a: T[], b: T[], deleted: Record<string, number>, key: Collection): T[] {
  const map = new Map<string, T>();
  for (const r of [...a, ...b]) {
    const cur = map.get(r.id);
    if (!cur || (r.updatedAt ?? 0) > (cur.updatedAt ?? 0)) map.set(r.id, r);
  }
  if (key === 'recurring') {
    // Whichever copy of a rule wins, never move it back to an occurrence it already posted.
    for (const r of [...a, ...b] as unknown as { id: string; lastPosted?: string }[]) {
      const cur = map.get(r.id) as unknown as { lastPosted?: string };
      if (r.lastPosted && (!cur.lastPosted || r.lastPosted > cur.lastPosted)) {
        map.set(r.id, { ...(cur as unknown as T), lastPosted: r.lastPosted });
      }
    }
  }
  const out = [...map.values()].filter((r) => {
    const gone = deleted[r.id];
    if (gone === undefined) return true;
    // A deleted recurring posting stays deleted even if another device re-posted it later.
    if (isRecurringPosting(r.id)) return false;
    return (r.updatedAt ?? 0) > gone;
  });
  if (key === 'transactions') (out as unknown as { date: string; id: string }[]).sort(byDateDescThenId);
  else out.sort((x, y) => x.id.localeCompare(y.id));
  return out;
}

/** Combine two copies of the data (e.g. this device and the cloud). Symmetric: merge(a,b) equals merge(b,a). */
export function mergeStates(a: AppState, b: AppState, now = Date.now()): AppState {
  const deleted: Record<string, number> = {};
  for (const src of [a.deleted ?? {}, b.deleted ?? {}]) {
    for (const [id, t] of Object.entries(src)) {
      if (now - t < TOMBSTONE_TTL && t > (deleted[id] ?? 0)) deleted[id] = t;
    }
  }
  const pa = a.prefsUpdatedAt ?? 0;
  const pb = b.prefsUpdatedAt ?? 0;
  // Ties break by content so both devices pick the same winner.
  const prefs = pa > pb || (pa === pb && stableStringify([a.settings, a.categories]) >= stableStringify([b.settings, b.categories])) ? a : b;
  return {
    version: 1,
    accounts: mergeList(a.accounts, b.accounts, deleted, 'accounts'),
    transactions: mergeList(a.transactions, b.transactions, deleted, 'transactions'),
    budgets: mergeList(a.budgets, b.budgets, deleted, 'budgets'),
    goals: mergeList(a.goals, b.goals, deleted, 'goals'),
    recurring: mergeList(a.recurring, b.recurring, deleted, 'recurring'),
    categories: prefs.categories,
    settings: prefs.settings,
    prefsUpdatedAt: Math.max(pa, pb) || undefined,
    deleted,
  };
}

/** JSON with object keys sorted, so equal data always produces the same string. */
export function stableStringify(v: unknown): string {
  return JSON.stringify(v, (_k, val) =>
    val && typeof val === 'object' && !Array.isArray(val)
      ? Object.fromEntries(Object.keys(val).sort().map((k) => [k, (val as Record<string, unknown>)[k]]))
      : val,
  );
}

/** Whether two copies hold the same data, ignoring list order and key order. */
export function sameData(a: AppState, b: AppState): boolean {
  const norm = (s: AppState) => {
    const sorted = Object.fromEntries(
      COLLECTIONS.map((k) => {
        const list = [...(s[k] as AnyRecord[])];
        return [k, k === 'transactions' ? (list as unknown as { date: string; id: string }[]).sort(byDateDescThenId) : list.sort((x, y) => x.id.localeCompare(y.id))];
      }),
    );
    return stableStringify({ ...s, ...sorted, deleted: s.deleted ?? {}, prefsUpdatedAt: s.prefsUpdatedAt ?? 0 });
  };
  return norm(a) === norm(b);
}
