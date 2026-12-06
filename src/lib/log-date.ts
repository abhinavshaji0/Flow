import { dayKey } from './compete';

/**
 * Dates for back-dated entries. Every entry is stored with an explicit local
 * "YYYY-MM-DD HH:MM:SS" so the logger, UPI review and IOUs agree on the day.
 */

const pad = (n: number) => String(n).padStart(2, '0');
const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** A real calendar day like 2026-12-05 (rejects 2026-02-30). */
export function isDayKey(v: string): boolean {
  const m = DAY.exec(v);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return dayKey(d) === v;
}

export function parseDayKey(v: string): Date {
  const m = DAY.exec(v);
  if (!m || !isDayKey(v)) throw new Error('Pick a valid date');
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

/**
 * The time part of an entry:
 * - 'now' (default): the current clock time;
 * - 'none': no time given; stored as 00:00:00 with time_set = 0 and shown without a time;
 * - "HH:MM": that time.
 */
export type TimeChoice = 'now' | 'none' | string;

/** "9:5", "09:05", "21:30" -> "09:05" / "21:30"; null if not a 24-hour time. */
export function normaliseTime(v: string): string | null {
  const m = /^(\d{1,2}):(\d{1,2})$/.exec(v.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return `${pad(h)}:${pad(min)}`;
}

/**
 * The created_at for an entry on `day` (default today) at `time` (default now).
 * Future days are refused.
 */
export function createdAtFor(day: string | null | undefined, now = new Date(), time: TimeChoice = 'now'): string {
  return entryStamp(day, time, now).createdAt;
}

/** created_at plus whether a time was given (time_set). */
export function entryStamp(
  day: string | null | undefined,
  time: TimeChoice | null | undefined,
  now = new Date(),
): { createdAt: string; timeSet: 0 | 1 } {
  const key = day ?? dayKey(now);
  if (!isDayKey(key)) throw new Error('Pick a valid date');
  if (key > dayKey(now)) throw new Error('That date is in the future');
  const t = time ?? 'now';
  if (t === 'none') return { createdAt: `${key} 00:00:00`, timeSet: 0 };
  if (t === 'now') {
    return { createdAt: `${key} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`, timeSet: 1 };
  }
  const hm = normaliseTime(t);
  if (!hm) throw new Error('Use a 24-hour time like 13:45');
  return { createdAt: `${key} ${hm}:00`, timeSet: 1 };
}

/** "13:45" -> "1:45 pm". */
export function timeLabel(hm: string): string {
  const [h, m] = hm.split(':').map(Number);
  const ampm = h >= 12 ? 'pm' : 'am';
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(m)} ${ampm}`;
}

/** "Today", "Yesterday", or "Thu, 3 Dec" (with the year when it isn't this year). */
export function dayLabel(day: string, now = new Date()): string {
  const today = dayKey(now);
  if (day === today) return 'Today';
  const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  if (day === dayKey(y)) return 'Yesterday';
  const d = parseDayKey(day);
  const label = d.toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
  return d.getFullYear() === now.getFullYear() ? label : `${label} ${d.getFullYear()}`;
}

/** The weeks (Mon–Sun rows) of a month, for a calendar grid. null = padding cell. */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(year, month + 1, 0).getDate();
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(dayKey(new Date(year, month, d)));
  while (cells.length % 7) cells.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) rows.push(cells.slice(i, i + 7));
  return rows;
}
