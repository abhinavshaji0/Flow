import { entryDisplay, entryToPaise, KeypadKey, pressKey } from '../keypad';

const type = (keys: string) =>
  keys.split('').reduce((e, k) => pressKey(e, (k === '<' ? 'back' : k) as KeypadKey), '');

describe('keypad', () => {
  it('builds amounts in exact paise', () => {
    expect(type('250.5')).toBe('250.5');
    expect(entryToPaise(type('250.5'))).toBe(25050);
    expect(entryToPaise(type('1240.50'))).toBe(124050);
    expect(entryToPaise('0.29')).toBe(29);
    expect(entryToPaise('1.15')).toBe(115);
  });
  it('caps decimals at two and allows one dot', () => {
    expect(type('9.999')).toBe('9.99');
    expect(type('1..2')).toBe('1.2');
  });
  it('handles leading zeros and a bare dot', () => {
    expect(type('007')).toBe('7');
    expect(type('.5')).toBe('0.5');
    expect(entryToPaise('0.')).toBe(0);
    expect(entryToPaise('')).toBe(0);
  });
  it('backspaces', () => {
    expect(type('12<3')).toBe('13');
    expect(type('<')).toBe('');
  });
  it('caps rupee digits at seven', () => {
    expect(type('123456789')).toBe('1234567');
  });
  it('displays with Indian grouping', () => {
    expect(entryDisplay('')).toBe('0');
    expect(entryDisplay('123456')).toBe('1,23,456');
    expect(entryDisplay('1000.')).toBe('1,000.');
    expect(entryDisplay('1000.5')).toBe('1,000.5');
  });
});
