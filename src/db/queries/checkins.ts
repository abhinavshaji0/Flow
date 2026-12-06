import type { QueryDb } from '../query-db';

export type CheckinStatus = 'logged' | 'zero_spend' | 'skipped';

/** Local calendar day as 'YYYY-MM-DD'. */
export function dateKey(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** SQL that records "logged" for today; runs inside the same transaction as the insert. */
export const MARK_LOGGED_TODAY_SQL = `
  INSERT INTO daily_checkins (date_key, status) VALUES (date('now', 'localtime'), 'logged')
  ON CONFLICT(date_key) DO UPDATE SET status = 'logged', updated_at = datetime('now', 'localtime')`;

/** Marks the day of a created_at value ("YYYY-MM-DD HH:MM:SS") as logged. One bound parameter. */
export const MARK_LOGGED_DAY_SQL = `
  INSERT INTO daily_checkins (date_key, status) VALUES (date(?), 'logged')
  ON CONFLICT(date_key) DO UPDATE SET status = 'logged', updated_at = datetime('now', 'localtime')`;

export async function markCheckin(db: QueryDb, day: string, status: CheckinStatus): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Bad day');
  await db.runAsync(
    `INSERT INTO daily_checkins (date_key, status) VALUES (?, ?)
     ON CONFLICT(date_key) DO UPDATE SET status = excluded.status, updated_at = datetime('now', 'localtime')`,
    day, status,
  );
}

export async function getCheckin(db: QueryDb, day: string): Promise<CheckinStatus | null> {
  const row = await db.getFirstAsync<{ status: CheckinStatus }>('SELECT status FROM daily_checkins WHERE date_key = ?', day);
  return row?.status ?? null;
}

export async function countPendingDrafts(db: QueryDb): Promise<number> {
  const row = await db.getFirstAsync<{ n: number }>("SELECT COUNT(*) AS n FROM pending_upi_drafts WHERE status = 'pending'");
  return row?.n ?? 0;
}
