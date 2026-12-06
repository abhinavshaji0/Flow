/**
 * Test-only: an in-memory SQLite (node:sqlite) behind the QueryDb interface,
 * with the real migrations applied. Never import this from app code.
 */
import { DatabaseSync } from 'node:sqlite';

import { migrateDbIfNeeded } from '../database';
import type { QueryDb } from '../query-db';

export function memoryDb(): { raw: DatabaseSync; db: QueryDb } {
  const raw = new DatabaseSync(':memory:');
  const db: QueryDb = {
    async execAsync(s) { raw.exec(s); },
    async getFirstAsync<T>(s: string, ...p: (string | number | null)[]) {
      return (raw.prepare(s).get(...p) as T | undefined) ?? null;
    },
    async getAllAsync<T>(s: string, ...p: (string | number | null)[]) {
      return raw.prepare(s).all(...p) as T[];
    },
    async runAsync(s, ...p) {
      const r = raw.prepare(s).run(...p);
      return { lastInsertRowId: Number(r.lastInsertRowid), changes: Number(r.changes) };
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try { await task(); raw.exec('COMMIT'); } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return { raw, db };
}

export async function migratedDb() {
  const x = memoryDb();
  await migrateDbIfNeeded(x.db);
  return x;
}
