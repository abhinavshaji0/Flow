import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { PrivacyAmount } from '@/components/privacy-amount';
import { getGoalStatus } from '@/db/queries/insights';
import type { GoalStatus } from '@/lib/goal';
import { useTheme } from '@/hooks/use-theme';
import { useAppStore } from '@/store/use-app-store';

/** This week's spending against the weekly goal. Hidden when no goal is set. Tap to change it. */
export function GoalBanner() {
  const db = useSQLiteContext();
  const t = useTheme();
  const dataVersion = useAppStore((s) => s.dataVersion);
  const [s, setS] = useState<GoalStatus | null>(null);

  const load = useCallback(async () => setS(await getGoalStatus(db)), [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load, dataVersion]);

  if (!s) return null;
  const pct = Math.min(1, s.spentPaise / s.goalPaise);
  return (
    <Pressable
      onPress={() => router.push('/settings')}
      accessibilityRole="button"
      accessibilityLabel={s.over ? 'Over your weekly goal. Tap to change the goal' : 'Weekly goal. Tap to change it'}
      style={[styles.box, { borderColor: s.over ? t.coral : t.border, backgroundColor: t.surface }]}
    >
      <View style={styles.row}>
        <Text style={{ color: s.over ? t.coral : t.text, fontWeight: '700', flex: 1 }}>
          {s.over ? '⚠ Danger mode: over your weekly goal' : 'Weekly goal'}
        </Text>
        <PrivacyAmount paise={s.spentPaise} style={{ color: t.text, fontWeight: '600' }} />
        <Text style={{ color: t.muted }}> / </Text>
        <PrivacyAmount paise={s.goalPaise} style={{ color: t.muted }} />
      </View>
      <View style={[styles.track, { backgroundColor: t.canvas }]}>
        <View style={[styles.fill, { width: `${pct * 100}%`, backgroundColor: s.over ? t.coral : pct > 0.8 ? '#f2a600' : t.emerald }]} />
      </View>
      <Text style={{ color: t.muted, fontSize: 12 }}>
        {s.over ? 'Over by ' : 'Left this week: '}
        <PrivacyAmount paise={Math.abs(s.leftPaise)} style={{ color: s.over ? t.coral : t.text, fontSize: 12, fontWeight: '600' }} />
        {' · resets Monday'}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center' },
  track: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3 },
});
