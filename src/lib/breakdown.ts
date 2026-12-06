/**
 * Category breakdown for the pie chart. Pure, so it is unit-tested.
 */

export type CategoryTotal = { name: string; icon: string | null; paise: number };
export type Slice = CategoryTotal & { share: number; startAngle: number; endAngle: number };

/** Biggest first; anything past `maxSlices - 1` is merged into "Other". */
export function toSlices(rows: CategoryTotal[], maxSlices = 7): Slice[] {
  const positive = rows.filter((r) => r.paise > 0).sort((a, b) => b.paise - a.paise || a.name.localeCompare(b.name));
  let kept = positive;
  if (positive.length > maxSlices) {
    const head = positive.slice(0, maxSlices - 1);
    const rest = positive.slice(maxSlices - 1).reduce((a, r) => a + r.paise, 0);
    kept = [...head, { name: 'Other', icon: null, paise: rest }];
  }
  const total = kept.reduce((a, r) => a + r.paise, 0);
  let angle = 0;
  return kept.map((r) => {
    const share = total ? r.paise / total : 0;
    const startAngle = angle;
    angle += share * Math.PI * 2;
    return { ...r, share, startAngle, endAngle: angle };
  });
}

/** SVG path for a donut segment centred on (c, c). Angles in radians, 0 = 12 o'clock, clockwise. */
export function arcPath(c: number, rOuter: number, rInner: number, start: number, end: number): string {
  // A full circle can't be one arc; split it in two.
  if (end - start >= Math.PI * 2 - 1e-9) {
    const mid = start + Math.PI;
    return `${arcPath(c, rOuter, rInner, start, mid)} ${arcPath(c, rOuter, rInner, mid, end)}`;
  }
  const pt = (r: number, a: number) => `${(c + r * Math.sin(a)).toFixed(2)} ${(c - r * Math.cos(a)).toFixed(2)}`;
  const large = end - start > Math.PI ? 1 : 0;
  return [
    `M ${pt(rOuter, start)}`,
    `A ${rOuter} ${rOuter} 0 ${large} 1 ${pt(rOuter, end)}`,
    `L ${pt(rInner, end)}`,
    `A ${rInner} ${rInner} 0 ${large} 0 ${pt(rInner, start)}`,
    'Z',
  ].join(' ');
}
