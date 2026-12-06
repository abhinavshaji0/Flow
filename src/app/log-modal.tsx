import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { CategoryIcon } from '@/components/category-icon';
import { CategorySearch } from '@/components/category-search';
import { DateField } from '@/components/date-field';
import { TimeField } from '@/components/time-field';
import { NumericKeypad } from '@/components/numeric-keypad';
import { PersonPicker } from '@/components/person-picker';
import { EMPTY_SPLIT, SplitEditor, SplitState } from '@/components/split-editor';
import { Category, getTopCategories, logTransaction, MAX_NOTE } from '@/db/queries/logging';
import { payBack, PersonBalance, receiveRepayment, splitAndLog } from '@/db/queries/ious';
import { dayKey } from '@/lib/compete';
import type { TimeChoice } from '@/lib/log-date';
import { formatPaise } from '@/lib/money';
import { entryDisplay, entryToPaise, KeypadKey, pressKey } from '@/lib/keypad';
import { Bucket } from '@/lib/sheet';
import { planSplit } from '@/lib/split-plan';
import { useAppStore } from '@/store/use-app-store';
import { bucketColor, tabular, useTheme } from '@/hooks/use-theme';

const PILLS: { bucket: Bucket; label: string }[] = [
  { bucket: 'expense', label: 'Expense' },
  { bucket: 'income', label: 'Income' },
  { bucket: 'asset', label: 'Asset' },
  { bucket: 'liability', label: 'Liability' },
];

/** normal = log with a category; split = Split & Log IOU; payback = repay someone you owe; repaid = someone repaid you. */
type Mode = 'normal' | 'split' | 'payback' | 'repaid';
const MODES: Partial<Record<Bucket, { mode: Mode; label: string }[]>> = {
  expense: [
    { mode: 'normal', label: 'Expense' },
    { mode: 'split', label: 'Split bill' },
    { mode: 'payback', label: 'Pay back' },
  ],
  income: [
    { mode: 'normal', label: 'Income' },
    { mode: 'repaid', label: 'Got paid back' },
  ],
};

const fmt = (p: number) => formatPaise(p, { dropZeroPaise: true });
/** Paise as the keypad's entry string, e.g. 25050 -> "250.5". */
const toEntry = (p: number) => (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2).replace(/0$/, ''));

/**
 * Five-second logger: type the amount, tap a category chip, done.
 * Tapping a chip saves at once. You can also back-date the entry, search or
 * type a new category, split the bill, pay back someone you owe, or log money
 * someone paid back to you.
 */
