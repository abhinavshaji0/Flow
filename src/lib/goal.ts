import { dayKey, weekStart } from './compete';

/**
 * Weekly spending goal. Counts controllable expenses dated this week
 * (Mon–Sun). Fixed costs (rent, EMIs, bills) never count toward it.
 */

export type GoalStatus = {
  goalPaise: number;
  spentPaise: number;
  /** Over the goal (strictly more than it). */
  over: boolean;
  /** goal - spent; negative when over. */
  leftPaise: number;
  /** Monday of this week, YYYY-MM-DD: the alert fires once per week. */
  week: string;
};

/** "" or anything that isn't a positive whole number of paise = no goal. */
export function parseGoal(v: string | null | undefined): number | null {
  if (!v || !/^\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export function weekBounds(now: Date): { from: string; to: string } {
  const start = weekStart(now);
  return { from: dayKey(start), to: dayKey(new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6)) };
}

export function goalStatus(goalPaise: number, spentPaise: number, now: Date): GoalStatus {
  return {
    goalPaise,
    spentPaise,
    over: spentPaise > goalPaise,
    leftPaise: goalPaise - spentPaise,
    week: weekBounds(now).from,
  };
}

/** Alert once per week, the first time the goal is crossed. */
export function shouldAlert(s: GoalStatus, lastAlertWeek: string): boolean {
  return s.over && lastAlertWeek !== s.week;
}
