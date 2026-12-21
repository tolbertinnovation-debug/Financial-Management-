/**
 * Keeps this device's sync key in IndexedDB. The key is a non-extractable CryptoKey: the browser
 * can use it to encrypt and decrypt, but its bytes can never be read out, even by this app.
 */
export interface StoredKey {
  key: CryptoKey;
  salt: string;
  iterations: number;
}

const DB = 'ledgerly';
const STORE = 'keys';
const ID = 'sync';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result as T);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export const loadKey = () => run<StoredKey | undefined>('readonly', (s) => s.get(ID));
export const saveKey = (k: StoredKey) => run<void>('readwrite', (s) => s.put(k, ID));
export const clearKey = () => run<void>('readwrite', (s) => s.delete(ID));
