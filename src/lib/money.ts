/**
 * Money helpers. Every amount in the app is an integer number of paise
 * (₹250.50 === 25050). These helpers only use integer and string maths,
 * so there is no floating-point drift.
 */

export interface FormatPaiseOptions {
  /** Prefix positive amounts with "+" (for IOU balances). Default false. */
  showPlus?: boolean;
  /** Render ₹250.00 as ₹250. Default false. */
  dropZeroPaise?: boolean;
  /** Currency symbol. Default "₹". Pass "" for a bare number. */
  symbol?: string;
}

function assertPaise(paise: number): void {
  if (!Number.isSafeInteger(paise)) {
    throw new TypeError(`Expected an integer number of paise, got ${paise}`);
  }
}

/** Groups digits the Indian way: 1234567 -> "12,34,567". */
export function groupIndian(digits: string): string {
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  let rest = digits.slice(0, -3);
  const parts: string[] = [];
  while (rest.length > 2) {
    parts.unshift(rest.slice(-2));
    rest = rest.slice(0, -2);
  }
  if (rest) parts.unshift(rest);
  return `${parts.join(',')},${last3}`;
}

/** 25050 -> "₹250.50", -1234567 -> "-₹12,345.67", 10000000 -> "₹1,00,000.00". */
export function formatPaise(paise: number, options: FormatPaiseOptions = {}): string {
  assertPaise(paise);
  const { showPlus = false, dropZeroPaise = false, symbol = '₹' } = options;

  const abs = Math.abs(paise);
  const rupees = Math.floor(abs / 100);
  const fraction = abs % 100;

  let body = groupIndian(String(rupees));
  if (!(dropZeroPaise && fraction === 0)) {
    body += `.${String(fraction).padStart(2, '0')}`;
  }

  const sign = paise < 0 ? '-' : paise > 0 && showPlus ? '+' : '';
  return `${sign}${symbol}${body}`;
}

/**
 * Parses what a person types into paise. Accepts "250", "250.5", "1,240.50",
 * "₹ 99", "Rs. 99", "INR 99" and a leading "-". Returns null for anything
 * else, including more than two decimal places.
 */
export function parseRupeesToPaise(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/^(-?)\s*(?:₹|rs\.?|inr)\s*/i, '$1')
    .replace(/,/g, '');

  const match = /^(-?)(\d*)(?:\.(\d{0,2}))?$/.exec(cleaned);
  if (!match) return null;

  const [, minus, whole, frac = ''] = match;
  if (whole === '' && frac === '') return null;

  const paise = Number(whole || '0') * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(paise)) return null;
  return minus && paise !== 0 ? -paise : paise;
}

/** Exact sum of paise amounts. Throws if any value is not an integer. */
export function sumPaise(amounts: readonly number[]): number {
  let total = 0;
  for (const a of amounts) {
    assertPaise(a);
    total += a;
  }
  assertPaise(total);
  return total;
}

/** Short form for tight cards: 1250000 -> "₹12.5K", 25000000 -> "₹2.5L", 99900 -> "₹999". */
export function formatPaiseCompact(paise: number): string {
  assertPaise(paise);
  const rupees = Math.abs(paise) / 100;
  const sign = paise < 0 ? '-' : '';
  const trim = (n: number) => n.toFixed(1).replace(/\.0$/, '');
  if (rupees >= 1_00_00_000) return `${sign}₹${trim(rupees / 1_00_00_000)}Cr`;
  if (rupees >= 1_00_000) return `${sign}₹${trim(rupees / 1_00_000)}L`;
  if (rupees >= 10_000) return `${sign}₹${trim(rupees / 1_000)}K`;
  return formatPaise(paise, { dropZeroPaise: true });
}
