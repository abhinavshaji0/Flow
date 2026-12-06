import { arcPath, toSlices } from '../breakdown';
import { goalStatus, parseGoal, shouldAlert, weekBounds } from '../goal';
import { createdAtFor, dayLabel, isDayKey, monthGrid } from '../log-date';

const NOW = new Date(2026, 11, 6, 9, 5, 7);

describe('log dates', () => {
  it('validates days', () => {
    expect(isDayKey('2026-12-06')).toBe(true);
    expect(isDayKey('2026-02-29')).toBe(false);
    expect(isDayKey('2028-02-29')).toBe(true);
    expect(isDayKey('6/12/26')).toBe(false);
  });
  it('builds created_at with the current time', () => {
    expect(createdAtFor(null, NOW)).toBe('2026-12-06 09:05:07');
    expect(createdAtFor('2026-01-31', NOW)).toBe('2026-01-31 09:05:07');
    expect(() => createdAtFor('2026-12-07', NOW)).toThrow();
  });
  it('labels days', () => {
    expect(dayLabel('2026-12-06', NOW)).toBe('Today');
    expect(dayLabel('2026-12-05', NOW)).toBe('Yesterday');
    expect(dayLabel('2025-12-05', NOW)).toContain('2025');
  });
  it('lays out a month Monday first', () => {
    const dec = monthGrid(2026, 11); // 1 Dec 2026 is a Tuesday
    expect(dec[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(dec.flat().filter(Boolean)).toHaveLength(31);
    expect(dec.every((w) => w.length === 7)).toBe(true);
  });
});

describe('weekly goal', () => {
  it('parses goals', () => {
    expect(parseGoal('')).toBeNull();
    expect(parseGoal('0')).toBeNull();
    expect(parseGoal('abc')).toBeNull();
    expect(parseGoal('500000')).toBe(500000);
  });
  it('weeks run Monday to Sunday', () => {
    expect(weekBounds(NOW)).toEqual({ from: '2026-11-30', to: '2026-12-06' });
    expect(weekBounds(new Date(2026, 11, 7))).toEqual({ from: '2026-12-07', to: '2026-12-13' });
  });
  it('alerts only when over and not yet alerted this week', () => {
    const s = goalStatus(100, 101, NOW);
    expect(shouldAlert(s, '')).toBe(true);
    expect(shouldAlert(s, '2026-11-30')).toBe(false);
    expect(shouldAlert(goalStatus(100, 100, NOW), '')).toBe(false);
  });
});

describe('pie slices', () => {
  it('sorts, merges the tail into Other and closes the circle', () => {
    const rows = Array.from({ length: 9 }, (_, i) => ({ name: `c${i}`, icon: null, paise: (i + 1) * 100 }));
    const s = toSlices(rows, 7);
    expect(s).toHaveLength(7);
    expect(s[0].name).toBe('c8');
    expect(s[6]).toMatchObject({ name: 'Other', paise: 100 + 200 + 300 });
    expect(s[6].endAngle).toBeCloseTo(Math.PI * 2);
    expect(s.reduce((a, x) => a + x.share, 0)).toBeCloseTo(1);
  });
  it('drops zero rows and handles one category', () => {
    const s = toSlices([{ name: 'a', icon: null, paise: 0 }, { name: 'b', icon: null, paise: 5 }]);
    expect(s).toHaveLength(1);
    expect(arcPath(50, 40, 25, s[0].startAngle, s[0].endAngle)).toContain('A 40 40');
    expect(toSlices([])).toEqual([]);
  });
});
