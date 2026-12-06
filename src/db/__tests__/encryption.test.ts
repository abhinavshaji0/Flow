import { DatabaseSync } from 'node:sqlite';

import type { MigratableDb } from '../database';
import { applyDbKey, DB_KEY_NAME, getOrCreateDbKey, type KeyStore } from '../encryption';

function memStore(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  const store: KeyStore = {
    getItemAsync: async (k) => m.get(k) ?? null,
    setItemAsync: async (k, v) => void m.set(k, v),
  };
  return { store, m };
}

const KEY = 'ab'.repeat(32);

describe('getOrCreateDbKey', () => {
  it('creates a 256-bit key once and reuses it', async () => {
    const { store, m } = memStore();
    let calls = 0;
    const rnd = (n: number) => { calls++; return Uint8Array.from({ length: n }, (_, i) => i); };
    const k1 = await getOrCreateDbKey(store, rnd);
    const k2 = await getOrCreateDbKey(store, rnd);
    expect(k1).toMatch(/^[0-9a-f]{64}$/);
    expect(k2).toBe(k1);
    expect(m.get(DB_KEY_NAME)).toBe(k1);
    expect(calls).toBe(1);
  });

  it('rejects a malformed stored key instead of using it in SQL', async () => {
    const { store } = memStore({ [DB_KEY_NAME]: `x'; DROP TABLE transactions;--` });
    await expect(getOrCreateDbKey(store, () => new Uint8Array(32))).rejects.toThrow(/malformed/);
  });
});

/** Records statements; pretends to be a SQLCipher build when `cipher` is set. */
function fakeDb(cipher: string | null) {
  const log: string[] = [];
  const db: MigratableDb = {
    async execAsync(s) { log.push(s); },
    async getFirstAsync<T>(s: string) {
      log.push(s);
      return (s === 'PRAGMA cipher_version' ? (cipher ? { cipher_version: cipher } : null) : { n: 0 }) as T;
    },
    async runAsync() { return undefined; },
    async withTransactionAsync(task) { await task(); },
  };
  return { db, log };
}

describe('applyDbKey', () => {
  it('keys the connection first, then checks SQLCipher is really there', async () => {
    const { db, log } = fakeDb('4.6.1 community');
    await applyDbKey(db, KEY);
    expect(log[0]).toBe(`PRAGMA key = "x'${KEY}'"`);
    expect(log[1]).toBe('PRAGMA cipher_version');
  });

  it('refuses to open when the build has no SQLCipher (key silently ignored)', async () => {
    const { db } = fakeDb(null);
    await expect(applyDbKey(db, KEY)).rejects.toThrow(/no SQLCipher/);
  });

  it('refuses plain SQLite for real, not only in a fake', async () => {
    const raw = new DatabaseSync(':memory:');
    const db: MigratableDb = {
      async execAsync(s) { raw.exec(s); },
      async getFirstAsync<T>(s: string) { return (raw.prepare(s).get() as T | undefined) ?? null; },
      async runAsync(s, ...p) { return raw.prepare(s).run(...p); },
      async withTransactionAsync(t) { await t(); },
    };
    await expect(applyDbKey(db, KEY)).rejects.toThrow(/no SQLCipher/);
  });

  it('never interpolates anything but 64 hex characters', async () => {
    const { db, log } = fakeDb('4.6.1');
    await expect(applyDbKey(db, `${KEY}"; ATTACH 'x' AS y;--`)).rejects.toThrow(/64 lowercase hex/);
    expect(log).toHaveLength(0);
  });
});
