/**
 * Self-competition math (plan 6.D). Pure functions over per-day totals so it
 * is unit-tested. Only controllable expenses count: fixed bills and asset
 * transfers never hurt your score.
 *
 * Ghost line (open choice in the plan): GUESS = the average of the previous
 * 4 weeks (weekly view) or previous 3 months (monthly view), counting only
 * periods that had any activity, so a new user isn't compared with empty weeks.
 */

export type Period = 'week' | 'month';

const pad = (n: number) => String(n).padStart(2, '0');
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** Monday of the week that contains d (weeks run Mon–Sun, as in the plan). */
export function weekStart(d: Date): Date {
  const dow = (d.getDay() + 6) % 7; // Mon=0 … Sun=6
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow);
}

export function periodStart(period: Period, d: Date): Date {
  return period === 'week' ? weekStart(d) : new Date(d.getFullYear(), d.getMonth(), 1);
}

export function periodLength(period: Period, start: Date): number {
  return period === 'week' ? 7 : new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
}

/** Start of the period `back` periods before the one starting at `start`. */
export function previousStart(period: Period, start: Date, back: number): Date {
  return period === 'week'
    ? addDays(start, -7 * back)
    : new Date(start.getFullYear(), start.getMonth() - back, 1);
}

export const GHOST_PERIODS: Record<Period, number> = { week: 4, month: 3 };

/** Day keys of a period, in order. */
export function periodDays(period: Period, start: Date): string[] {
  return Array.from({ length: periodLength(period, start) }, (_, i) => dayKey(addDays(start, i)));
}

function cumulative(days: string[], spend: Map<string, number>): number[] {
  let run = 0;
  return days.map((k) => (run += spend.get(k) ?? 0));
}

export type Pace = {
  days: string[];
  /** Cumulative spend so far; covers days up to today only. */
  current: number[];
  /** Cumulative ghost for every day of the period, or null with no history yet. */
  ghost: number[] | null;
  todayIndex: number;
  /** Ghost minus you, today. Positive = you're ahead (spent less). Null without a ghost. */
  aheadBy: number | null;
};

/**
 * @param spend controllable spend per local day ('YYYY-MM-DD' -> paise)
 * @param active days with any activity (a log or a check-in), used to skip empty history
 */
export function ghostPace(period: Period, now: Date, spend: Map<string, number>, active: Set<string>): Pace {
  const start = periodStart(period, now);
  const days = periodDays(period, start);
  const todayIndex = days.indexOf(dayKey(now));
  const current = cumulative(days, spend).slice(0, todayIndex + 1);

  const history: number[][] = [];
  for (let b = 1; b <= GHOST_PERIODS[period]; b++) {
    const ps = previousStart(period, start, b);
    const pd = periodDays(period, ps);
    if (!pd.some((k) => active.has(k) || spend.has(k))) continue;
    const c = cumulative(pd, spend);
    // A shorter month carries its final total across the missing days.
    history.push(days.map((_, i) => c[Math.min(i, c.length - 1)]));
  }
  const ghost = history.length
    ? days.map((_, i) => Math.round(history.reduce((a, h) => a + h[i], 0) / history.length))
    : null;
  const aheadBy = ghost ? ghost[todayIndex] - current[todayIndex] : null;
  return { days, current, ghost, todayIndex, aheadBy };
}

/**
 * Result of the period that just ended, for the "You beat your pace by ₹X —
 * log it as an Asset transfer?" prompt. Null when there is no ghost to beat.
 */
export function lastPeriodResult(
  period: Period, now: Date, spend: Map<string, number>, active: Set<string>,
): { start: string; spent: number; ghost: number; savedBy: number } | null {
  const lastStart = previousStart(period, periodStart(period, now), 1);
  const len = periodLength(period, lastStart);
  const endOfLast = addDays(lastStart, len - 1);
  const p = ghostPace(period, endOfLast, spend, active);
  if (!p.ghost) return null;
  const spent = p.current[p.current.length - 1];
  const ghost = p.ghost[p.ghost.length - 1];
  return { start: dayKey(lastStart), spent, ghost, savedBy: ghost - spent };
}

