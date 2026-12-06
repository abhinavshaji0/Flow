import { formatPaise, groupIndian, parseRupeesToPaise, sumPaise } from '../money';

describe('formatPaise', () => {
  it.each([
    [25050, '₹250.50'],
    [0, '₹0.00'],
    [1, '₹0.01'],
    [10, '₹0.10'],
    [99, '₹0.99'],
    [100, '₹1.00'],
    [123456, '₹1,234.56'],
    [10000000, '₹1,00,000.00'],
    [123456789, '₹12,34,567.89'],
    [-25050, '-₹250.50'],
    [-1, '-₹0.01'],
  ])('formats %i as %s', (paise, expected) => {
    expect(formatPaise(paise)).toBe(expected);
  });

  it('shows a plus sign only when asked, and never on zero', () => {
    expect(formatPaise(50000, { showPlus: true })).toBe('+₹500.00');
    expect(formatPaise(0, { showPlus: true })).toBe('₹0.00');
    expect(formatPaise(-50000, { showPlus: true })).toBe('-₹500.00');
  });

  it('can drop .00 but keeps real paise', () => {
    expect(formatPaise(200000, { dropZeroPaise: true })).toBe('₹2,000');
    expect(formatPaise(200050, { dropZeroPaise: true })).toBe('₹2,000.50');
  });

  it('supports a custom or empty symbol', () => {
    expect(formatPaise(25050, { symbol: '' })).toBe('250.50');
    expect(formatPaise(25050, { symbol: 'Rs ' })).toBe('Rs 250.50');
  });

  it('rejects non-integer and unsafe input', () => {
    expect(() => formatPaise(250.5)).toThrow(TypeError);
    expect(() => formatPaise(NaN)).toThrow(TypeError);
    expect(() => formatPaise(Number.MAX_SAFE_INTEGER + 1)).toThrow(TypeError);
  });
});

describe('groupIndian', () => {
  it.each([
    ['1', '1'],
    ['999', '999'],
    ['1000', '1,000'],
    ['99999', '99,999'],
    ['100000', '1,00,000'],
    ['1234567', '12,34,567'],
    ['123456789', '12,34,56,789'],
  ])('%s -> %s', (input, expected) => {
    expect(groupIndian(input)).toBe(expected);
  });
});

describe('parseRupeesToPaise', () => {
  it.each([
    ['250', 25000],
    ['250.5', 25050],
    ['250.50', 25050],
    ['250.', 25000],
    ['.5', 50],
    ['0.01', 1],
    ['1,240.50', 124050],
    ['₹ 99', 9900],
    ['₹2,000', 200000],
    ['Rs. 99', 9900],
    ['rs 99.9', 9990],
    ['INR 99', 9900],
    ['  42  ', 4200],
    ['-200', -20000],
    ['-0', 0],
  ])('parses %p as %i', (input, expected) => {
    expect(parseRupeesToPaise(input)).toBe(expected);
  });

  it.each(['', ' ', '.', 'abc', '12.345', '1.2.3', '₹', '--5', '5-'])(
    'rejects %p',
    (input) => {
      expect(parseRupeesToPaise(input)).toBeNull();
    },
  );

  it('avoids the classic float error (0.1 + 0.2, 1.15 * 100)', () => {
    expect(parseRupeesToPaise('1.15')).toBe(115); // 1.15 * 100 === 114.99999999999999
    expect(parseRupeesToPaise('0.29')).toBe(29); // 0.29 * 100 === 28.999999999999996
    expect(sumPaise([parseRupeesToPaise('0.1')!, parseRupeesToPaise('0.2')!])).toBe(30);
  });

  it('round-trips with formatPaise', () => {
    for (const p of [0, 1, 99, 25050, 124050, 10000000, 123456789]) {
      expect(parseRupeesToPaise(formatPaise(p))).toBe(p);
    }
  });
});

describe('sumPaise', () => {
  it('adds exactly', () => {
    expect(sumPaise([])).toBe(0);
    expect(sumPaise([50000, -70000])).toBe(-20000);
  });

  it('rejects fractional paise', () => {
    expect(() => sumPaise([100, 0.5])).toThrow(TypeError);
  });
});
