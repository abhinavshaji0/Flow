import { useState } from 'react';
import { LayoutChangeEvent, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Line, Path } from 'react-native-svg';
import type { Pace } from '@/lib/compete';
import { useTheme } from '@/hooks/use-theme';

const H = 160;
const PAD = 8;

function path(values: number[], n: number, max: number, w: number): string {
  const x = (i: number) => PAD + (n === 1 ? 0 : (i * (w - 2 * PAD)) / (n - 1));
  const y = (v: number) => H - PAD - (max === 0 ? 0 : (v / max) * (H - 2 * PAD));
  return values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
}

/**
 * Solid line = you (cumulative controllable spend so far); dotted = ghost.
 * Plain react-native-svg (already a dependency) instead of a chart library.
 * Emerald while you're at or under the ghost, coral when over.
 */
export function GhostPaceChart({ pace, labels }: { pace: Pace; labels: string[] }) {
  const t = useTheme();
  const [w, setW] = useState(0);
  const n = pace.days.length;
  const max = Math.max(1, ...pace.current, ...(pace.ghost ?? []));
  const winning = pace.aheadBy === null || pace.aheadBy >= 0;
  const color = winning ? t.emerald : t.coral;
  const last = pace.current.length - 1;
  const lx = PAD + (n === 1 ? 0 : (last * (w - 2 * PAD)) / (n - 1));
  const ly = H - PAD - (pace.current[last] / max) * (H - 2 * PAD);

  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} accessible accessibilityLabel="Ghost pace chart">
      {w > 0 && (
        <Svg width={w} height={H}>
          <Line x1={PAD} x2={w - PAD} y1={H - PAD} y2={H - PAD} stroke={t.border} strokeWidth={1} />
          {pace.ghost && (
            <Path d={path(pace.ghost, n, max, w)} stroke={t.muted} strokeWidth={2} strokeDasharray="4 5" fill="none" />
          )}
          {last >= 0 && <Path d={path(pace.current, n, max, w)} stroke={color} strokeWidth={3} fill="none" strokeLinejoin="round" />}
          {last >= 0 && <Circle cx={lx} cy={ly} r={4.5} fill={color} />}
        </Svg>
      )}
      <View style={styles.labels}>
        {labels.map((l, i) => (
          <Text key={i} style={[styles.label, { color: i === pace.todayIndex ? t.text : t.muted }]}>{l}</Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  labels: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2, marginTop: 4 },
  label: { fontSize: 11, fontWeight: '500' },
});
