import type { MigratableDb } from './database';

/** Where the database key is kept. expo-secure-store in the app (Android Keystore backed). */
export interface KeyStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

export const DB_KEY_NAME = 'richdad_db_key_v1';
const KEY_HEX = /^[0-9a-f]{64}$/;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * Returns the 256-bit database key as 64 hex characters, creating and storing it
 * on first launch. If the stored key is ever lost (e.g. the Keystore was reset),
 * the database cannot be opened again: manual exports are the only recovery.
 */
export async function getOrCreateDbKey(
  store: KeyStore,
  randomBytes: (n: number) => Uint8Array,
): Promise<string> {
  const existing = await store.getItemAsync(DB_KEY_NAME);
  if (existing != null) {
    if (!KEY_HEX.test(existing)) throw new Error('Stored database key is malformed');
    return existing;
  }
  const bytes = randomBytes(32);
  if (bytes.length !== 32) throw new Error('Random source returned the wrong length');
  const key = toHex(bytes);
  await store.setItemAsync(DB_KEY_NAME, key);
  return key;
}

/**
 * Unlocks a SQLCipher database. Must run before any other statement on the
 * connection, including the WAL pragma in migrateDbIfNeeded.
 *
 * Refuses to continue when the build has no SQLCipher: there `PRAGMA key` is
 * silently ignored and the ledger would be written unencrypted.
 */
export async function applyDbKey(db: MigratableDb, keyHex: string): Promise<void> {
  // PRAGMA can't take bound params; the key is checked to be exactly 64 hex chars.
  if (!KEY_HEX.test(keyHex)) throw new Error('Database key must be 64 lowercase hex characters');
  // A raw key (x'...') skips SQLCipher's passphrase stretching: the key is already random.
  await db.execAsync(`PRAGMA key = "x'${keyHex}'"`);

  const cipher = await db.getFirstAsync<{ cipher_version: string }>('PRAGMA cipher_version');
  if (!cipher?.cipher_version) {
    throw new Error('This build has no SQLCipher; refusing to open the database unencrypted');
  }
  // Fails with "file is not a database" when the key is wrong or the file is
  // an old unencrypted database.
  await db.getFirstAsync('SELECT count(*) AS n FROM sqlite_master');
}
