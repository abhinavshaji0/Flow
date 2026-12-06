import { normalisePhone, nudgeMessage, settlementRow, splitEvenly, validateSplit, whatsappUrl } from '../iou';

describe('splitEvenly', () => {
  it('adds up exactly and gives leftover paise to the first shares', () => {
    expect(splitEvenly(200000, 4)).toEqual([50000, 50000, 50000, 50000]);
    expect(splitEvenly(10000, 3)).toEqual([3334, 3333, 3333]);
    expect(splitEvenly(1, 3)).toEqual([1, 0, 0]);
  });
  it('rejects bad input', () => {
    expect(() => splitEvenly(100, 0)).toThrow();
    expect(() => splitEvenly(10.5, 2)).toThrow();
  });
});

describe('validateSplit', () => {
  const ok = { myPaise: 50000, shares: [1, 2, 3].map((personId) => ({ personId, paise: 50000 })) };
  it('accepts the plan example: ₹2,000 dinner, ₹500 each for 4', () => {
    expect(validateSplit(200000, ok)).toBeNull();
  });
  it('requires the parts to equal the bill', () => {
    expect(validateSplit(200001, ok)).toMatch(/add up/);
  });
  it('rejects a negative own share, zero shares, duplicates and no people', () => {
    expect(validateSplit(1000, { myPaise: -500, shares: [{ personId: 1, paise: 1500 }] })).toMatch(/more than the bill/);
    expect(validateSplit(1000, { myPaise: 1000, shares: [{ personId: 1, paise: 0 }] })).toMatch(/more than ₹0/);
    expect(validateSplit(1000, { myPaise: 0, shares: [{ personId: 1, paise: 500 }, { personId: 1, paise: 500 }] })).toMatch(/twice/);
    expect(validateSplit(1000, { myPaise: 1000, shares: [] })).toMatch(/at least one/);
  });
  it('allows paying entirely for others', () => {
    expect(validateSplit(1000, { myPaise: 0, shares: [{ personId: 1, paise: 1000 }] })).toBeNull();
  });
});

describe('settlementRow', () => {
  it('moves the balance toward zero in either direction', () => {
    expect(settlementRow(50000, 20000)).toBe(-20000);
    expect(settlementRow(-50000, 50000)).toBe(50000);
  });
  it('refuses to overshoot, settle nothing, or take bad amounts', () => {
    expect(settlementRow(50000, 50001)).toBeNull();
    expect(settlementRow(0, 100)).toBeNull();
    expect(settlementRow(100, 0)).toBeNull();
    expect(settlementRow(100, 1.5)).toBeNull();
  });
});

describe('normalisePhone', () => {
  it('handles Indian numbers', () => {
    expect(normalisePhone('98765 43210')).toBe('919876543210');
    expect(normalisePhone('+91-98765-43210')).toBe('919876543210');
    expect(normalisePhone('09876543210')).toBe('919876543210');
  });
  it('returns null for junk', () => {
    expect(normalisePhone('12345')).toBeNull();
    expect(normalisePhone('')).toBeNull();
    expect(normalisePhone(null)).toBeNull();
  });
});

describe('nudgeMessage', () => {
  const e = (amount: number, created_at: string, note: string | null = null) =>
    ({ amount_signed_paise: amount, created_at, note, is_settlement: amount < 0 ? 1 : 0 });
  it('lists only what is still open, oldest lends paid off first', () => {
    const msg = nudgeMessage('Ravi', 70000, [
      e(50000, '2026-11-01 20:00:00', 'Dinner (split)'),
      e(50000, '2026-11-10 20:00:00', 'Movie'),
      e(-30000, '2026-11-15 09:00:00'),
    ])!;
    expect(msg).toContain('Hi Ravi');
    expect(msg).toContain('₹700');
    expect(msg).toContain('Dinner (split) (01/11): ₹200');
    expect(msg).toContain('Movie (10/11): ₹500');
  });
  it('is null when they do not owe you', () => {
    expect(nudgeMessage('Ravi', 0, [])).toBeNull();
    expect(nudgeMessage('Ravi', -100, [])).toBeNull();
  });
});

describe('whatsappUrl', () => {
  it('encodes the text and adds a valid phone', () => {
    expect(whatsappUrl('a b&c', '9876543210')).toBe('whatsapp://send?phone=919876543210&text=a%20b%26c');
    expect(whatsappUrl('hi', 'nope')).toBe('whatsapp://send?text=hi');
  });
});
