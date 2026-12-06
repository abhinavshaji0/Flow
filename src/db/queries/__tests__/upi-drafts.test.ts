import { DatabaseSync } from 'node:sqlite';

import { migrateDbIfNeeded, type MigratableDb } from '../../database';
import { syncUpiDrafts, type DraftSource, type NativeUpiDraft } from '../upi-drafts';

function openMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  const db: MigratableDb = {
    async execAsync(s) { raw.exec(s); },
    async getFirstAsync<T>(s: string) { return (raw.prepare(s).get() as T | undefined) ?? null; },
    async runAsync(s, ...p) { return raw.prepare(s).run(...p); },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try { await task(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return { raw, db };
}

const draft = (uid: string, amountPaise = 25000): NativeUpiDraft => ({
  uid, amountPaise, merchant: 'Ravi', sourceApp: 'com.phonepe.app', rawText: 'Paid ₹250 to Ravi', detectedAt: 1,
});

/** In-memory stand-in for the Kotlin DraftQueue (peek + ack). */
function fakeQueue(initial: NativeUpiDraft[]) {
  let q = [...initial];
  const source: DraftSource = {
    peekPendingDrafts: () => [...q],
    ackDrafts: (uids: string[]) => { const n = q.length; q = q.filter((d) => !uids.includes(d.uid)); return n - q.length; },
  };
  return { source, push: (d: NativeUpiDraft) => q.push(d), left: () => q.map((d) => d.uid) };
}

const count = (raw: DatabaseSync) =>
  (raw.prepare('SELECT COUNT(*) AS n FROM pending_upi_drafts').get() as { n: number }).n;

describe('syncUpiDrafts', () => {
  it('moves drafts into SQLite and acks them', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const q = fakeQueue([draft('a'), draft('b', 99)]);
    expect(await syncUpiDrafts(db, q.source)).toBe(2);
    expect(count(raw)).toBe(2);
    expect(q.left()).toEqual([]);
  });

  it('keeps a draft that arrives after the peek', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const q = fakeQueue([draft('a')]);
    const source: DraftSource = {
      peekPendingDrafts: () => { const r = q.source.peekPendingDrafts(); q.push(draft('late')); return r; },
      ackDrafts: q.source.ackDrafts,
    };
    await syncUpiDrafts(db, source);
    expect(count(raw)).toBe(1);
    expect(q.left()).toEqual(['late']);
  });

  it('does not ack when the insert fails, and re-delivery does not duplicate', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const q = fakeQueue([draft('a')]);
    // Simulate a crash after insert but before ack: insert once, keep queue.
    await syncUpiDrafts(db, { peekPendingDrafts: q.source.peekPendingDrafts, ackDrafts: () => 0 });
    expect(q.left()).toEqual(['a']);
    await syncUpiDrafts(db, q.source);
    expect(count(raw)).toBe(1);
    expect(q.left()).toEqual([]);

    const broken: DraftSource = { peekPendingDrafts: () => [{ ...draft('b'), amountPaise: null as unknown as number }], ackDrafts: jest.fn() };
    await expect(syncUpiDrafts(db, broken)).rejects.toThrow();
    expect(broken.ackDrafts).not.toHaveBeenCalled();
  });

  it('shares one run between concurrent calls', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const q = fakeQueue([draft('a')]);
    const peek = jest.spyOn(q.source, 'peekPendingDrafts');
    await Promise.all([syncUpiDrafts(db, q.source), syncUpiDrafts(db, q.source)]);
    expect(peek).toHaveBeenCalledTimes(1);
    expect(count(raw)).toBe(1);
  });

  // Checklist test 3: a crafted payee or note is stored as text, never run as SQL.
  it('stores an SQL injection payload as a literal string', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const evil = "Coffee'); DROP TABLE transactions;--";
    const { source } = fakeQueue([{ ...draft('evil'), merchant: evil, rawText: `Paid ₹1 to ${evil}` }]);
    await syncUpiDrafts(db, source);

    const row = raw.prepare('SELECT merchant, raw_text FROM pending_upi_drafts WHERE uid = ?').get('evil') as {
      merchant: string; raw_text: string;
    };
    expect(row.merchant).toBe(evil);
    expect(row.raw_text).toBe(`Paid ₹1 to ${evil}`);
    const tables = raw.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'transactions'").all();
    expect(tables).toHaveLength(1);
  });

  it('caps over-long fields from the native side', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    const { source } = fakeQueue([
      { ...draft('long'), merchant: 'M'.repeat(5000), rawText: 'R'.repeat(5000), sourceApp: 'S'.repeat(5000) },
    ]);
    await syncUpiDrafts(db, source);
    const row = raw.prepare('SELECT merchant, raw_text, source_app FROM pending_upi_drafts').get() as Record<string, string>;
    expect(row.merchant).toHaveLength(100);
    expect(row.raw_text).toHaveLength(200);
    expect(row.source_app).toHaveLength(100);
  });
});
