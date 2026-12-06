import { createDecipheriv, randomBytes as nodeRandom, scryptSync } from 'node:crypto';

import { BackupError, decryptBackup, encryptBackup, parseEnvelope, DEFAULT_KDF } from '../backup-crypto';

// Small scrypt cost so tests stay fast; the app uses DEFAULT_KDF.
const FAST = { N: 1024, r: 8, p: 1 };
const rnd = (n: number) => new Uint8Array(nodeRandom(n));
const PASS = 'correct horse battery';

describe('backup encryption', () => {
  it('round-trips, including non-ASCII text', async () => {
    const plain = JSON.stringify({ note: 'चाय ₹10 · café' });
    const file = await encryptBackup(plain, PASS, rnd, { kdf: FAST });
    expect(await decryptBackup(file, PASS)).toBe(plain);
  });

  it('does not contain the plaintext', async () => {
    const file = await encryptBackup('Ravi owes 50000', PASS, rnd, { kdf: FAST });
    expect(file).not.toContain('Ravi');
    expect(file).not.toContain('50000');
  });

  it('uses a fresh salt and nonce every time', async () => {
    const a = parseEnvelope(await encryptBackup('x', PASS, rnd, { kdf: FAST }));
    const b = parseEnvelope(await encryptBackup('x', PASS, rnd, { kdf: FAST }));
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.nonce).not.toBe(b.cipher.nonce);
    expect(a.data).not.toBe(b.data);
  });

  it('rejects a wrong passphrase', async () => {
    const file = await encryptBackup('x', PASS, rnd, { kdf: FAST });
    await expect(decryptBackup(file, 'wrong passphrase')).rejects.toMatchObject({ code: 'wrong_passphrase_or_damaged' });
  });

  it('rejects a changed byte in the data', async () => {
    const e = JSON.parse(await encryptBackup('hello world', PASS, rnd, { kdf: FAST }));
    e.data = (e.data[0] === '0' ? '1' : '0') + e.data.slice(1);
    await expect(decryptBackup(JSON.stringify(e), PASS)).rejects.toBeInstanceOf(BackupError);
  });

  it('rejects an edited header (bound as additional data)', async () => {
    const e = JSON.parse(await encryptBackup('hello', PASS, rnd, { kdf: FAST }));
    e.kdf.p = 2;
    await expect(decryptBackup(JSON.stringify(e), PASS)).rejects.toMatchObject({ code: 'wrong_passphrase_or_damaged' });
  });

  it('refuses short passphrases', async () => {
    await expect(encryptBackup('x', 'short', rnd, { kdf: FAST })).rejects.toMatchObject({ code: 'weak_passphrase' });
  });

  it('refuses files that are not backups, newer versions and absurd scrypt costs', async () => {
    await expect(decryptBackup('not json', PASS)).rejects.toMatchObject({ code: 'not_a_backup' });
    await expect(decryptBackup('{"format":"other"}', PASS)).rejects.toMatchObject({ code: 'not_a_backup' });
    const e = JSON.parse(await encryptBackup('x', PASS, rnd, { kdf: FAST }));
    await expect(decryptBackup(JSON.stringify({ ...e, v: 2 }), PASS)).rejects.toMatchObject({ code: 'unsupported_version' });
    await expect(decryptBackup(JSON.stringify({ ...e, kdf: { ...e.kdf, N: 2 ** 30 } }), PASS)).rejects.toMatchObject({ code: 'not_a_backup' });
  });

  it('is standard scrypt + AES-256-GCM (decrypts with Node crypto alone)', async () => {
    const file = await encryptBackup('interop ₹', PASS, rnd, { kdf: FAST });
    const e = JSON.parse(file);
    const key = scryptSync(PASS, Buffer.from(e.kdf.salt, 'hex'), 32, { N: e.kdf.N, r: e.kdf.r, p: e.kdf.p });
    const all = Buffer.from(e.data, 'hex');
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(e.cipher.nonce, 'hex'));
    d.setAAD(Buffer.from(JSON.stringify([e.format, e.v, e.kdf.name, e.kdf.N, e.kdf.r, e.kdf.p, e.kdf.salt, e.cipher.name, e.cipher.nonce])));
    d.setAuthTag(all.subarray(all.length - 16));
    expect(Buffer.concat([d.update(all.subarray(0, all.length - 16)), d.final()]).toString('utf8')).toBe('interop ₹');
  });

  it('defaults to a real scrypt cost', () => {
    expect(DEFAULT_KDF.N).toBeGreaterThanOrEqual(2 ** 16);
  });

  it('decodes text on engines without TextDecoder', async () => {
    const file = await encryptBackup('चाय ₹10', PASS, rnd, { kdf: FAST });
    const saved = globalThis.TextDecoder;
    // @ts-expect-error simulating an engine without TextDecoder
    delete globalThis.TextDecoder;
    try {
      expect(await decryptBackup(file, PASS)).toBe('चाय ₹10');
    } finally {
      globalThis.TextDecoder = saved;
    }
  });
});
