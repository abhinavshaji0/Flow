import { MIGRATIONS } from './schema';
import { DEFAULT_CATEGORIES } from './seed';

export const DATABASE_NAME = 'richdad.db';

/**
 * The slice of expo-sqlite's SQLiteDatabase that migrations use. Typed this
 * narrowly so tests can run the same code against Node's built-in SQLite.
 */
export interface MigratableDb {
  execAsync(source: string): Promise<void>;
  getFirstAsync<T>(source: string): Promise<T | null>;
  runAsync(source: string, ...params: (string | number | null)[]): Promise<unknown>;
  withTransactionAsync(task: () => Promise<void>): Promise<void>;
}

/** Runs pending migrations. The app calls it through openAppDb (src/db/open.ts), after unlocking. */
export async function migrateDbIfNeeded(db: MigratableDb): Promise<void> {
  // Connection-level pragmas: these must run outside a transaction, every open.
  await db.execAsync(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`);

  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  let version = row?.user_version ?? 0;

  while (version < MIGRATIONS.length) {
    const next = version + 1;
    await db.withTransactionAsync(async () => {
      await db.execAsync(MIGRATIONS[version]);
      if (next === 1) await seedCategories(db);
      // PRAGMA can't take bound params; `next` is a trusted integer.
      await db.execAsync(`PRAGMA user_version = ${next}`);
    });
    version = next;
  }
}

async function seedCategories(db: MigratableDb): Promise<void> {
  for (const c of DEFAULT_CATEGORIES) {
    await db.runAsync(
      'INSERT OR IGNORE INTO categories (name, icon, default_type, is_fixed_default) VALUES (?, ?, ?, ?)',
      c.name,
      c.icon,
      c.type,
      c.isFixed ? 1 : 0,
    );
  }
}
