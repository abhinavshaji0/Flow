import { gcm } from '@noble/ciphers/aes.js';
import { scryptAsync } from '@noble/hashes/scrypt.js';
import { bytesToHex, hexToBytes, utf8ToBytes } from '@noble/hashes/utils.js';

/**
 * Password-protected backup files.
 *
 * The key comes from a passphrase the user types, never from the phone's
 * Keystore, so a backup can be restored after an uninstall, a lost Keystore key
 * or on a new phone. Forgetting the passphrase means the file cannot be opened.
 *
 * File = JSON envelope:
 *   { format, v, kdf: { name: "scrypt", N, r, p, salt }, cipher: { name: "aes-256-gcm", nonce }, data }
 * data is AES-256-GCM ciphertext + tag (hex). Every envelope field except data is
 * bound in as GCM additional data, so editing the header makes decryption fail.
 */

export const BACKUP_FORMAT = 'richdad-backup';
export const BACKUP_VERSION = 1;
export const MIN_PASSPHRASE_LENGTH = 10; // GUESS: long enough to resist guessing, short enough to type.

// GUESS: N = 2^16 takes about 0.4 s in Node; Hermes has no JIT, so expect a few
// seconds on the phone. Stored in each file, so it can change without breaking old backups.
export const DEFAULT_KDF = { N: 2 ** 16, r: 8, p: 1 } as const;
const MAX_N = 2 ** 20; // refuse absurd values from a tampered file (memory = 128 * N * r bytes)

export type KdfParams = { N: number; r: number; p: number };

export type BackupEnvelope = {
  format: typeof BACKUP_FORMAT;
  v: number;
  kdf: { name: 'scrypt'; salt: string } & KdfParams;
  cipher: { name: 'aes-256-gcm'; nonce: string };
  data: string;
};

export class BackupError extends Error {
  constructor(
    public code: 'weak_passphrase' | 'not_a_backup' | 'unsupported_version' | 'wrong_passphrase_or_damaged',
    message: string,
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

type Random = (n: number) => Uint8Array;

/** UTF-8 decode. Falls back to a manual path where the JS engine has no TextDecoder. */
function bytesToUtf8(b: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') return new TextDecoder('utf-8', { fatal: true }).decode(b);
  let s = '';
  for (let i = 0; i < b.length; i++) s += '%' + b[i].toString(16).padStart(2, '0');
  return decodeURIComponent(s);
}

const deriveKey = (passphrase: string, salt: Uint8Array, kdf: KdfParams, onProgress?: (f: number) => void) =>
  scryptAsync(utf8ToBytes(passphrase.normalize('NFKC')), salt, { ...kdf, dkLen: 32, onProgress });

const additionalData = (e: Omit<BackupEnvelope, 'data'>) =>
  utf8ToBytes(JSON.stringify([e.format, e.v, e.kdf.name, e.kdf.N, e.kdf.r, e.kdf.p, e.kdf.salt, e.cipher.name, e.cipher.nonce]));

export async function encryptBackup(
  plaintext: string,
  passphrase: string,
  random: Random,
  opts: { kdf?: KdfParams; onProgress?: (f: number) => void } = {},
): Promise<string> {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) {
    throw new BackupError('weak_passphrase', `Use at least ${MIN_PASSPHRASE_LENGTH} characters`);
  }
  const kdf = opts.kdf ?? DEFAULT_KDF;
  const salt = random(16);
  const nonce = random(12);
  const header: Omit<BackupEnvelope, 'data'> = {
    format: BACKUP_FORMAT,
    v: BACKUP_VERSION,
    kdf: { name: 'scrypt', ...kdf, salt: bytesToHex(salt) },
    cipher: { name: 'aes-256-gcm', nonce: bytesToHex(nonce) },
  };
  const key = await deriveKey(passphrase, salt, kdf, opts.onProgress);
  const sealed = gcm(key, nonce, additionalData(header)).encrypt(utf8ToBytes(plaintext));
  key.fill(0);
  return JSON.stringify({ ...header, data: bytesToHex(sealed) } satisfies BackupEnvelope);
}

export function parseEnvelope(fileText: string): BackupEnvelope {
  let e: BackupEnvelope;
  try {
    e = JSON.parse(fileText);
  } catch {
    throw new BackupError('not_a_backup', 'This is not a Flow backup file');
  }
  if (e?.format !== BACKUP_FORMAT) throw new BackupError('not_a_backup', 'This is not a Flow backup file');
  if (e.v !== BACKUP_VERSION || e.kdf?.name !== 'scrypt' || e.cipher?.name !== 'aes-256-gcm') {
    throw new BackupError('unsupported_version', 'This backup was made by a newer version of the app');
  }
  const { N, r, p } = e.kdf;
  const okInt = (x: unknown, max: number) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= max;
  if (!okInt(N, MAX_N) || (N & (N - 1)) !== 0 || !okInt(r, 32) || !okInt(p, 16) ||
      !/^[0-9a-f]{32}$/.test(e.kdf.salt) || !/^[0-9a-f]{24}$/.test(e.cipher.nonce) ||
      typeof e.data !== 'string' || !/^[0-9a-f]*$/.test(e.data) || e.data.length % 2 !== 0) {
    throw new BackupError('not_a_backup', 'The backup file is damaged');
  }
  return e;
}

export async function decryptBackup(
  fileText: string,
  passphrase: string,
  opts: { onProgress?: (f: number) => void } = {},
): Promise<string> {
  const e = parseEnvelope(fileText);
  const key = await deriveKey(passphrase, hexToBytes(e.kdf.salt), e.kdf, opts.onProgress);
  try {
    const { data, ...header } = e;
    const plain = gcm(key, hexToBytes(e.cipher.nonce), additionalData(header)).decrypt(hexToBytes(data));
    return bytesToUtf8(plain);
  } catch {
    // GCM can't tell a wrong passphrase from a damaged file.
    throw new BackupError('wrong_passphrase_or_damaged', 'Wrong passphrase, or the file is damaged');
  } finally {
    key.fill(0);
  }
}
