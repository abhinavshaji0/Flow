import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';

import { migrateDbIfNeeded } from '../../database';
import { SCHEMA_VERSION } from '../../schema';
import { BACKUP_TABLES, createSnapshot, restoreSnapshot, RestoreError, type BackupDb } from '../backup';
import { decryptBackup, encryptBackup } from '@/lib/backup-crypto';

function openMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  const db: BackupDb = {
    async execAsync(s) { raw.exec(s); },
    async getFirstAsync<T>(s: string) { return (raw.prepare(s).get() as T | undefined) ?? null; },
    async getAllAsync<T>(s: string, ...p: (string | number | null)[]) { return raw.prepare(s).all(...p) as T[]; },
    async runAsync(s, ...p) { return raw.prepare(s).run(...p); },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try { await task(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return { raw, db };
}

async function seeded() {
  const x = openMemoryDb();
  await migrateDbIfNeeded(x.db);
  const { raw } = x;
  raw.exec(`INSERT INTO people (id, name) VALUES (1, 'Ravi')`);
  raw.exec(`INSERT INTO transactions (id, amount_paise, type, category_id, note) VALUES (1, 25000, 'expense', 1, 'chai ₹250 ''quoted''')`);
  raw.exec(`INSERT INTO iou_entries (person_id, amount_signed_paise, linked_transaction_id) VALUES (1, -5000, 1)`);
  raw.exec(`INSERT INTO pending_upi_drafts (uid, amount_paise, merchant, detected_at) VALUES ('u1', 100, 'Shop', 1)`);
  raw.exec(`INSERT INTO daily_checkins (date_key, status) VALUES ('2026-12-05', 'logged')`);
  return x;
}

const dump = (raw: DatabaseSync) =>
  Object.fromEntries(BACKUP_TABLES.map((t) => [t, raw.prepare(`SELECT * FROM "${t}" ORDER BY rowid`).all()]));

describe('backup snapshot', () => {
  it('round-trips every table through an encrypted file into an empty database', async () => {
    const src = await seeded();
    const file = await encryptBackup(JSON.stringify(await createSnapshot(src.db)), 'a long passphrase', (n) => new Uint8Array(randomBytes(n)), { kdf: { N: 1024, r: 8, p: 1 } });

    const dst = openMemoryDb();
    await migrateDbIfNeeded(dst.db);
    const r = await restoreSnapshot(dst.db, JSON.parse(await decryptBackup(file, 'a long passphrase')));

    expect(dump(dst.raw)).toEqual(dump(src.raw));
    expect(r.rows.transactions).toBe(1);
    // AUTOINCREMENT carries on after the restored ids.
    dst.raw.exec(`INSERT INTO transactions (amount_paise, type) VALUES (1, 'expense')`);
    expect((dst.raw.prepare('SELECT max(id) AS m FROM transactions').get() as { m: number }).m).toBe(2);
  });

  it('replaces existing data rather than merging', async () => {
    const src = await seeded();
    const snap = await createSnapshot(src.db);
    const dst = await seeded();
    dst.raw.exec(`INSERT INTO people (name) VALUES ('Only here')`);
    await restoreSnapshot(dst.db, JSON.parse(JSON.stringify(snap)));
    expect(dst.raw.prepare('SELECT name FROM people').all()).toEqual([{ name: 'Ravi' }]);
  });

  it('changes nothing when a row breaks a constraint', async () => {
    const dst = await seeded();
    const before = dump(dst.raw);
    const snap = JSON.parse(JSON.stringify(await createSnapshot(dst.db)));
    snap.tables.transactions.push({ id: 9, amount_paise: 1, type: 'not-a-type', is_fixed: 0, created_at: 'x' });
    await expect(restoreSnapshot(dst.db, snap)).rejects.toThrow();
    expect(dump(dst.raw)).toEqual(before);
  });

  it('changes nothing when a foreign key points nowhere', async () => {
    const dst = await seeded();
    const before = dump(dst.raw);
    const snap = JSON.parse(JSON.stringify(await createSnapshot(dst.db)));
    snap.tables.iou_entries[0].person_id = 999;
    await expect(restoreSnapshot(dst.db, snap)).rejects.toThrow();
    expect(dump(dst.raw)).toEqual(before);
  });

  it('rejects unknown columns, odd values and newer schemas before touching anything', async () => {
    const dst = await seeded();
    const before = dump(dst.raw);
    const base = await createSnapshot(dst.db);
    const bad = [
      { ...base, schemaVersion: SCHEMA_VERSION + 1 },
      { ...base, tables: { ...base.tables, people: [{ id: 2, name: 'x', 'name") VALUES (1); DROP TABLE people;--': 1 }] } },
      { ...base, tables: { ...base.tables, people: [{ id: 2, name: { nested: true } }] } },
      { ...base, app: 'something-else' },
    ];
    for (const s of bad) await expect(restoreSnapshot(dst.db, JSON.parse(JSON.stringify(s)))).rejects.toBeInstanceOf(RestoreError);
    expect(dump(dst.raw)).toEqual(before);
  });

  it('stores SQL-looking text as plain text', async () => {
    const src = await seeded();
    const snap = JSON.parse(JSON.stringify(await createSnapshot(src.db)));
    snap.tables.people[0].name = "Ravi'); DROP TABLE transactions;--";
    const dst = openMemoryDb();
    await migrateDbIfNeeded(dst.db);
    await restoreSnapshot(dst.db, snap);
    expect(dst.raw.prepare('SELECT name FROM people').get()).toEqual({ name: "Ravi'); DROP TABLE transactions;--" });
    expect(dst.raw.prepare('SELECT count(*) AS n FROM transactions').get()).toEqual({ n: 1 });
  });
});
