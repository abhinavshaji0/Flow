import type { QueryDb } from '../query-db';
import { BillRow, dueBills, dueTimestamp, initialPostedMonth, monthKey } from '@/lib/bills';

export type Bill = BillRow & { category_name: string | null; category_icon: string | null };

export async function listBills(db: QueryDb): Promise<Bill[]> {
  return db.getAllAsync<Bill>(
    `SELECT b.*, c.name AS category_name, c.icon AS category_icon
       FROM recurring_bills b LEFT JOIN categories c ON c.id = b.category_id
      ORDER BY b.is_active DESC, b.day_of_month, b.title COLLATE NOCASE`,
  );
}

export async function addBill(
  db: QueryDb,
  b: { title: string; amountPaise: number; categoryId: number | null; dayOfMonth: number },
  now = new Date(),
): Promise<number> {
  const title = b.title.trim().slice(0, 60);
  if (!title) throw new Error('Name the bill');
  if (!Number.isInteger(b.amountPaise) || b.amountPaise <= 0) throw new Error('Type an amount');
  if (!Number.isInteger(b.dayOfMonth) || b.dayOfMonth < 1 || b.dayOfMonth > 28) throw new Error('Due day must be 1 to 28');
  const r = await db.runAsync(
    `INSERT INTO recurring_bills (title, amount_paise, category_id, day_of_month, last_posted_month)
     VALUES (?, ?, ?, ?, ?)`,
    title, b.amountPaise, b.categoryId, b.dayOfMonth, initialPostedMonth(b.dayOfMonth, now),
  );
  return r.lastInsertRowId;
}

export async function setBillActive(db: QueryDb, id: number, active: boolean) {
  await db.runAsync('UPDATE recurring_bills SET is_active = ? WHERE id = ?', active ? 1 : 0, id);
}

export async function deleteBill(db: QueryDb, id: number) {
  await db.runAsync('DELETE FROM recurring_bills WHERE id = ?', id);
}

let posting: Promise<number> | null = null;

/**
 * On app launch: posts every due bill as a fixed expense dated its due day,
 * and stamps the month so it never posts twice. One transaction per run;
 * overlapping calls share it.
 */
export function postDueBills(db: QueryDb, now = new Date()): Promise<number> {
  posting ??= doPost(db, now).finally(() => { posting = null; });
  return posting;
}

async function doPost(db: QueryDb, now: Date): Promise<number> {
  let n = 0;
  await db.withTransactionAsync(async () => {
    const bills = await db.getAllAsync<BillRow>('SELECT * FROM recurring_bills WHERE is_active = 1');
    for (const b of dueBills(bills, now)) {
      await db.runAsync(
        `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note, created_at)
         VALUES (?, 'expense', ?, 1, ?, ?)`,
        b.amount_paise, b.category_id, b.title, dueTimestamp(b.day_of_month, now),
      );
      // Guarded update: a second writer can't post the same month again.
      const r = await db.runAsync(
        'UPDATE recurring_bills SET last_posted_month = ? WHERE id = ? AND (last_posted_month IS NULL OR last_posted_month != ?)',
        monthKey(now), b.id, monthKey(now),
      );
      if (r.changes !== 1) throw new Error('Bill was posted twice');
      n++;
    }
  });
  return n;
}
