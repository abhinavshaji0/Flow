import { formatPaiseCompact } from '../money';
import { summarise } from '../sheet';

describe('summarise', () => {
  it('computes buckets, cashflow and asset rate', () => {
    const s = summarise([
      { type: 'income', is_fixed: 0, total_paise: 10000000 },
      { type: 'expense', is_fixed: 1, total_paise: 2500000 },
      { type: 'expense', is_fixed: 0, total_paise: 1500000 },
      { type: 'asset', is_fixed: 0, total_paise: 2000000 },
      { type: 'liability', is_fixed: 0, total_paise: 300000 },
    ]);
    expect(s.expensePaise).toBe(4000000);
    expect(s.fixedExpensePaise).toBe(2500000);
    expect(s.controllableExpensePaise).toBe(1500000);
    expect(s.netCashflowPaise).toBe(6000000);
    expect(s.cashLeftPaise).toBe(4000000);
    expect(s.assetRatePct).toBe(20);
    expect(s.liabilityPaise).toBe(300000);
  });
  it('returns null asset rate with no income', () => {
    expect(summarise([{ type: 'asset', is_fixed: 0, total_paise: 100 }]).assetRatePct).toBeNull();
    expect(summarise([]).netCashflowPaise).toBe(0);
  });
});

describe('formatPaiseCompact', () => {
  it('shortens big amounts', () => {
    expect(formatPaiseCompact(1250000)).toBe('₹12.5K');
    expect(formatPaiseCompact(25000000)).toBe('₹2.5L');
    expect(formatPaiseCompact(99900)).toBe('₹999');
    expect(formatPaiseCompact(-1250000)).toBe('-₹12.5K');
  });
});
