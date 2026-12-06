import { splitEvenly, validateSplit } from './iou';
import { parseRupeesToPaise } from './money';

/**
 * Who owes what from one bill. People with a typed amount owe exactly that;
 * the rest of the bill is split evenly between everyone else (you included
 * when "Me" is on). With "Me" off and everyone typed, what's left is yours.
 */
export type SplitDraft = {
  totalPaise: number;
  includeMe: boolean;
  people: number[];
  /** Typed rupee amounts by person id; missing or blank = even share. */
  typed: Record<number, string>;
};

export type SplitResult = {
  myPaise: number;
  shares: { personId: number; paise: number }[];
  error: string | null;
};

export function planSplit(d: SplitDraft): SplitResult {
  const typedPaise = new Map<number, number>();
  for (const id of d.people) {
    const raw = d.typed[id]?.trim();
    if (!raw) continue;
    const p = parseRupeesToPaise(raw);
    if (p == null || p <= 0) {
      return { myPaise: 0, shares: [], error: 'Type a valid amount for everyone, or leave it blank' };
    }
    typedPaise.set(id, p);
  }
  const typedSum = [...typedPaise.values()].reduce((a, b) => a + b, 0);
  const rest = d.totalPaise - typedSum;
  if (d.totalPaise > 0 && rest < 0) {
    return { myPaise: 0, shares: [], error: 'Their amounts add up to more than the bill' };
  }
  const auto = d.people.filter((id) => !typedPaise.has(id));
  const ways = auto.length + (d.includeMe ? 1 : 0);
  const parts = ways > 0 && rest >= 0 ? splitEvenly(rest, ways) : [];
  const shares = d.people.map((personId) => ({
    personId,
    paise: typedPaise.get(personId) ?? parts[auto.indexOf(personId)] ?? 0,
  }));
  const myPaise = d.totalPaise - shares.reduce((a, s) => a + s.paise, 0);
  return { myPaise, shares, error: validateSplit(d.totalPaise, { myPaise, shares }) };
}
