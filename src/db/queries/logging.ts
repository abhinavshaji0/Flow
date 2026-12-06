import type { QueryDb } from '../query-db';
import { MARK_LOGGED_DAY_SQL } from './checkins';
import type { CategoryRow } from '@/db/types';
import { entryStamp, TimeChoice } from '@/lib/log-date';
import type { Bucket } from '@/lib/sheet';

export type Category = CategoryRow;

/** Icon for categories you type in yourself. */
export const CUSTOM_ICON = 'tag';
export const MAX_CATEGORY_NAME = 40;

/** Top chips for one bucket, most used first. */
export async function getTopCategories(db: QueryDb, type: Bucket, limit = 6) {
  return db.getAllAsync<Category>(
    `SELECT * FROM categories WHERE default_type = ?
      ORDER BY usage_count DESC, id ASC LIMIT ?`,
    type, limit,
  );
}

/** Every category of a bucket, for search. Most used first. */
export async function getAllCategories(db: QueryDb, type: Bucket) {
  return db.getAllAsync<Category>(
    'SELECT * FROM categories WHERE default_type = ? ORDER BY usage_count DESC, name COLLATE NOCASE',
    type,
  );
}

export const cleanCategoryName = (name: string) =>
  name.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().replace(/\s+/g, ' ').slice(0, MAX_CATEGORY_NAME).trim();

/**
 * Saves a typed category so it shows up next time. If one with that name
 * already exists (any case) it is returned instead of making a duplicate.
 * For expenses, isFixed sets whether it counts as fixed or controllable.
 */
export async function createCategory(
  db: QueryDb,
  input: { name: string; type: Bucket; isFixed: boolean },
): Promise<Category> {
  const name = cleanCategoryName(input.name);
  if (!name) throw new Error('Type a category name');
  const existing = await db.getFirstAsync<Category>('SELECT * FROM categories WHERE name = ? COLLATE NOCASE', name);
  if (existing) return existing;
  const fixed = input.type === 'expense' && input.isFixed ? 1 : 0;
  const r = await db.runAsync(
    'INSERT INTO categories (name, icon, default_type, is_fixed_default) VALUES (?, ?, ?, ?)',
    name, CUSTOM_ICON, input.type, fixed,
  );
  return (await db.getFirstAsync<Category>('SELECT * FROM categories WHERE id = ?', r.lastInsertRowId))!;
}

export type NewTransaction = {
  amountPaise: number;
  type: Bucket;
  categoryId: number | null;
  isFixed: boolean;
  note?: string | null;
  /** YYYY-MM-DD; today when left out. */
  date?: string | null;
  /** 'now' (default), 'none' or "HH:MM". */
  time?: TimeChoice | null;
};

export const MAX_NOTE = 200;
/** Notes are free text: trimmed, control characters dropped, capped; blank = null. */
export const cleanNote = (v: string | null | undefined): string | null =>
  v ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').replace(/[ \t]+/g, ' ').trim().slice(0, MAX_NOTE).trim() || null : null;

export async function logTransaction(db: QueryDb, t: NewTransaction, now = new Date()): Promise<number> {
  if (!Number.isInteger(t.amountPaise) || t.amountPaise <= 0) {
    throw new Error('Amount must be a positive whole number of paise');
  }
  const { createdAt, timeSet } = entryStamp(t.date, t.time, now);
  let id = 0;
  await db.withTransactionAsync(async () => {
    const r = await db.runAsync(
      `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note, created_at, time_set)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      t.amountPaise, t.type, t.categoryId, t.isFixed ? 1 : 0, cleanNote(t.note), createdAt, timeSet,
    );
    id = r.lastInsertRowId;
    if (t.categoryId != null) {
      await db.runAsync('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?', t.categoryId);
    }
    await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
  });
  return id;
}

// ---- Editing an entry (hold it on the Sheet) ------------------------------

export type EditableTransaction = {
  id: number;
  amount_paise: number;
  type: Bucket;
  category_id: number | null;
  category_name: string | null;
  category_icon: string | null;
  is_fixed: number;
  note: string | null;
  created_at: string;
  time_set: number;
  /** IOU rows tied to this entry (a split or a pay back). Its amount is locked when > 0. */
  linked_ious: number;
};

export async function getTransaction(db: QueryDb, id: number): Promise<EditableTransaction | null> {
  return db.getFirstAsync<EditableTransaction>(
    `SELECT t.id, t.amount_paise, t.type, t.category_id, c.name AS category_name, c.icon AS category_icon,
            t.is_fixed, t.note, t.created_at, t.time_set,
            (SELECT COUNT(*) FROM iou_entries i WHERE i.linked_transaction_id = t.id) AS linked_ious
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.id = ?`,
    id,
  );
}

export type TransactionEdit = {
  amountPaise: number;
  categoryId: number | null;
  isFixed: boolean;
  note: string | null;
  date: string;
  time: TimeChoice;
};

/**
 * Saves changes to an entry. Category usage counts follow a category change.
 * The amount of an entry linked to IOUs (a split or pay back) can't change,
 * because the IOU balances were worked out from it.
 */
export async function updateTransaction(db: QueryDb, id: number, e: TransactionEdit, now = new Date()): Promise<void> {
  if (!Number.isInteger(e.amountPaise) || e.amountPaise <= 0) throw new Error('Type an amount');
  const { createdAt, timeSet } = entryStamp(e.date, e.time, now);
  await db.withTransactionAsync(async () => {
    const old = await getTransaction(db, id);
    if (!old) throw new Error('That entry was deleted');
    if (old.linked_ious > 0 && old.amount_paise !== e.amountPaise) {
      throw new Error('This entry is linked to an IOU, so its amount can’t change. Edit the IOU from the person’s page.');
    }
    await db.runAsync(
      `UPDATE transactions
          SET amount_paise = ?, category_id = ?, is_fixed = ?, note = ?, created_at = ?, time_set = ?
        WHERE id = ?`,
      e.amountPaise, e.categoryId, old.type === 'expense' && e.isFixed ? 1 : 0, cleanNote(e.note), createdAt, timeSet, id,
    );
    if (old.category_id !== e.categoryId) {
      if (old.category_id != null) {
        await db.runAsync('UPDATE categories SET usage_count = MAX(usage_count - 1, 0) WHERE id = ?', old.category_id);
      }
      if (e.categoryId != null) {
        await db.runAsync('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?', e.categoryId);
      }
    }
    await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
  });
}
