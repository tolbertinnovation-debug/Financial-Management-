/**
 * End-to-end encryption for the cloud copy. Uses only the browser's Web Crypto API.
 *
 * passphrase --PBKDF2-SHA256 (600k rounds, random salt)--> AES-256-GCM key
 * Each upload gets a fresh random 96-bit IV. The salt travels in the file so every device that
 * knows the passphrase derives the same key. The passphrase itself is never stored or sent.
 */

export const KDF_ITERATIONS = 600_000;
const FORMAT = 'ledgerly-sync';

export interface Envelope {
  format: typeof FORMAT;
  v: 1;
  kdf: { name: 'PBKDF2'; hash: 'SHA-256'; iterations: number; salt: string };
  cipher: 'AES-GCM';
  iv: string;
  data: string;
}

export class WrongPassphraseError extends Error {
  constructor() {
    super('That passphrase doesn’t unlock the cloud copy.');
  }
}

const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export function newSalt(): string {
  return b64(crypto.getRandomValues(new Uint8Array(16)));
}

/** Derive the key. Non-extractable: it can encrypt and decrypt but can never be read out. */
export async function deriveKey(passphrase: string, salt: string, iterations = KDF_ITERATIONS): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(passphrase.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encrypt(value: unknown, key: CryptoKey, salt: string, iterations = KDF_ITERATIONS): Promise<Envelope> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(value));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain));
  return { format: FORMAT, v: 1, kdf: { name: 'PBKDF2', hash: 'SHA-256', iterations, salt }, cipher: 'AES-GCM', iv: b64(iv), data: b64(data) };
}

export async function decrypt(env: Envelope, key: CryptoKey): Promise<unknown> {
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(env.iv) }, key, unb64(env.data));
  } catch {
    // AES-GCM authenticates: a wrong key (or tampered file) always fails here.
    throw new WrongPassphraseError();
  }
  return JSON.parse(new TextDecoder().decode(plain));
}

export function parseEnvelope(text: string): Envelope {
  const env = JSON.parse(text) as Envelope;
  if (env?.format !== FORMAT || env.v !== 1 || env.cipher !== 'AES-GCM' || !env.kdf?.salt || !env.iv || !env.data) {
    throw new Error('The cloud file isn’t a Ledgerly sync file.');
  }
  return env;
}
