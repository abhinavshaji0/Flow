/**
 * Runs the real migrations against Node's built-in SQLite (node:sqlite),
 * through a small adapter shaped like expo-sqlite's async API.
 */
import { DatabaseSync } from 'node:sqlite';

import { migrateDbIfNeeded, type MigratableDb } from '../database';
import { SCHEMA_VERSION } from '../schema';
import { DEFAULT_CATEGORIES } from '../seed';

function adapter(raw: DatabaseSync): MigratableDb {
  return {
    async execAsync(source) {
      raw.exec(source);
    },
    async getFirstAsync<T>(source: string) {
      return (raw.prepare(source).get() as T | undefined) ?? null;
    },
    async runAsync(source, ...params) {
      return raw.prepare(source).run(...params);
    },
    async withTransactionAsync(task) {
      raw.exec('BEGIN');
      try {
        await task();
        raw.exec('COMMIT');
      } catch (e) {
        raw.exec('ROLLBACK');
        throw e;
      }
    },
  };
}

function openMemoryDb() {
  const raw = new DatabaseSync(':memory:');
  return { raw, db: adapter(raw) };
}

describe('migrateDbIfNeeded', () => {
  it('creates every table from the plan and sets the version', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);

    const tables = (
      raw
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name")
        .all() as { name: string }[]
    ).map((r) => r.name);
    expect(tables).toEqual([
      'app_settings',
      'categories',
      'daily_checkins',
      'impulse_wishlist',
      'iou_entries',
      'pending_upi_drafts',
      'people',
      'recurring_bills',
      'transactions',
    ]);

    expect(raw.prepare('PRAGMA user_version').get()).toEqual({ user_version: SCHEMA_VERSION });
    expect(raw.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
  });

  it('seeds the default categories once, even when run again', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);
    await migrateDbIfNeeded(db);

    const { n } = raw.prepare('SELECT COUNT(*) AS n FROM categories').get() as { n: number };
    expect(n).toBe(DEFAULT_CATEGORIES.length);

    const rent = raw.prepare("SELECT default_type, is_fixed_default FROM categories WHERE name = 'Rent'").get();
    expect(rent).toEqual({ default_type: 'expense', is_fixed_default: 1 });
  });

  it('has unique category names in the seed list', () => {
    const names = DEFAULT_CATEGORIES.map((c) => c.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('enforces CHECK constraints and foreign keys', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);

    expect(() =>
      raw.prepare("INSERT INTO transactions (amount_paise, type) VALUES (100, 'gift')").run(),
    ).toThrow(/CHECK/);
    expect(() =>
      raw.prepare('INSERT INTO iou_entries (person_id, amount_signed_paise) VALUES (999, 100)').run(),
    ).toThrow(/FOREIGN KEY/);
    expect(() =>
      raw.prepare("INSERT INTO recurring_bills (title, amount_paise, day_of_month) VALUES ('x', 1, 31)").run(),
    ).toThrow(/CHECK/);
  });

  it('nets IOUs with SUM, including a sign flip (+500 then -700 = -200)', async () => {
    const { raw, db } = openMemoryDb();
    await migrateDbIfNeeded(db);

    raw.prepare("INSERT INTO people (name) VALUES ('Ravi')").run();
    raw.prepare('INSERT INTO iou_entries (person_id, amount_signed_paise) VALUES (1, 50000), (1, -70000)').run();
    const { net } = raw
      .prepare('SELECT SUM(amount_signed_paise) AS net FROM iou_entries WHERE person_id = 1')
      .get() as { net: number };
    expect(net).toBe(-20000);

    // Deleting a person cascades to their IOU rows.
    raw.prepare('DELETE FROM people WHERE id = 1').run();
    expect(raw.prepare('SELECT COUNT(*) AS n FROM iou_entries').get()).toEqual({ n: 0 });
  });
});
