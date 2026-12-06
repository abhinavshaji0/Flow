import type { SQLiteDatabase } from 'expo-sqlite';
import { Bucket, MonthRollupRow, summarise, SheetSummary } from '@/lib/sheet';

export async function getMonthSummary(db: SQLiteDatabase): Promise<SheetSummary> {
  const rows = await db.getAllAsync<MonthRollupRow>(
    `SELECT type, is_fixed, SUM(amount_paise) AS total_paise
       FROM transactions
      WHERE strftime('%Y-%m', created_at) = strftime('%Y-%m', 'now', 'localtime')
      GROUP BY type, is_fixed`,
  );
  return summarise(rows);
}

export type RecentTransaction = {
  id: number;
  amount_paise: number;
  type: Bucket;
  is_fixed: number;
  note: string | null;
  created_at: string;
  time_set: number;
  category_name: string | null;
  category_icon: string | null;
};

export async function getRecentTransactions(db: SQLiteDatabase, limit = 30) {
  return db.getAllAsync<RecentTransaction>(
    `SELECT t.id, t.amount_paise, t.type, t.is_fixed, t.note, t.created_at, t.time_set,
            c.name AS category_name, c.icon AS category_icon
       FROM transactions t
       LEFT JOIN categories c ON c.id = t.category_id
      ORDER BY t.created_at DESC, t.id DESC
      LIMIT ?`,
    limit,
  );
}

export async function deleteTransaction(db: SQLiteDatabase, id: number) {
  await db.withTransactionAsync(async () => {
    const tx = await db.getFirstAsync<{ category_id: number | null }>(
      'SELECT category_id FROM transactions WHERE id = ?', id,
    );
    await db.runAsync('DELETE FROM transactions WHERE id = ?', id);
    if (tx?.category_id != null) {
      await db.runAsync(
        'UPDATE categories SET usage_count = MAX(usage_count - 1, 0) WHERE id = ?', tx.category_id,
      );
    }
  });
}
