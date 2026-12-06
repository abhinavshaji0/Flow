/** Recurring bills (plan 6.E). Pure helpers; posting lives in db/queries/bills.ts. */

export type BillRow = {
  id: number;
  title: string;
  amount_paise: number;
  category_id: number | null;
  day_of_month: number;
  last_posted_month: string | null;
  is_active: number;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const monthKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;

/** Bills to post now: active, due day reached this month, not yet posted this month. */
export function dueBills<T extends BillRow>(bills: T[], now: Date): T[] {
  const mk = monthKey(now);
  return bills.filter((b) => b.is_active === 1 && b.day_of_month <= now.getDate() && b.last_posted_month !== mk);
}

/**
 * GUESS: a bill added after its due day has passed this month starts next month,
 * since this month's payment was most likely logged by hand already.
 */
export function initialPostedMonth(dayOfMonth: number, now: Date): string | null {
  return dayOfMonth <= now.getDate() ? monthKey(now) : null;
}

/** Local 'YYYY-MM-DD 09:00:00' on the bill's due day this month: when it is dated. */
export function dueTimestamp(dayOfMonth: number, now: Date): string {
  return `${monthKey(now)}-${pad(dayOfMonth)} 09:00:00`;
}

export function nextDueLabel(b: Pick<BillRow, 'day_of_month' | 'last_posted_month'>, now: Date): string {
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const thisMonthDone = b.last_posted_month === monthKey(now);
  const d = thisMonthDone ? new Date(now.getFullYear(), now.getMonth() + 1, b.day_of_month) : new Date(now.getFullYear(), now.getMonth(), b.day_of_month);
  return `${d.getDate()} ${months[d.getMonth()]}`;
}