/**
 * Zero-spend streaks. A day counts when you were active that day (logged
 * something or checked in) and spent nothing controllable.
 * GUESS: today only extends the streak once it qualifies; an unfinished
 * today never breaks it.
 */
export function zeroSpendStreaks(
  now: Date, spend: Map<string, number>, active: Set<string>, zeroSpendMarked: Set<string>,
): { current: number; best: number } {
  const qualifies = (k: string) => (active.has(k) || zeroSpendMarked.has(k)) && !(spend.get(k) ?? 0);
  // current
  let current = 0;
  let d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (!qualifies(dayKey(d))) d = addDays(d, -1);
  while (qualifies(dayKey(d))) {
    current++;
    d = addDays(d, -1);
  }
  // best: scan every known day in order
  const keys = [...new Set([...active, ...zeroSpendMarked])].sort();
  let best = 0;
  let run = 0;
  let prev: string | null = null;
  for (const k of keys) {
    if (!qualifies(k)) { run = 0; prev = k; continue; }
    const [y, m, dd] = k.split('-').map(Number);
    const yesterday = dayKey(new Date(y, m - 1, dd - 1));
    run = prev === yesterday && run > 0 ? run + 1 : 1;
    best = Math.max(best, run);
    prev = k;
  }
  return { current, best: Math.max(best, current) };
}

/** Lowest-spend complete week (Mon–Sun) with activity, before the current week. */
export function recordWeek(
  now: Date, spend: Map<string, number>, active: Set<string>,
): { start: string; spent: number } | null {
  const allDays = [...new Set([...active, ...spend.keys()])].sort();
  if (!allDays.length) return null;
  const [y, m, d] = allDays[0].split('-').map(Number);
  let ws = weekStart(new Date(y, m - 1, d));
  const thisWeek = weekStart(now);
  let best: { start: string; spent: number } | null = null;
  while (ws < thisWeek) {
    const days = periodDays('week', ws);
    if (days.some((k) => active.has(k) || spend.has(k))) {
      const spent = days.reduce((a, k) => a + (spend.get(k) ?? 0), 0);
      if (!best || spent < best.spent) best = { start: dayKey(ws), spent };
    }
    ws = addDays(ws, 7);
  }
  return best;
}

export type CategoryDelta = { name: string; now: number; before: number; delta: number };

/**
 * This period so far vs the same days of the previous period, per category,
 * biggest changes first.
 */
export function categoryDeltas(
  nowTotals: Map<string, number>, beforeTotals: Map<string, number>, limit = 5,
): CategoryDelta[] {
  const names = new Set([...nowTotals.keys(), ...beforeTotals.keys()]);
  return [...names]
    .map((name) => {
      const n = nowTotals.get(name) ?? 0;
      const b = beforeTotals.get(name) ?? 0;
      return { name, now: n, before: b, delta: n - b };
    })
    .filter((c) => c.delta !== 0)
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export const COOLING_MS = 48 * 60 * 60 * 1000;

/** Milliseconds until a wishlist item unlocks (0 = ready). createdAt is local 'YYYY-MM-DD HH:MM:SS'. */
export function coolingLeft(createdAt: string, now: Date): number {
  const [d, t = '00:00:00'] = createdAt.split(' ');
  const [y, m, dd] = d.split('-').map(Number);
  const [hh, mm, ss] = t.split(':').map(Number);
  const created = new Date(y, m - 1, dd, hh, mm, ss || 0).getTime();
  return Math.max(0, created + COOLING_MS - now.getTime());
}

export function formatLeft(ms: number): string {
  const h = Math.ceil(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h left` : `${h}h left`;
}
