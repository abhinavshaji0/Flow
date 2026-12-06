import { StyleSheet, Text, View } from 'react-native';
import { tabular, useTheme } from '@/hooks/use-theme';

/** Share of this month's income moved into assets (the Rich Dad ratio). */
export function AssetRateBar({ pct }: { pct: number | null }) {
  const t = useTheme();
  const fill = pct == null ? 0 : Math.max(0, Math.min(100, pct));
  // A percentage reveals little on its own, so it is not masked by the privacy toggle.
  const label = pct == null ? 'No income yet' : `${pct.toFixed(pct >= 10 ? 0 : 1)}%`;
  return (
    <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={styles.head}>
        <Text style={[styles.title, { color: t.muted }]}>Asset rate</Text>
        <Text style={[styles.pct, tabular, { color: pct ? t.emerald : t.muted }]}>{label}</Text>
      </View>
      <View style={[styles.track, { backgroundColor: t.border }]}>
        <View style={[styles.fill, { width: `${fill}%`, backgroundColor: t.emerald }]} />
      </View>
      <Text style={[styles.caption, { color: t.muted }]}>of this month's income went into assets</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  title: { fontSize: 13, fontWeight: '500' },
  pct: { fontSize: 20, fontWeight: '600' },
  track: { height: 8, borderRadius: 4, marginTop: 10, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4 },
  caption: { fontSize: 12, marginTop: 8 },
});
