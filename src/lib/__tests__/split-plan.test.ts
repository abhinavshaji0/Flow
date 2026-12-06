import { planSplit } from '../split-plan';

describe('planSplit', () => {
  it('splits evenly with me included', () => {
    const r = planSplit({ totalPaise: 30000, includeMe: true, people: [1, 2], typed: {} });
    expect(r).toEqual({ myPaise: 10000, shares: [{ personId: 1, paise: 10000 }, { personId: 2, paise: 10000 }], error: null });
  });
  it('lets you set how much one person owes; the rest is split', () => {
    const r = planSplit({ totalPaise: 100000, includeMe: true, people: [1, 2], typed: { 1: '600' } });
    expect(r.shares).toEqual([{ personId: 1, paise: 60000 }, { personId: 2, paise: 20000 }]);
    expect(r.myPaise).toBe(20000);
    expect(r.error).toBeNull();
  });
  it('with Me off and everyone typed, the leftover is yours', () => {
    const r = planSplit({ totalPaise: 50000, includeMe: false, people: [1], typed: { 1: '300' } });
    expect(r).toMatchObject({ myPaise: 20000, error: null });
  });
  it('paying only for others', () => {
    expect(planSplit({ totalPaise: 50000, includeMe: false, people: [1, 2], typed: {} }).myPaise).toBe(0);
  });
  it('flags amounts over the bill and bad input', () => {
    expect(planSplit({ totalPaise: 10000, includeMe: true, people: [1], typed: { 1: '101' } }).error).toMatch(/more than the bill/);
    expect(planSplit({ totalPaise: 10000, includeMe: true, people: [1], typed: { 1: 'abc' } }).error).toMatch(/valid amount/);
    expect(planSplit({ totalPaise: 10000, includeMe: true, people: [], typed: {} }).error).toMatch(/Pick at least one/);
  });
  it('a person typed to exactly the bill leaves the other with nothing: refused', () => {
    expect(planSplit({ totalPaise: 10000, includeMe: false, people: [1, 2], typed: { 1: '100' } }).error).toMatch(/more than ₹0/);
  });
});
