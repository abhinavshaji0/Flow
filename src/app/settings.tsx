import { useCallback, useEffect, useState } from 'react';
import { AppState, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Field, ScreenHeader, SectionLabel } from '@/components/form';
import { getSetting, parseTime, setSetting } from '@/db/queries/settings';
import { parseGoal } from '@/lib/goal';
import { formatPaise, parseRupeesToPaise } from '@/lib/money';
import { useAppStore } from '@/store/use-app-store';
import {
  askExactAlarms, askNotificationPermission, hasExactAlarms, hasNotificationPermission, rescheduleCheckins,
} from '@/services/notifications';
import { useTheme } from '@/hooks/use-theme';
import { isPermissionGranted, openNotificationSettings } from '../../modules/upi-listener';

function Row({ label, sub, right }: { label: string; sub?: string; right?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 15 }}>{label}</Text>
        {sub ? <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>{sub}</Text> : null}
      </View>
      {right}
    </View>
  );
}

function LinkRow({ label, sub, href }: { label: string; sub?: string; href: '/backup' | '/review-drafts' | '/bills' }) {
  const t = useTheme();
  return (
    <Pressable onPress={() => router.push(href)} style={({ pressed }) => [pressed && { opacity: 0.6 }]}>
      <Row label={label} sub={sub} right={<Text style={{ color: t.muted, fontSize: 18 }}>›</Text>} />
    </Pressable>
  );
}

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const [enabled, setEnabled] = useState(true);
  const [time, setTime] = useState('21:30');
  const [timeError, setTimeError] = useState<string | null>(null);
  const [notifOk, setNotifOk] = useState(true);
  const [exactOk, setExactOk] = useState(true);
  const [upiOk, setUpiOk] = useState(false);
  const [lock, setLock] = useState(true);
  const [goal, setGoal] = useState('');
  const [goalMsg, setGoalMsg] = useState<string | null>(null);
  const bumpData = useAppStore((s) => s.bumpData);

  const loadPerms = useCallback(async () => {
    setNotifOk(await hasNotificationPermission());
    setExactOk(await hasExactAlarms());
    if (Platform.OS === 'android') {
      try { setUpiOk(isPermissionGranted()); } catch { setUpiOk(false); }
    }
  }, []);

  useEffect(() => {
    (async () => {
      setEnabled((await getSetting(db, 'reminderEnabled')) === '1');
      setTime(await getSetting(db, 'reminderTime'));
      setLock((await getSetting(db, 'appLock')) === '1');
      const g = parseGoal(await getSetting(db, 'weeklyGoal'));
      setGoal(g ? String(g / 100) : '');
      await loadPerms();
    })();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && loadPerms());
    return () => sub.remove();
  }, [db, loadPerms]);

  const toggleReminder = async (v: boolean) => {
    setEnabled(v);
    await setSetting(db, 'reminderEnabled', v ? '1' : '0');
    if (v && !notifOk) setNotifOk(await askNotificationPermission());
    await rescheduleCheckins(db);
  };

  const saveTime = async () => {
    const p = parseTime(time);
    if (!p) return setTimeError('Use 24-hour HH:MM, like 21:30');
    const v = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
    setTime(v);
    setTimeError(null);
    await setSetting(db, 'reminderTime', v);
    await rescheduleCheckins(db);
  };

  const saveGoal = async () => {
    if (!goal.trim()) {
      await setSetting(db, 'weeklyGoal', '');
      setGoalMsg('Goal removed');
    } else {
      const p = parseRupeesToPaise(goal);
      if (p == null || p <= 0) return setGoalMsg('Type an amount like 5000');
      await setSetting(db, 'weeklyGoal', String(p));
      // A new goal gets its own alert if this week is already over it.
      await setSetting(db, 'goalAlertWeek', '');
      setGoalMsg(`Saved: ${formatPaise(p, { dropZeroPaise: true })} a week`);
    }
    bumpData();
  };

  const toggleLock = async (v: boolean) => {
    setLock(v);
    await setSetting(db, 'appLock', v ? '1' : '0');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Settings" onBack={() => router.back()} />

        <SectionLabel>Weekly goal</SectionLabel>
        <Card style={{ gap: 10 }}>
          <Row
            label="Spending goal for the week"
            sub="Controllable expenses only (fixed costs like rent don't count), Monday to Sunday. Go over it and you get one alert, and Flow turns red until you're back under or the week ends. Leave blank for no goal."
          />
          <View style={styles.inline}>
            <Field value={goal} onChangeText={(v) => { setGoal(v); setGoalMsg(null); }} placeholder="₹ e.g. 5000" keyboardType="decimal-pad" style={{ flex: 1 }} maxLength={12} />
            <Button label="Save goal" small onPress={saveGoal} />
          </View>
          {goalMsg && <Text style={{ color: t.muted, fontSize: 13 }}>{goalMsg}</Text>}
        </Card>

        <SectionLabel>Daily check-in</SectionLabel>
        <Card style={{ gap: 12 }}>
          <Row
            label="Evening reminder"
            sub="With Log, Zero-spend day and Snooze buttons. Text is hidden on the lock screen."
            right={<Switch value={enabled} onValueChange={toggleReminder} />}
          />
          {enabled && (
            <View style={{ gap: 6 }}>
              <View style={styles.inline}>
                <Field value={time} onChangeText={setTime} placeholder="21:30" style={{ flex: 1 }} maxLength={5} keyboardType="numbers-and-punctuation" />
                <Button label="Save time" small onPress={saveTime} />
              </View>
              {timeError && <Text style={{ color: t.coral, fontSize: 13 }}>{timeError}</Text>}
            </View>
          )}
          {enabled && !notifOk && (
            <Row
              label="Notifications are blocked"
              sub="Allow them so the reminder can show."
              right={<Button small label="Allow" onPress={async () => setNotifOk(await askNotificationPermission())} />}
            />
          )}
          {enabled && !exactOk && (
            <Row
              label="Alarms & reminders is off"
              sub="Without it Android may deliver the reminder a few minutes late."
              right={<Button small label="Allow" onPress={async () => { try { setExactOk(await askExactAlarms()); } catch {} }} />}
            />
          )}
        </Card>

        {Platform.OS === 'android' && (
          <>
            <SectionLabel>UPI auto-drafts</SectionLabel>
            <Card style={{ gap: 12 }}>
              <Row
                label={upiOk ? 'On' : 'Off'}
                sub={upiOk ? 'Bank UPI SMS and alert emails (money out and in) and UPI app payments become drafts. The same payment from SMS and email shows once.' : 'Turn on notification access for "Flow UPI Auto-Draft".'}
                right={<Button small label={upiOk ? 'Manage' : 'Turn on'} onPress={() => { try { openNotificationSettings(); } catch {} }} />}
              />
              <LinkRow label="Review UPI drafts" href="/review-drafts" />
            </Card>
          </>
        )}

        <SectionLabel>Security</SectionLabel>
        <Card style={{ gap: 12 }}>
          <Row
            label="App lock"
            sub="Fingerprint, face or screen lock when the app opens and after 60 seconds away."
            right={<Switch value={lock} onValueChange={toggleLock} />}
          />
        </Card>

        <SectionLabel>Money</SectionLabel>
        <Card style={{ gap: 12 }}>
          <LinkRow label="Recurring bills" sub="Rent, EMIs and subscriptions posted on their due day" href="/bills" />
          <LinkRow label="Backup and restore" sub="Password-protected file you keep" href="/backup" />
        </Card>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  inline: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});
