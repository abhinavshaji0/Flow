import {
  categoryDeltas, coolingLeft, formatLeft, ghostPace, lastPeriodResult, recordWeek, weekStart, zeroSpendStreaks,
} from '../compete';
import { dueBills, dueTimestamp, initialPostedMonth, nextDueLabel } from '../bills';
import { shouldRelock } from '../lock';

const m = (o: Record<string, number>) => new Map(Object.entries(o));
const s = (...k: string[]) => new Set(k);

describe('weekStart', () => {
  it('is the Monday of the week (Sunday belongs to the week before)', () => {
    expect(weekStart(new Date(2026, 11, 5)).getDate()).toBe(30); // Sat 5 Dec -> Mon 30 Nov
    expect(weekStart(new Date(2026, 11, 6)).getDate()).toBe(30); // Sun
    expect(weekStart(new Date(2026, 11, 7)).getDate()).toBe(7); // Mon
  });
});

describe('ghostPace (weekly)', () => {
  // Now: Wed 2 Dec 2026. This week Mon 30 Nov – Sun 6 Dec.
  const now = new Date(2026, 11, 2, 18);
  it('averages the previous 4 weeks that had activity, cumulatively', () => {
    const spend = m({
      '2026-11-23': 1000, '2026-11-24': 1000, // last week: 1000, 2000, 2000...
      '2026-11-16': 3000, // 2 weeks ago: 3000 on Monday
      '2026-11-30': 500, '2026-12-01': 500, '2026-12-02': 0,
    });
    const p = ghostPace('week', now, spend, s('2026-11-23', '2026-11-16'));
    expect(p.days[0]).toBe('2026-11-30');
    expect(p.todayIndex).toBe(2);
    expect(p.current).toEqual([500, 1000, 1000]);
    expect(p.ghost!.slice(0, 3)).toEqual([2000, 2500, 2500]);
    expect(p.ghost).toHaveLength(7);
    expect(p.aheadBy).toBe(1500);
  });
  it('has no ghost without history, so a new user is not "losing"', () => {
    const p = ghostPace('week', now, m({ '2026-11-30': 100 }), s('2026-11-30'));
    expect(p.ghost).toBeNull();
    expect(p.aheadBy).toBeNull();
  });
  it('excludes empty weeks from the average', () => {
    const p = ghostPace('week', now, m({ '2026-11-23': 700 }), s('2026-11-23'));
    expect(p.ghost![0]).toBe(700);
  });
});

describe('ghostPace (monthly)', () => {
  it('carries a shorter month’s total across missing days', () => {
    const now = new Date(2026, 2, 31); // 31 Mar; Feb has 28 days
    const p = ghostPace('month', now, m({ '2026-02-28': 2800 }), s('2026-02-28'));
    expect(p.days).toHaveLength(31);
    expect(p.ghost![27]).toBe(2800);
    expect(p.ghost![30]).toBe(2800);
  });
});

describe('lastPeriodResult', () => {
  it('reports how much last week beat its ghost by', () => {
    const now = new Date(2026, 11, 7); // Mon; last week = 30 Nov – 6 Dec
    const spend = m({ '2026-11-24': 5000, '2026-12-01': 3800 });
    const r = lastPeriodResult('week', now, spend, s('2026-11-24', '2026-12-01'))!;
    expect(r).toEqual({ start: '2026-11-30', spent: 3800, ghost: 5000, savedBy: 1200 });
  });
  it('is null without history', () => {
    expect(lastPeriodResult('week', new Date(2026, 11, 7), m({}), s())).toBeNull();
  });
});

