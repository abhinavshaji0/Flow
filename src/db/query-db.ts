import type { MigratableDb } from './database';

export type Param = string | number | null;

/**
 * The slice of expo-sqlite's SQLiteDatabase that the query modules use.
 * Typed narrowly so tests can run the same SQL against Node's built-in SQLite
 * (see src/db/testing/memory-db.ts).
 */
export interface QueryDb extends MigratableDb {
  getFirstAsync<T>(source: string, ...params: Param[]): Promise<T | null>;
  getAllAsync<T>(source: string, ...params: Param[]): Promise<T[]>;
  runAsync(source: string, ...params: Param[]): Promise<{ lastInsertRowId: number; changes: number }>;
}
