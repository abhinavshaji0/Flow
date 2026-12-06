import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { G, Path, Text as SvgText } from 'react-native-svg';
import { useSQLiteContext } from 'expo-sqlite';
import { useFocusEffect } from 'expo-router';
import { Card } from '@/components/form';
import { PrivacyAmount } from '@/components/privacy-amount';
import { getCategoryBreakdown } from '@/db/queries/insights';
import { arcPath, Slice, toSlices } from '@/lib/breakdown';
import type { Period } from '@/lib/compete';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { useAppStore } from '@/store/use-app-store';

// Validated categorical order (dataviz default palette), light / dark steps.
// Slot 8 is the neutral "Other".
const SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef'],
};
const OTHER = { light: '#9c9c9c', dark: '#6b6b6b' };

const SIZE = 180;
const C = SIZE / 2;

/** Donut of this week's or month's spending by category, with a legend. Tap a slice or row to focus it. */
export function CategoryPie() {
  const db = useSQLiteContext();
  const t = useTheme();
  const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  const dataVersion = useAppStore((s) => s.dataVersion);
  const privacy = useAppStore((s) => s.privacyMode);
  const [period, setPeriod] = useState<Period>('week');
  const [slices, setSlices] = useState<Slice[]>([]);
  const [focus, setFocus] = useState<string | null>(null);

  const load = useCallback(async () => {
    setSlices(toSlices(await getCategoryBreakdown(db, period)));
  }, [db, period]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load, dataVersion]);

  const color = (s: Slice, i: number) => (s.name === 'Other' && !s.icon ? OTHER[scheme] : SERIES[scheme][i % 7]);
  const total = slices.reduce((a, s) => a + s.paise, 0);
  const focused = slices.find((s) => s.name === focus) ?? null;

  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.head}>
        <Text style={{ color: t.text, fontSize: 15, fontWeight: '600', flex: 1 }}>Spending by category</Text>
        <View style={[styles.seg, { borderColor: t.border, backgroundColor: t.canvas }]}>
          {(['week', 'month'] as const).map((p) => (
            <Pressable
              key={p}
              onPress={() => { setPeriod(p); setFocus(null); }}
              style={[styles.segItem, period === p && { backgroundColor: t.surface, borderColor: t.border }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: period === p }}
            >
              <Text style={{ color: period === p ? t.text : t.muted, fontSize: 12, fontWeight: '600' }}>
                {p === 'week' ? 'This week' : 'This month'}
              </Text>
            </Pressable>
          ))}
        </View>
      </View>

      {slices.length === 0 ? (
        <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center', paddingVertical: 16 }}>
          No expenses {period === 'week' ? 'this week' : 'this month'} yet.
        </Text>
      ) : (
        <View style={styles.body}>
          <Svg width={SIZE} height={SIZE} accessibilityLabel="Pie chart of spending by category">
            <G>
              {slices.map((s, i) => (
                <Path
                  key={s.name}
                  d={arcPath(C, focus === s.name ? C - 2 : C - 8, C - 38, s.startAngle, s.endAngle)}
                  fill={color(s, i)}
                  opacity={focus && focus !== s.name ? 0.35 : 1}
                  stroke={t.surface}
                  strokeWidth={slices.length > 1 ? 2 : 0}
                  onPress={() => setFocus((f) => (f === s.name ? null : s.name))}
                />
              ))}
            </G>
            <SvgText x={C} y={C - 4} textAnchor="middle" fontSize={11} fill={t.muted}>
              {focused ? focused.name.slice(0, 14) : 'Total'}
            </SvgText>
            <SvgText x={C} y={C + 14} textAnchor="middle" fontSize={14} fontWeight="700" fill={t.text}>
              {privacy ? '••••' : `${Math.round((focused ? focused.share : 1) * 100)}%`}
            </SvgText>
          </Svg>

          <View style={styles.legend}>
            {slices.map((s, i) => (
              <Pressable
                key={s.name}
                onPress={() => setFocus((f) => (f === s.name ? null : s.name))}
                style={[styles.legendRow, focus === s.name && { backgroundColor: t.pressed }]}
              >
                <View style={[styles.swatch, { backgroundColor: color(s, i) }]} />
                <Text style={{ color: t.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{s.name}</Text>
                <Text style={{ color: t.muted, fontSize: 12, width: 34, textAlign: 'right' }}>{Math.round(s.share * 100)}%</Text>
                <PrivacyAmount paise={s.paise} format={{ dropZeroPaise: true }} style={{ color: t.text, fontSize: 13, minWidth: 64, textAlign: 'right' }} />
              </Pressable>
            ))}
            <View style={[styles.legendRow, { borderTopWidth: StyleSheet.hairlineWidth, borderColor: t.border }]}>
              <Text style={{ color: t.muted, fontSize: 13, flex: 1 }}>Total</Text>
              <PrivacyAmount paise={total} format={{ dropZeroPaise: true }} style={{ color: t.text, fontSize: 13, fontWeight: '600' }} />
            </View>
          </View>
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  seg: { flexDirection: 'row', borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, padding: 2 },
  segItem: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  body: { alignItems: 'center', gap: 12 },
  legend: { alignSelf: 'stretch', gap: 2 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 5, paddingHorizontal: 4, borderRadius: 6 },
  swatch: { width: 10, height: 10, borderRadius: 3 },
});
