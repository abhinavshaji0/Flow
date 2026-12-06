import type { QueryDb } from '../query-db';
import { MARK_LOGGED_TODAY_SQL } from './checkins';
import type { Period } from '@/lib/compete';
import { periodStart, previousStart } from '@/lib/compete';

export type DayHistory = {
  spend: Map<string, number>;
  active: Set<string>;
  zeroSpend: Set<string>;
};

/** Every day's controllable spend, plus which days had any activity. Personal-scale data, so all of it. */
export async function getDayHistory(db: QueryDb): Promise<DayHistory> {
  const [spendRows, activeRows, zeroRows] = await Promise.all([
    db.getAllAsync<{ day: string; paise: number }>(
      `SELECT date(created_at) AS day, SUM(amount_paise) AS paise FROM transactions
        WHERE type = 'expense' AND is_fixed = 0 GROUP BY day`,
    ),
    db.getAllAsync<{ day: string }>(
      `SELECT date(created_at) AS day FROM transactions
       UNION SELECT date_key AS day FROM daily_checkins WHERE status != 'skipped'`,
    ),
    db.getAllAsync<{ day: string }>("SELECT date_key AS day FROM daily_checkins WHERE status = 'zero_spend'"),
  ]);
  return {
    spend: new Map(spendRows.map((r) => [r.day, r.paise])),
    active: new Set(activeRows.map((r) => r.day)),
    zeroSpend: new Set(zeroRows.map((r) => r.day)),
  };
}

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Controllable spend per category: this period so far, and the same span of the previous period. */
export async function getCategoryTotals(db: QueryDb, period: Period, now: Date) {
  const start = periodStart(period, now);
  const prev = previousStart(period, start, 1);
  const elapsed = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - start.getTime()) / 86_400_000);
  const prevEnd = new Date(prev.getFullYear(), prev.getMonth(), prev.getDate() + elapsed);
  const sql = `SELECT COALESCE(c.name, 'Uncategorised') AS name, SUM(t.amount_paise) AS paise
                 FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
                WHERE t.type = 'expense' AND t.is_fixed = 0 AND date(t.created_at) BETWEEN ? AND ?
                GROUP BY name`;
  const [nowRows, beforeRows] = await Promise.all([
    db.getAllAsync<{ name: string; paise: number }>(sql, key(start), key(now)),
    db.getAllAsync<{ name: string; paise: number }>(sql, key(prev), key(prevEnd)),
  ]);
  return {
    now: new Map(nowRows.map((r) => [r.name, r.paise])),
    before: new Map(beforeRows.map((r) => [r.name, r.paise])),
  };
}

/** "You beat your pace by ₹X": log the difference as an asset transfer. */
export async function logPaceWin(db: QueryDb, paise: number): Promise<void> {
  if (!Number.isInteger(paise) || paise <= 0) throw new Error('Nothing to move');
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note) VALUES (?, 'asset', NULL, 0, 'Beat my ghost pace')`,
      paise,
    );
    await db.runAsync(MARK_LOGGED_TODAY_SQL);
  });
}

// ---- 48-hour impulse wishlist -------------------------------------------

export type WishItem = {
  id: number;
  item_name: string;
  amount_paise: number;
  status: 'cooling' | 'resisted' | 'bought';
  created_at: string;
};

export async function listWishlist(db: QueryDb): Promise<WishItem[]> {
  return db.getAllAsync<WishItem>(
    `SELECT * FROM impulse_wishlist WHERE status = 'cooling' ORDER BY created_at ASC, id ASC`,
  );
}

export async function savedByResisting(db: QueryDb): Promise<number> {
  const r = await db.getFirstAsync<{ s: number | null }>(
    "SELECT SUM(amount_paise) AS s FROM impulse_wishlist WHERE status = 'resisted'",
  );
  return r?.s ?? 0;
}

export async function addWish(db: QueryDb, name: string, amountPaise: number) {
  const n = name.trim().slice(0, 80);
  if (!n) throw new Error('What do you want to buy?');
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) throw new Error('Type its price');
  await db.runAsync('INSERT INTO impulse_wishlist (item_name, amount_paise) VALUES (?, ?)', n, amountPaise);
}

/**
 * After 48 hours: "Resisted" adds to the lifetime saved counter; "Still want it"
 * logs it as a controllable expense. The 48 hours are enforced by the caller's
 * clock check AND here, so an early tap does nothing.
 */
export async function resolveWish(db: QueryDb, id: number, outcome: 'resisted' | 'bought'): Promise<boolean> {
  let done = false;
  await db.withTransactionAsync(async () => {
    const w = await db.getFirstAsync<WishItem>(
      `SELECT * FROM impulse_wishlist
        WHERE id = ? AND status = 'cooling' AND created_at <= datetime('now', 'localtime', '-48 hours')`,
      id,
    );
    if (!w) return;
    await db.runAsync('UPDATE impulse_wishlist SET status = ? WHERE id = ?', outcome, id);
    if (outcome === 'bought') {
      await db.runAsync(
        `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note) VALUES (?, 'expense', NULL, 0, ?)`,
        w.amount_paise, w.item_name,
      );
      await db.runAsync(MARK_LOGGED_TODAY_SQL);
    }
    done = true;
  });
  return done;
}

export async function deleteWish(db: QueryDb, id: number) {
  await db.runAsync("DELETE FROM impulse_wishlist WHERE id = ? AND status = 'cooling'", id);
}
