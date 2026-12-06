import { groupIndian } from './money';

// Pure state machine for the numeric keypad. The entry is kept as the string
// the user typed ("250.5") and converted to paise without floating point.

export type KeypadKey = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9' | '.' | 'back';

/** ₹99,99,999.99 is plenty for a personal tracker and keeps paise a safe integer. */
export const MAX_RUPEE_DIGITS = 7;

export function pressKey(entry: string, key: KeypadKey): string {
  if (key === 'back') return entry.slice(0, -1);

  const [whole, frac] = entry.split('.');
  const hasDot = entry.includes('.');

  if (key === '.') {
    if (hasDot) return entry;
    return entry === '' ? '0.' : `${entry}.`;
  }

  if (hasDot) {
    if ((frac ?? '').length >= 2) return entry; // max 2 decimals
    return entry + key;
  }

  if (whole === '0') return key; // replace a lone leading zero
  if (whole.length >= MAX_RUPEE_DIGITS) return entry;
  return entry + key;
}

/** "250.5" -> 25050, "" -> 0, "0." -> 0. */
export function entryToPaise(entry: string): number {
  if (!entry) return 0;
  const [whole, frac = ''] = entry.split('.');
  const rupees = parseInt(whole || '0', 10);
  const paise = parseInt((frac + '00').slice(0, 2), 10);
  return rupees * 100 + paise;
}

/** Display form of the raw entry with Indian grouping, keeping a trailing dot. */
export function entryDisplay(entry: string): string {
  if (!entry) return '0';
  const [whole, frac] = entry.split('.');
  const grouped = groupIndian(whole || '0');
  return entry.includes('.') ? `${grouped}.${frac}` : grouped;
}
