import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AssetRateBar } from '@/components/asset-rate-bar';
import { BalanceSheetGrid } from '@/components/balance-sheet-grid';
import { CategoryIcon } from '@/components/category-icon';
import { CategoryPie } from '@/components/category-pie';
import { GoalBanner } from '@/components/goal-banner';
import { PrivacyAmount } from '@/components/privacy-amount';
import {
  getMonthSummary,
  getRecentTransactions,
  RecentTransaction,
} from '@/db/queries/balance-sheet';
import { getIouTotals, IouTotals } from '@/db/queries/ious';
import { countPendingDrafts } from '@/db/queries/checkins';
import { UpiAccessBanner } from '@/components/upi-access-banner';
import { BUCKET_LABEL, SheetSummary, summarise } from '@/lib/sheet';
import { useAppStore } from '@/store/use-app-store';
import { bucketColor, useTheme } from '@/hooks/use-theme';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function whenLabel(createdAt: string, timeSet: number): string {
  // created_at is local time "YYYY-MM-DD HH:MM:SS"; time_set = 0 means no time was given.
  const [date, time] = createdAt.split(' ');
  const today = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  const todayKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const hm = timeSet ? ` ${time?.slice(0, 5) ?? ''}` : '';
  if (date === todayKey) return `Today${hm}`;
  const [, m, d] = date.split('-');
  return `${d}/${m}${hm}`;
}

export default function SheetScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const { privacyMode, togglePrivacy, dataVersion } = useAppStore();
  const [summary, setSummary] = useState<SheetSummary>(() => summarise([]));
  const [recent, setRecent] = useState<RecentTransaction[]>([]);
  const [ious, setIous] = useState<IouTotals>({ receivablePaise: 0, payablePaise: 0 });
  const [drafts, setDrafts] = useState(0);

  const load = useCallback(async () => {
    const [s, r, i, d] = await Promise.all([
      getMonthSummary(db), getRecentTransactions(db), getIouTotals(db), countPendingDrafts(db),
    ]);
    setSummary(s);
    setRecent(r);
    setIous(i);
    setDrafts(d);
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );
  useEffect(() => {
    load();
  }, [load, dataVersion]);

  const net = summary.cashLeftPaise;

  const header = (
    <View style={styles.headerWrap}>
      {/* Net position + tap-to-blur */}
      <View style={styles.topRow}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.overline, { color: t.muted }]}>
            Cash left after assets · {MONTHS[new Date().getMonth()]}
          </Text>
          <PrivacyAmount
            paise={net}
            format={{ showPlus: true }}
            style={[styles.net, { color: net >= 0 ? t.emerald : t.coral }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          />
        </View>
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="Settings, reminders and backup"
          hitSlop={12}
          style={[styles.eye, { borderColor: t.border, backgroundColor: t.surface }]}
        >
          <Text style={{ color: t.text, fontSize: 13, fontWeight: '600' }}>Settings</Text>
        </Pressable>
        <Pressable
          onPress={togglePrivacy}
          accessibilityRole="switch"
          accessibilityLabel="Hide amounts"
          accessibilityState={{ checked: privacyMode }}
          hitSlop={12}
          style={[styles.eye, { borderColor: t.border, backgroundColor: privacyMode ? t.text : t.surface }]}
        >
          <Text style={{ color: privacyMode ? t.canvas : t.text, fontSize: 13, fontWeight: '600' }}>
            {privacyMode ? 'Show' : 'Hide'}
          </Text>
        </Pressable>
      </View>

      {drafts > 0 && (
        <Pressable
          onPress={() => router.push('/review-drafts')}
          accessibilityRole="button"
          style={({ pressed }) => [
            styles.banner,
            { borderColor: t.coral, backgroundColor: pressed ? t.pressed : t.surface },
          ]}
        >
          <Text style={{ color: t.text, fontWeight: '600', flex: 1 }}>
            {drafts === 1 ? '1 UPI payment to review' : `${drafts} UPI payments to review`}
          </Text>
          <Text style={{ color: t.coral, fontWeight: '600' }}>Review ›</Text>
        </Pressable>
      )}
      <UpiAccessBanner />
      <GoalBanner />

      <BalanceSheetGrid s={summary} ious={ious} />
      <AssetRateBar pct={summary.assetRatePct} />
      <CategoryPie />

      <Text style={[styles.section, { color: t.muted }]}>Recent</Text>
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top']}>
      <FlatList
        data={recent}
        keyExtractor={(i) => String(i.id)}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        ListEmptyComponent={
          <Text style={[styles.empty, { color: t.muted }]}>
            Nothing logged yet. Tap + to log your first entry. Hold an entry to edit it.
          </Text>
        }
        ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: t.border }]} />}
        renderItem={({ item }) => {
          const inflow = item.type === 'income';
          return (
            <Pressable
              onLongPress={() => router.push({ pathname: '/edit-entry', params: { id: String(item.id) } })}
              delayLongPress={350}
              accessibilityHint="Hold to edit or delete"
              style={({ pressed }) => [styles.txRow, pressed && { backgroundColor: t.pressed }]}
            >
              <View style={[styles.txIcon, { backgroundColor: t.surface, borderColor: t.border }]}>
                <CategoryIcon name={item.category_icon} color={bucketColor(t, item.type)} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.txName, { color: t.text }]} numberOfLines={1}>
                  {item.category_name ?? BUCKET_LABEL[item.type]}
                </Text>
                <Text style={[styles.txMeta, { color: t.muted }]}>
                  {BUCKET_LABEL[item.type]}
                  {item.type === 'expense' ? (item.is_fixed ? ' · Fixed' : ' · Controllable') : ''}
                  {' · '}
                  {whenLabel(item.created_at, item.time_set)}
                </Text>
                {item.note ? (
                  <Text style={[styles.txMeta, { color: t.muted, fontStyle: 'italic' }]} numberOfLines={1}>
                    {item.note}
                  </Text>
                ) : null}
              </View>
              <PrivacyAmount
                paise={item.amount_paise}
                format={{ showPlus: inflow }}
                style={[styles.txAmt, { color: bucketColor(t, item.type) }]}
              />
            </Pressable>
          );
        }}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 120 },
  headerWrap: { gap: 12, paddingTop: 12 },
  topRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  overline: { fontSize: 13, fontWeight: '500' },
  net: { fontSize: 36, fontWeight: '700', marginTop: 2 },
  eye: {
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 999,
    paddingHorizontal: 14, paddingVertical: 8, marginLeft: 12,
  },
  banner: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 14,
    paddingHorizontal: 14, paddingVertical: 12,
  },
  section: { fontSize: 13, fontWeight: '600', marginTop: 12, marginBottom: 4 },
  empty: { textAlign: 'center', marginTop: 24, fontSize: 14 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 44 },
  txRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12, borderRadius: 10 },
  txIcon: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  txName: { fontSize: 15, fontWeight: '500' },
  txMeta: { fontSize: 12, marginTop: 2 },
  txAmt: { fontSize: 15, fontWeight: '600' },
});
