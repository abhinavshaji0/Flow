import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Field, SectionLabel } from '@/components/form';
import { GhostPaceChart } from '@/components/ghost-pace-chart';
import { PrivacyAmount } from '@/components/privacy-amount';
import { getSetting, setSetting } from '@/db/queries/settings';
import {
  addWish, deleteWish, getCategoryTotals, getDayHistory, listWishlist, logPaceWin, resolveWish, savedByResisting,
  type DayHistory, type WishItem,
} from '@/db/queries/compete';
import {
  categoryDeltas, coolingLeft, formatLeft, ghostPace, lastPeriodResult, Period, recordWeek, zeroSpendStreaks,
  type CategoryDelta,
} from '@/lib/compete';
import { formatPaise, parseRupeesToPaise } from '@/lib/money';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';

const WEEK_LABELS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const short = (k: string) => { const [, m, d] = k.split('-').map(Number); return `${d} ${MONTHS[m - 1]}`; };

export default function CompeteScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const { dataVersion, bumpData, privacyMode } = useAppStore();
  const [period, setPeriod] = useState<Period>('week');
  const [hist, setHist] = useState<DayHistory | null>(null);
  const [deltas, setDeltas] = useState<CategoryDelta[]>([]);
  const [wishes, setWishes] = useState<WishItem[]>([]);
  const [saved, setSaved] = useState(0);
  const [promptDone, setPromptDone] = useState('');
  const [wishOpen, setWishOpen] = useState(true);
  const [wishName, setWishName] = useState('');
  const [wishPrice, setWishPrice] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());

  const load = useCallback(async () => {
    const n = new Date();
    setNow(n);
    const [h, c, w, s, p] = await Promise.all([
      getDayHistory(db), getCategoryTotals(db, period, n), listWishlist(db), savedByResisting(db),
      getSetting(db, 'pacePromptWeek'),
    ]);
    setHist(h);
    setDeltas(categoryDeltas(c.now, c.before));
    setWishes(w);
    setSaved(s);
    setPromptDone(p);
  }, [db, period]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load, dataVersion]);

  const pace = useMemo(() => (hist ? ghostPace(period, now, hist.spend, hist.active) : null), [hist, period, now]);
  const streaks = useMemo(() => (hist ? zeroSpendStreaks(now, hist.spend, hist.active, hist.zeroSpend) : null), [hist, now]);
  const record = useMemo(() => (hist ? recordWeek(now, hist.spend, hist.active) : null), [hist, now]);
  const lastWeek = useMemo(() => (hist ? lastPeriodResult('week', now, hist.spend, hist.active) : null), [hist, now]);

  if (!pace || !streaks) return <SafeAreaView style={{ flex: 1, backgroundColor: t.canvas }} />;

  const labels = period === 'week'
    ? WEEK_LABELS
    : pace.days.map((k, i) => (i === 0 || (i + 1) % 7 === 0 ? String(Number(k.slice(8))) : ''));
  const spentSoFar = pace.current[pace.todayIndex] ?? 0;
  const ahead = pace.aheadBy;
  const showPrompt = lastWeek && lastWeek.savedBy > 0 && promptDone !== lastWeek.start;

  const answerPrompt = async (log: boolean) => {
    if (!lastWeek) return;
    if (log) await logPaceWin(db, lastWeek.savedBy);
    await setSetting(db, 'pacePromptWeek', lastWeek.start);
    bumpData();
  };

  const add = async () => {
    const p = parseRupeesToPaise(wishPrice);
    try {
      await addWish(db, wishName, p && p > 0 ? p : 0);
      setWishName('');
      setWishPrice('');
      setError(null);
      bumpData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add');
    }
  };

  const resolve = async (w: WishItem, outcome: 'resisted' | 'bought') => {
    if (await resolveWish(db, w.id, outcome)) bumpData();
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.titleRow}>
          <Text style={[styles.title, { color: t.text }]}>Compete</Text>
          <View style={[styles.segment, { borderColor: t.border, backgroundColor: t.surface }]}>
            {(['week', 'month'] as Period[]).map((p) => (
              <Pressable
                key={p}
                onPress={() => setPeriod(p)}
                style={[styles.segItem, period === p && { backgroundColor: t.text }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: period === p }}
              >
                <Text style={{ color: period === p ? t.canvas : t.muted, fontWeight: '600', fontSize: 13 }}>
                  {p === 'week' ? 'Weekly' : 'Monthly'}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {showPrompt && lastWeek && (
          <Card style={{ gap: 10, borderColor: t.emerald }}>
            <Text style={{ color: t.text, fontWeight: '600' }}>
              You beat last week’s pace by {privacyMode ? '₹ ••••' : formatPaise(lastWeek.savedBy, { dropZeroPaise: true })}
            </Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>Log it as an asset transfer, so the savings actually move?</Text>
            <View style={styles.row}>
              <Button small label="Not now" onPress={() => answerPrompt(false)} style={{ flex: 1 }} />
              <Button small kind="good" label="Log as asset" onPress={() => answerPrompt(true)} style={{ flex: 1 }} />
            </View>
          </Card>
        )}

        <Card style={{ gap: 12 }}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: t.muted, fontSize: 13 }}>Controllable spend this {period}</Text>
              <PrivacyAmount paise={spentSoFar} style={[styles.big, { color: t.text }]} />
            </View>
            {ahead !== null && (
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={{ color: ahead >= 0 ? t.emerald : t.coral, fontWeight: '700', fontSize: 15 }}>
                  {ahead >= 0 ? 'Ahead of ghost' : 'Behind ghost'}
                </Text>
                <PrivacyAmount paise={Math.abs(ahead)} style={{ color: ahead >= 0 ? t.emerald : t.coral, fontSize: 13 }} />
              </View>
            )}
          </View>
          <GhostPaceChart pace={pace} labels={labels} />
          <Text style={{ color: t.muted, fontSize: 12 }}>
            {pace.ghost
              ? `Dotted: your average ${period === 'week' ? 'of the last 4 weeks' : 'of the last 3 months'}. Rent, EMIs and asset transfers don't count.`
              : `Your ghost appears after your first full ${period}. Rent, EMIs and asset transfers don't count.`}
          </Text>
        </Card>

        <View style={[styles.row, { marginTop: 10 }]}>
          <Card style={{ flex: 1 }}>
            <Text style={{ color: t.muted, fontSize: 13 }}>Zero-spend streak</Text>
            <Text style={[styles.big, { color: t.text }]}>{streaks.current} {streaks.current === 1 ? 'day' : 'days'}</Text>
            <Text style={{ color: t.muted, fontSize: 12 }}>Best {streaks.best}</Text>
          </Card>
          <Card style={{ flex: 1 }}>
            <Text style={{ color: t.muted, fontSize: 13 }}>Record week</Text>
            {record ? (
              <>
                <PrivacyAmount paise={record.spent} style={[styles.big, { color: t.emerald }]} numberOfLines={1} adjustsFontSizeToFit />
                <Text style={{ color: t.muted, fontSize: 12 }}>Week of {short(record.start)}</Text>
              </>
            ) : (
              <Text style={{ color: t.muted, fontSize: 13, marginTop: 8 }}>After your first full week</Text>
            )}
          </Card>
        </View>

        {deltas.length > 0 && (
          <>
            <SectionLabel>vs the same days last {period}</SectionLabel>
            <Card style={{ gap: 10 }}>
              {deltas.map((d) => (
                <View key={d.name} style={styles.row}>
                  <Text style={{ color: t.text, flex: 1 }} numberOfLines={1}>{d.name}</Text>
                  <PrivacyAmount
                    paise={d.delta}
                    format={{ showPlus: true }}
                    style={{ color: d.delta > 0 ? t.coral : t.emerald, fontWeight: '600' }}
                  />
                </View>
              ))}
            </Card>
          </>
        )}

        <Pressable onPress={() => setWishOpen((v) => !v)} accessibilityRole="button">
          <SectionLabel>{wishOpen ? '▾' : '▸'} 48-hour cooling-off list</SectionLabel>
        </Pressable>
        {wishOpen && (
          <Card style={{ gap: 10 }}>
            <View style={styles.row}>
              <Text style={{ color: t.muted, fontSize: 13, flex: 1 }}>Money saved by resisting</Text>
              <PrivacyAmount paise={saved} style={{ color: t.emerald, fontWeight: '700', fontSize: 16 }} />
            </View>
            <View style={styles.row}>
              <Field value={wishName} onChangeText={setWishName} placeholder="Something you want" style={{ flex: 2 }} maxLength={80} />
              <Field value={wishPrice} onChangeText={setWishPrice} placeholder="₹ price" keyboardType="decimal-pad" style={{ flex: 1 }} />
            </View>
            <Button small label="Add and wait 48 hours" onPress={add} disabled={!wishName.trim() || !wishPrice.trim()} />
            {error && <Text style={{ color: t.coral, fontSize: 13 }}>{error}</Text>}
            {wishes.map((w) => {
              const left = coolingLeft(w.created_at, now);
              return (
                <View key={w.id} style={[styles.wish, { borderTopColor: t.border }]}>
                  <Pressable
                    style={styles.row}
                    onLongPress={() =>
                      Alert.alert('Remove from the list?', w.item_name, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Remove', style: 'destructive', onPress: async () => { await deleteWish(db, w.id); bumpData(); } },
                      ])
                    }
                  >
                    <Text style={{ color: t.text, flex: 1 }} numberOfLines={1}>{w.item_name}</Text>
                    <PrivacyAmount paise={w.amount_paise} style={{ color: t.text, fontWeight: '600' }} />
                  </Pressable>
                  {left > 0 ? (
                    <Text style={{ color: t.muted, fontSize: 12 }}>Cooling off · {formatLeft(left)}</Text>
                  ) : (
                    <View style={styles.row}>
                      <Button small label="Still want it" onPress={() => resolve(w, 'bought')} style={{ flex: 1 }} />
                      <Button small kind="good" label="Resisted" onPress={() => resolve(w, 'resisted')} style={{ flex: 1 }} />
                    </View>
                  )}
                </View>
              );
            })}
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 120, gap: 10, paddingTop: 12 },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 28, fontWeight: '700' },
  segment: { flexDirection: 'row', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, padding: 3 },
  segItem: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  big: { fontSize: 22, fontWeight: '700', marginTop: 6 },
  wish: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 8 },
});
