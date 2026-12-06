import type { QueryDb } from '../query-db';
import { getSetting, setSetting } from './settings';
import { dayKey, Period, periodLength, periodStart } from '@/lib/compete';
import { goalStatus, GoalStatus, parseGoal, shouldAlert, weekBounds } from '@/lib/goal';
import type { CategoryTotal } from '@/lib/breakdown';

/** Every expense (fixed and controllable) in [from, to], by category. */
async function expensesByCategory(db: QueryDb, from: string, to: string): Promise<CategoryTotal[]> {
  return db.getAllAsync<CategoryTotal>(
    `SELECT COALESCE(c.name, 'Uncategorised') AS name, c.icon AS icon, SUM(t.amount_paise) AS paise
       FROM transactions t LEFT JOIN categories c ON c.id = t.category_id
      WHERE t.type = 'expense' AND date(t.created_at) BETWEEN ? AND ?
      GROUP BY COALESCE(c.name, 'Uncategorised')`,
    from, to,
  );
}

/** Pie chart data: this week (Mon–Sun) or this calendar month. */
export async function getCategoryBreakdown(db: QueryDb, period: Period, now = new Date()) {
  const start = periodStart(period, now);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + periodLength(period, start) - 1);
  return expensesByCategory(db, dayKey(start), dayKey(end));
}

/** Controllable spending this week (Mon–Sun). Fixed costs like rent never count toward the goal. */
export async function getWeekSpend(db: QueryDb, now = new Date()): Promise<number> {
  const { from, to } = weekBounds(now);
  const row = await db.getFirstAsync<{ s: number | null }>(
    `SELECT SUM(amount_paise) AS s FROM transactions
      WHERE type = 'expense' AND is_fixed = 0 AND date(created_at) BETWEEN ? AND ?`,
    from, to,
  );
  return row?.s ?? 0;
}

/** null when no goal is set. */
export async function getGoalStatus(db: QueryDb, now = new Date()): Promise<GoalStatus | null> {
  const goal = parseGoal(await getSetting(db, 'weeklyGoal'));
  if (goal == null) return null;
  return goalStatus(goal, await getWeekSpend(db, now), now);
}

/**
 * The goal status, plus whether to send this week's "over your goal" alert.
 * Marks the week as alerted when it says yes, so the alert fires once a week.
 */
export async function checkGoal(db: QueryDb, now = new Date()): Promise<{ status: GoalStatus | null; alert: boolean }> {
  const status = await getGoalStatus(db, now);
  if (!status) return { status, alert: false };
  const alert = shouldAlert(status, await getSetting(db, 'goalAlertWeek'));
  if (alert) await setSetting(db, 'goalAlertWeek', status.week);
  return { status, alert };
}