describe('zeroSpendStreaks', () => {
  const now = new Date(2026, 11, 5, 12);
  it('counts back from today, or from yesterday while today is still open', () => {
    const active = s('2026-12-02', '2026-12-03', '2026-12-04');
    expect(zeroSpendStreaks(now, m({}), active, s())).toEqual({ current: 3, best: 3 });
    expect(zeroSpendStreaks(now, m({}), s(...active, '2026-12-05'), s())).toEqual({ current: 4, best: 4 });
  });
  it('breaks on a spend day or an inactive day; keeps the best run', () => {
    const active = s('2026-11-20', '2026-11-21', '2026-11-22', '2026-11-23', '2026-12-03', '2026-12-04');
    const spend = m({ '2026-11-23': 100 });
    expect(zeroSpendStreaks(now, spend, active, s())).toEqual({ current: 2, best: 3 });
  });
  it('counts an explicit Zero-spend tap, but not if something was spent after', () => {
    expect(zeroSpendStreaks(now, m({}), s(), s('2026-12-04'))).toEqual({ current: 1, best: 1 });
    expect(zeroSpendStreaks(now, m({ '2026-12-04': 50 }), s('2026-12-04'), s('2026-12-04'))).toEqual({ current: 0, best: 0 });
  });
});

describe('recordWeek', () => {
  it('finds the cheapest finished week with activity', () => {
    const now = new Date(2026, 11, 5);
    const spend = m({ '2026-11-10': 9000, '2026-11-17': 2000, '2026-12-01': 1 });
    const active = s('2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01');
    expect(recordWeek(now, spend, active)).toEqual({ start: '2026-11-23', spent: 0 });
    expect(recordWeek(now, m({}), s())).toBeNull();
  });
});

describe('categoryDeltas', () => {
  it('sorts by biggest change and drops unchanged', () => {
    const d = categoryDeltas(m({ Food: 5000, Coffee: 300, Travel: 100 }), m({ Food: 2000, Coffee: 300, Movies: 4000 }));
    expect(d.map((x) => [x.name, x.delta])).toEqual([['Movies', -4000], ['Food', 3000], ['Travel', 100]]);
  });
});

describe('wishlist cooling', () => {
  it('unlocks 48 hours after it was added', () => {
    const now = new Date(2026, 11, 5, 12, 0);
    expect(coolingLeft('2026-12-03 12:00:00', now)).toBe(0);
    expect(coolingLeft('2026-12-04 12:00:00', now)).toBe(24 * 3_600_000);
    expect(formatLeft(25 * 3_600_000)).toBe('1d 1h left');
    expect(formatLeft(90 * 60_000)).toBe('2h left');
  });
});

describe('recurring bills', () => {
  const bill = (day: number, last: string | null, active = 1) =>
    ({ id: day, title: 'Rent', amount_paise: 1, category_id: null, day_of_month: day, last_posted_month: last, is_active: active });
  it('posts active bills whose day has come and that are not posted this month', () => {
    const now = new Date(2026, 11, 5);
    const due = dueBills([bill(1, '2026-11'), bill(5, null), bill(6, null), bill(2, '2026-12'), bill(3, null, 0)], now);
    expect(due.map((b) => b.day_of_month)).toEqual([1, 5]);
  });
  it('a bill added after its day starts next month', () => {
    const now = new Date(2026, 11, 5);
    expect(initialPostedMonth(3, now)).toBe('2026-12');
    expect(initialPostedMonth(10, now)).toBeNull();
    expect(dueTimestamp(3, now)).toBe('2026-12-03 09:00:00');
    expect(nextDueLabel({ day_of_month: 3, last_posted_month: '2026-12' }, now)).toBe('3 Jan');
    expect(nextDueLabel({ day_of_month: 10, last_posted_month: null }, now)).toBe('10 Dec');
  });
});

describe('shouldRelock', () => {
  it('relocks after 60 seconds away, only when enabled', () => {
    expect(shouldRelock(true, 1000, 61_000)).toBe(true);
    expect(shouldRelock(true, 1000, 60_999)).toBe(false);
    expect(shouldRelock(false, 0, 1e9)).toBe(false);
    expect(shouldRelock(true, null, 1e9)).toBe(false);
  });
});
