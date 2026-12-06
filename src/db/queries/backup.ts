import type { MigratableDb } from '../database';
import { SCHEMA_VERSION } from '../schema';

/** The slice of expo-sqlite a backup needs; Node's SQLite stands in for it in tests. */
export interface BackupDb extends MigratableDb {
  getAllAsync<T>(source: string, ...params: (string | number | null)[]): Promise<T[]>;
}

/** Every user-data table, parents before children. Fixed list: names are never taken from a file. */
export const BACKUP_TABLES = [
  'categories',
  'people',
  'transactions',
  'iou_entries',
  'daily_checkins',
  'pending_upi_drafts',
  'recurring_bills',
  'impulse_wishlist',
] as const;
type Table = (typeof BACKUP_TABLES)[number];

type Cell = string | number | null;
type Row = Record<string, Cell>;

export type Snapshot = {
  app: 'richdad-tracker';
  schemaVersion: number;
  exportedAt: string; // ISO time
  tables: Record<Table, Row[]>;
};

export type RestoreSummary = { exportedAt: string; rows: Record<Table, number> };

export class RestoreError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RestoreError';
  }
}

const quote = (ident: string) => `"${ident.replace(/"/g, '""')}"`;

export async function createSnapshot(db: BackupDb, now = new Date()): Promise<Snapshot> {
  const tables = {} as Record<Table, Row[]>;
  for (const t of BACKUP_TABLES) {
    tables[t] = await db.getAllAsync<Row>(`SELECT * FROM ${quote(t)} ORDER BY rowid`);
  }
  return { app: 'richdad-tracker', schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), tables };
}

async function liveColumns(db: BackupDb, t: Table): Promise<Set<string>> {
  const cols = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${quote(t)})`);
  return new Set(cols.map((c) => c.name));
}

/** Checks a decrypted snapshot without touching the database. Throws RestoreError. */
export async function validateSnapshot(db: BackupDb, value: unknown): Promise<Snapshot> {
  const s = value as Snapshot;
  if (!s || typeof s !== 'object' || s.app !== 'richdad-tracker' || typeof s.tables !== 'object' || !s.tables) {
    throw new RestoreError('The backup does not contain Flow data');
  }
  if (!Number.isInteger(s.schemaVersion) || s.schemaVersion < 1) throw new RestoreError('The backup is damaged');
  if (s.schemaVersion > SCHEMA_VERSION) {
    throw new RestoreError('This backup was made by a newer version of the app. Update the app first.');
  }
  for (const t of BACKUP_TABLES) {
    const rows = s.tables[t] ?? [];
    if (!Array.isArray(rows)) throw new RestoreError(`The backup is damaged (${t})`);
    const cols = await liveColumns(db, t);
    for (const row of rows) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) throw new RestoreError(`The backup is damaged (${t})`);
      for (const [k, v] of Object.entries(row)) {
        if (!cols.has(k)) throw new RestoreError(`The backup has an unknown column ${t}.${k}`);
        if (v !== null && typeof v !== 'string' && !(typeof v === 'number' && Number.isFinite(v))) {
          throw new RestoreError(`The backup has a bad value in ${t}.${k}`);
        }
      }
    }
  }
  return s;
}

/**
 * Replaces ALL data in the app with the snapshot, in one transaction: if any
 * row fails (constraint, foreign key), nothing changes.
 * Values are always bound parameters; table names come from BACKUP_TABLES and
 * column names must match the live schema.
 */
export async function restoreSnapshot(db: BackupDb, value: unknown): Promise<RestoreSummary> {
  const s = await validateSnapshot(db, value);
  const rows = {} as Record<Table, number>;
  await db.withTransactionAsync(async () => {
    // Foreign keys are checked once, at COMMIT, so table order inside doesn't matter.
    await db.execAsync('PRAGMA defer_foreign_keys = ON');
    for (const t of [...BACKUP_TABLES].reverse()) await db.runAsync(`DELETE FROM ${quote(t)}`);
    for (const t of BACKUP_TABLES) {
      const list = s.tables[t] ?? [];
      for (const row of list) {
        const keys = Object.keys(row);
        if (keys.length === 0) continue;
        await db.runAsync(
          `INSERT INTO ${quote(t)} (${keys.map(quote).join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`,
          ...keys.map((k) => row[k]),
        );
      }
      rows[t] = list.length;
    }
  });
  return { exportedAt: s.exportedAt, rows };
}
