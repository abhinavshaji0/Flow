import { formatPaise } from './money';

/**
 * IOU math. Every amount is integer paise. Sign convention, as in the plan:
 * positive = they owe you (receivable), negative = you owe them (payable).
 */

/**
 * Splits a total into `ways` shares that add up exactly. Leftover paise go to
 * the first shares, so ₹100 / 3 = 33.34 + 33.33 + 33.33.
 */
export function splitEvenly(totalPaise: number, ways: number): number[] {
  if (!Number.isInteger(totalPaise) || totalPaise < 0) throw new Error('Total must be whole paise');
  if (!Number.isInteger(ways) || ways < 1) throw new Error('Split needs at least one share');
  const base = Math.floor(totalPaise / ways);
  const extra = totalPaise - base * ways;
  return Array.from({ length: ways }, (_, i) => base + (i < extra ? 1 : 0));
}

export type SplitPlan = { myPaise: number; shares: { personId: number; paise: number }[] };

/**
 * Checks a "Split & Log IOU" before it is saved: every friend share is positive,
 * your share is not negative, and the parts add up to the bill exactly.
 * Returns an error message, or null when it is valid.
 */
export function validateSplit(totalPaise: number, plan: SplitPlan): string | null {
  if (!Number.isInteger(totalPaise) || totalPaise <= 0) return 'Type the bill amount first';
  if (plan.shares.length === 0) return 'Pick at least one person to split with';
  const ids = new Set<number>();
  for (const s of plan.shares) {
    if (!Number.isInteger(s.paise) || s.paise <= 0) return 'Every share must be more than ₹0';
    if (ids.has(s.personId)) return 'A person is in the split twice';
    ids.add(s.personId);
  }
  if (!Number.isInteger(plan.myPaise) || plan.myPaise < 0) return 'Friend shares are more than the bill';
  const sum = plan.myPaise + plan.shares.reduce((a, s) => a + s.paise, 0);
  if (sum !== totalPaise) return 'Shares do not add up to the bill';
  return null;
}

/**
 * The signed row for a repayment of `amountPaise` against a balance of `netPaise`.
 * A settlement always moves the balance toward zero and never past it.
 * Returns null when there is nothing to settle or the amount is too big.
 */
export function settlementRow(netPaise: number, amountPaise: number): number | null {
  if (netPaise === 0) return null;
  if (!Number.isInteger(amountPaise) || amountPaise <= 0) return null;
  if (amountPaise > Math.abs(netPaise)) return null;
  return netPaise > 0 ? -amountPaise : amountPaise;
}

/** Digits only; a bare 10-digit Indian mobile gets the 91 country code. Null if it can't be a phone number. */
export function normalisePhone(input: string | null | undefined): string | null {
  if (!input) return null;
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? digits : null;
}

export type NudgeEntry = { amount_signed_paise: number; note: string | null; created_at: string; is_settlement: number };

/**
 * A polite reminder listing what is still open, oldest first.
 * Only used when they owe you (net > 0); returns null otherwise.
 * GUESS: lists only unsettled lends, worked out first-in-first-out against repayments.
 */
export function nudgeMessage(name: string, netPaise: number, entries: NudgeEntry[]): string | null {
  if (netPaise <= 0) return null;
  const fmt = (p: number) => formatPaise(p, { dropZeroPaise: true });
  // Pay off the oldest lends first with everything that reduced the balance.
  const sorted = [...entries].sort((a, b) => a.created_at.localeCompare(b.created_at));
  let credit = sorted.filter((e) => e.amount_signed_paise < 0).reduce((a, e) => a - e.amount_signed_paise, 0);
  const open: string[] = [];
  for (const e of sorted) {
    if (e.amount_signed_paise <= 0) continue;
    const left = e.amount_signed_paise - Math.min(credit, e.amount_signed_paise);
    credit = Math.max(0, credit - e.amount_signed_paise);
    if (left > 0) {
      const day = e.created_at.slice(0, 10).split('-').reverse().slice(0, 2).join('/');
      open.push(`• ${e.note?.trim() || 'Paid for you'} (${day}): ${fmt(left)}`);
    }
  }
  return [
    `Hi ${name}, a quick reminder about ${fmt(netPaise)} pending between us:`,
    ...open,
    'No rush, settle whenever it suits you. Thanks!',
  ].join('\n');
}

export function whatsappUrl(text: string, phone?: string | null): string {
  const p = normalisePhone(phone);
  return `whatsapp://send?${p ? `phone=${p}&` : ''}text=${encodeURIComponent(text)}`;
}
