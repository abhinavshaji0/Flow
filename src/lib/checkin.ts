/**
 * Plans the 9:30 PM check-in notifications. Pure, so it is unit-tested; the
 * scheduling itself lives in src/services/notifications.ts.
 *
 * GUESS: one dated notification per day for the next 7 days, instead of one
 * repeating alarm, so today's text can change ("Logged today's expenses…")
 * and a day already marked zero-spend gets no reminder. Every app open and
 * every log re-plans, so the window keeps rolling forward.
 */

export const CHECKIN_PREFIX = 'checkin-';
export const SNOOZE_ID = 'checkin-snooze';
export const CHECKIN_CATEGORY = 'DAILY_CHECKIN';
export const CHECKIN_CHANNEL = 'daily-checkin';
export const ACTION_LOG = 'log';
export const ACTION_ZERO = 'zero_spend';
export const ACTION_SNOOZE = 'snooze';
export const SNOOZE_MINUTES = 30;

export type PlannedCheckin = { id: string; dateKey: string; date: Date; title: string; body: string };

export type CheckinState = {
  now: Date;
  hour: number;
  minute: number;
  /** Something was logged today (or a UPI draft was confirmed for today). */
  loggedToday: boolean;
  /** Today is already marked zero-spend: skip today's reminder. */
  zeroSpendToday: boolean;
  pendingDrafts: number;
  days?: number;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function draftsLine(n: number): string {
  if (n <= 0) return '';
  return n === 1 ? ' 1 UPI payment is waiting for a 1-tap review.' : ` ${n} UPI payments are waiting for a 1-tap review.`;
}

/** Notification text never contains amounts: it can show on a locked screen. */
export function planCheckins(s: CheckinState): PlannedCheckin[] {
  const days = s.days ?? 7;
  const out: PlannedCheckin[] = [];
  for (let i = 0; i < days; i++) {
    const date = new Date(s.now.getFullYear(), s.now.getMonth(), s.now.getDate() + i, s.hour, s.minute, 0, 0);
    if (date.getTime() <= s.now.getTime()) continue;
    const isToday = i === 0;
    if (isToday && s.zeroSpendToday) continue;
    const drafts = isToday ? draftsLine(s.pendingDrafts) : '';
    const body =
      isToday && s.loggedToday
        ? `Logged today's expenses. Anything else before bed?${drafts}`
        : `Log what you spent today, or mark a zero-spend day.${drafts}`;
    const dk = keyOf(date);
    out.push({ id: `${CHECKIN_PREFIX}${dk}`, dateKey: dk, date, title: 'Daily check-in', body });
  }
  return out;
}