export default function LogModal() {
  const db = useSQLiteContext();
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const bumpData = useAppStore((s) => s.bumpData);

  const [entry, setEntry] = useState('');
  const [bucket, setBucket] = useState<Bucket>('expense');
  const [mode, setMode] = useState<Mode>('normal');
  const [day, setDay] = useState(() => dayKey(new Date()));
  const [time, setTime] = useState<TimeChoice>('now');
  const [note, setNote] = useState('');
  const [categories, setCategories] = useState<Category[]>([]);
  // null = follow the category's default (Rent is fixed, Coffee is not).
  const [fixedOverride, setFixedOverride] = useState<boolean | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [split, setSplit] = useState<SplitState>(EMPTY_SPLIT);
  const [chosenCategory, setChosenCategory] = useState<Category | null>(null);
  const [person, setPerson] = useState<PersonBalance | null>(null);

  const amountPaise = entryToPaise(entry);
  const accent = bucketColor(t, bucket);
  const plan = planSplit({ totalPaise: amountPaise, ...split });

  useEffect(() => {
    let alive = true;
    getTopCategories(db, bucket).then((c) => alive && setCategories(c));
    setFixedOverride(null);
    setMode('normal');
    setChosenCategory(null);
    setPerson(null);
    return () => {
      alive = false;
    };
  }, [db, bucket]);

  const finish = () => {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    bumpData();
    router.back();
  };
  const fail = (e: unknown) => {
    setError(e instanceof Error ? e.message : 'Could not save');
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    setSaving(false);
  };

  const run = async (fn: () => Promise<unknown>) => {
    if (saving) return;
    if (amountPaise <= 0) {
      setError('Type an amount first');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    setSaving(true);
    try {
      await fn();
      finish();
    } catch (e) {
      fail(e);
    }
  };

  const save = (category: Category | null) =>
    run(() =>
      logTransaction(db, {
        amountPaise,
        type: bucket,
        categoryId: category?.id ?? null,
        isFixed: bucket === 'expense' && (fixedOverride ?? (category?.is_fixed_default === 1)),
        date: day,
        time,
        note,
      }),
    );

  const saveSplit = () =>
    run(async () => {
      if (plan.error) throw new Error(plan.error);
      await splitAndLog(db, {
        totalPaise: amountPaise,
        myPaise: plan.myPaise,
        shares: plan.shares,
        categoryId: chosenCategory?.id ?? null,
        isFixed: fixedOverride ?? (chosenCategory?.is_fixed_default === 1),
        date: day,
        time,
        note,
      });
    });

  const savePayback = () =>
    run(async () => {
      if (!person) throw new Error('Pick who you are paying back');
      await payBack(db, {
        personId: person.id,
        amountPaise,
        categoryId: chosenCategory?.id ?? null,
        date: day,
        time,
        note,
      });
    });

  const saveRepaid = () =>
    run(async () => {
      if (!person) throw new Error('Pick who paid you back');
      await receiveRepayment(db, { personId: person.id, amountPaise, date: day, time, note });
    });

  const pickPerson = (p: PersonBalance | null) => {
    setPerson(p);
    setError(null);
    // Empty amount: fill in the whole open balance.
    if (p && amountPaise <= 0) setEntry(toEntry(Math.abs(p.net_paise)));
  };

  // A chip either saves straight away (normal) or picks the category for the other modes.
  const onChip = (c: Category) => {
    if (mode === 'normal') save(c);
    else setChosenCategory((x) => (x?.id === c.id ? null : c));
  };

  const onKey = (k: KeypadKey) => {
    setError(null);
    setEntry((e) => pressKey(e, k));
  };

  const mainAction = {
    normal: { label: 'Log without category', onPress: () => save(null), ready: amountPaise > 0 },
    split: {
      label: `Split with ${split.people.length} ${split.people.length === 1 ? 'person' : 'people'} & log`,
      onPress: saveSplit,
      ready: amountPaise > 0 && !plan.error,
    },
    payback: { label: person ? `Pay back ${person.name}` : 'Pick who you’re paying back', onPress: savePayback, ready: amountPaise > 0 && !!person },
    repaid: { label: person ? `${person.name} paid me back` : 'Pick who paid you back', onPress: saveRepaid, ready: amountPaise > 0 && !!person },
  }[mode];

  const showChips = mode !== 'repaid';

  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} onPress={() => router.back()} accessibilityLabel="Close" />
      <View
        style={[
          styles.sheet,
          { backgroundColor: t.surface, borderColor: t.border, paddingBottom: insets.bottom + 12 },
        ]}
      >
        <View style={[styles.grabber, { backgroundColor: t.border }]} />

        {/* Rich Dad bucket selector */}
        <View style={[styles.segment, { backgroundColor: t.canvas, borderColor: t.border }]}>
          {PILLS.map((p) => {
            const active = p.bucket === bucket;
            return (
              <Pressable
                key={p.bucket}
                onPress={() => setBucket(p.bucket)}
                style={[styles.segmentItem, active && { backgroundColor: t.surface, borderColor: t.border }]}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.segmentText, { color: active ? bucketColor(t, p.bucket) : t.muted }]}>
                  {p.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Amount and date */}
        <View style={styles.amountRow}>
          <Text style={[styles.currency, { color: t.muted }]}>₹</Text>
          <Text
            style={[styles.amount, tabular, { color: entry ? accent : t.muted }]}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {entryDisplay(entry)}
          </Text>
        </View>
        <View style={styles.when}>
          <DateField value={day} onChange={(d) => { setDay(d); if (d !== dayKey(new Date()) && time === 'now') setTime('none'); }} />
          <TimeField value={time} onChange={setTime} />
        </View>
        <Text style={[styles.error, { color: t.coral }]}>{error ?? ' '}</Text>

        {/* Expense / Split / Pay back, or Income / Got paid back */}
        {MODES[bucket] && (
          <View style={styles.modes}>
            {MODES[bucket]!.map((m) => {
              const on = m.mode === mode;
              return (
                <Pressable
                  key={m.mode}
                  onPress={() => { setMode(m.mode); setError(null); setPerson(null); setChosenCategory(null); }}
                  style={[styles.modeChip, { borderColor: on ? accent : t.border, backgroundColor: on ? t.pressed : 'transparent' }]}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: on }}
                >
                  <Text style={{ color: on ? t.text : t.muted, fontSize: 13, fontWeight: on ? '600' : '400' }}>{m.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}

        <ScrollView style={styles.middle} contentContainerStyle={{ gap: 8 }} keyboardShouldPersistTaps="handled">
          <TextInput
            value={note}
            onChangeText={setNote}
            placeholder="Note (optional): restaurant, auto/metro, who it was for…"
            placeholderTextColor={t.muted}
            maxLength={MAX_NOTE}
            returnKeyType="done"
            style={[styles.note, { color: t.text, borderColor: t.border, backgroundColor: t.canvas }]}
          />
          {mode === 'split' && <SplitEditor totalPaise={amountPaise} value={split} onChange={setSplit} />}
          {(mode === 'payback' || mode === 'repaid') && (
            <PersonPicker direction={mode === 'payback' ? 'payable' : 'receivable'} selected={person?.id ?? null} onSelect={pickPerson} />
          )}
          {mode === 'repaid' && (
            <Text style={{ color: t.muted, fontSize: 12, textAlign: 'center' }}>
              Lowers what they owe you. Not counted as income, since lending it wasn’t an expense.
            </Text>
          )}
          {mode === 'payback' && (
            <Text style={{ color: t.muted, fontSize: 12, textAlign: 'center' }}>
              Logged as a fixed expense (not controllable, so it doesn't count toward your weekly goal) and taken off what you owe them. Category is optional.
            </Text>
          )}

          {showChips && (
            <>
              <View style={styles.chips}>
                {categories.map((c) => (
                  <Pressable
                    key={c.id}
                    onPress={() => onChip(c)}
                    disabled={saving}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        borderColor: mode !== 'normal' && chosenCategory?.id === c.id ? accent : t.border,
                        backgroundColor: pressed ? t.pressed : t.surface,
                      },
                    ]}
                  >
                    <CategoryIcon name={c.icon} color={t.muted} size={16} />
                    <Text style={[styles.chipText, { color: t.text }]} numberOfLines={1}>
                      {c.name}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {mode !== 'normal' && chosenCategory && !categories.some((c) => c.id === chosenCategory.id) && (
                <Text style={{ color: t.text, fontSize: 13, textAlign: 'center' }}>Category: {chosenCategory.name}</Text>
              )}
              <CategorySearch bucket={bucket} onPick={onChip} disabled={saving} />
            </>
          )}

          {bucket === 'expense' && (mode === 'normal' || mode === 'split') && (
            <Pressable
              onPress={() => setFixedOverride((v) => !(v ?? false))}
              style={styles.fixedToggle}
              accessibilityRole="switch"
              accessibilityState={{ checked: fixedOverride === true }}
            >
              <Text style={{ color: t.muted, fontSize: 13 }}>
                {fixedOverride === null
                  ? 'Fixed or controllable: from category · tap to force fixed'
                  : fixedOverride
                    ? '● Fixed (rent, EMI, bills) · tap to switch'
                    : '○ Controllable · tap to switch'}
              </Text>
            </Pressable>
          )}
        </ScrollView>

        <NumericKeypad onKey={onKey} onClear={() => setEntry('')} />

        <Pressable
          onPress={mainAction.onPress}
          disabled={saving}
          style={({ pressed }) => [
            styles.logButton,
            { backgroundColor: accent, opacity: pressed || saving || !mainAction.ready ? 0.6 : 1 },
          ]}
        >
          <Text style={styles.logButtonText} numberOfLines={1}>
            {mode === 'payback' && person && amountPaise > 0 ? `Pay back ${person.name} ${fmt(amountPaise)}` : mainAction.label}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingTop: 8,
    maxHeight: '96%',
  },
  grabber: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, marginBottom: 12 },
  segment: { flexDirection: 'row', borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, padding: 3 },
  segmentItem: {
    flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent',
  },
  segmentText: { fontSize: 14, fontWeight: '600' },
  amountRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', marginTop: 14 },
  currency: { fontSize: 28, marginRight: 4 },
  amount: { fontSize: 48, fontWeight: '600', maxWidth: '85%' },
  error: { textAlign: 'center', fontSize: 13, marginTop: 2 },
  when: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' },
  note: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  modes: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginBottom: 6 },
  modeChip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  middle: { flexGrow: 0, maxHeight: 250, marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    width: '31.5%', paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth, alignItems: 'center',
    flexDirection: 'row', justifyContent: 'center', gap: 6,
  },
  chipText: { fontSize: 13, fontWeight: '500', flexShrink: 1 },
  fixedToggle: { alignItems: 'center', paddingVertical: 4 },
  logButton: { marginTop: 8, borderRadius: 14, paddingVertical: 14, alignItems: 'center' },
  logButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '600' },
});
