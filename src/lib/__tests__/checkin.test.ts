import { planCheckins } from '../checkin';

const base = { hour: 21, minute: 30, loggedToday: false, zeroSpendToday: false, pendingDrafts: 0 };

describe('planCheckins', () => {
  it('plans 7 days at 9:30 PM starting today when it is still before 9:30', () => {
    const p = planCheckins({ ...base, now: new Date(2026, 11, 5, 10, 0) });
    expect(p).toHaveLength(7);
    expect(p[0].id).toBe('checkin-2026-12-05');
    expect(p[0].date.getHours()).toBe(21);
    expect(p[0].date.getMinutes()).toBe(30);
    expect(p[6].dateKey).toBe('2026-12-11');
  });

  it('skips today once 9:30 PM has passed, and crosses month ends', () => {
    const p = planCheckins({ ...base, now: new Date(2026, 11, 31, 21, 30) });
    expect(p[0].dateKey).toBe('2027-01-01');
    expect(p).toHaveLength(6);
  });

  it('changes only today’s text after logging, and mentions pending drafts', () => {
    const p = planCheckins({ ...base, now: new Date(2026, 11, 5, 20, 45), loggedToday: true, pendingDrafts: 2 });
    expect(p[0].body).toBe("Logged today's expenses. Anything else before bed? 2 UPI payments are waiting for a 1-tap review.");
    expect(p[1].body).toBe('Log what you spent today, or mark a zero-spend day.');
  });

  it('skips today when it is already a zero-spend day', () => {
    const p = planCheckins({ ...base, now: new Date(2026, 11, 5, 9, 0), zeroSpendToday: true });
    expect(p[0].dateKey).toBe('2026-12-06');
  });

  it('never puts an amount in the text', () => {
    const p = planCheckins({ ...base, now: new Date(2026, 11, 5, 9, 0), loggedToday: true, pendingDrafts: 1 });
    expect(p.some((c) => /₹|\d{3,}/.test(c.body))).toBe(false);
    expect(p[0].body).toContain('1 UPI payment is waiting');
  });
});
