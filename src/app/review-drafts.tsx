import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { CategoryIcon } from '@/components/category-icon';
import { CategorySearch } from '@/components/category-search';
import { PersonPicker } from '@/components/person-picker';
import { EMPTY_SPLIT, SplitEditor, SplitState } from '@/components/split-editor';
import { Button, Card, ScreenHeader } from '@/components/form';
import { PrivacyAmount } from '@/components/privacy-amount';
import { UpiAccessBanner } from '@/components/upi-access-banner';
import { Category, getTopCategories } from '@/db/queries/logging';
import { PersonBalance } from '@/db/queries/ious';
import { confirmDraft, DraftChoice, dismissAllDrafts, dismissDraft, listPendingDrafts, PendingDraft } from '@/db/queries/upi-drafts';
import { planSplit } from '@/lib/split-plan';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';

const APP_NAMES: Record<string, string> = {
  'com.google.android.apps.nbu.paisa.user': 'Google Pay',
  'com.phonepe.app': 'PhonePe',
  'net.one97.paytm': 'Paytm',
  'in.org.npci.upiapp': 'BHIM',
  'in.amazon.mShop.android.shopping': 'Amazon Pay',
  'com.google.android.apps.messaging': 'Bank SMS',
  'com.android.mms': 'Bank SMS',
  'com.android.messaging': 'Bank SMS',
  'com.samsung.android.messaging': 'Bank SMS',
  'com.oneplus.mms': 'Bank SMS',
  'com.truecaller': 'Bank SMS',
  'com.google.android.gm': 'Bank email',
  'com.microsoft.office.outlook': 'Bank email',
  'com.samsung.android.email.provider': 'Bank email',
};

function when(ms: number) {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Review UPI payments the app picked up. Payments: tap a category to log, or
 * Edit to pick any category, split it with people (with how much each owes)
 * and choose fixed or controllable. Money in: log as income, or as a
 * repayment from someone who owes you.
 */
export default function ReviewDrafts() {
  const db = useSQLiteContext();
  const t = useTheme();
  const { dataVersion, bumpData } = useAppStore();
  const [drafts, setDrafts] = useState<PendingDraft[]>([]);
  const [expenseCats, setExpenseCats] = useState<Category[]>([]);
  const [incomeCats, setIncomeCats] = useState<Category[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const [d, e, i] = await Promise.all([
      listPendingDrafts(db), getTopCategories(db, 'expense'), getTopCategories(db, 'income'),
    ]);
    setDrafts(d);
    setExpenseCats(e);
    setIncomeCats(i);
  }, [db]);
  useEffect(() => { load(); }, [load, dataVersion]);

  /** Runs one action; returns an error message or null. */
  const act = async (fn: () => Promise<unknown>): Promise<string | null> => {
    if (busy) return null;
    setBusy(true);
    try {
      await fn();
      Haptics.selectionAsync();
      bumpData();
      return null;
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return e instanceof Error ? e.message : 'Could not save';
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top']}>
      <FlatList
        data={drafts}
        keyExtractor={(d) => String(d.id)}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={{ gap: 12, marginBottom: 8 }}>
            <ScreenHeader
              title="UPI payments to review"
              onBack={() => router.back()}
              right={
                drafts.length > 1 ? (
                  <Pressable
                    hitSlop={12}
                    onPress={() =>
                      Alert.alert('Dismiss all?', `${drafts.length} payments will not be logged.`, [
                        { text: 'Cancel', style: 'cancel' },
                        { text: 'Dismiss all', style: 'destructive', onPress: () => act(() => dismissAllDrafts(db)) },
                      ])
                    }
                  >
                    <Text style={{ color: t.muted }}>Clear</Text>
                  </Pressable>
                ) : undefined
              }
            />
            {Platform.OS === 'android' && <UpiAccessBanner alwaysWhenOff />}
          </View>
        }
        ListEmptyComponent={
          <Text style={{ color: t.muted, textAlign: 'center', marginTop: 24 }}>
            Nothing to review. UPI payments and bank SMS show up here.
          </Text>
        }
        ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
        renderItem={({ item }) => (
          <DraftCard
            draft={item}
            cats={item.direction === 'credit' ? incomeCats : expenseCats}
            busy={busy}
            confirm={(choice) => act(() => confirmDraft(db, item.id, choice))}
            dismiss={() => act(() => dismissDraft(db, item.id))}
          />
        )}
      />
    </SafeAreaView>
  );
}

function DraftCard({
  draft,
  cats,
  busy,
  confirm,
  dismiss,
}: {
  draft: PendingDraft;
  cats: Category[];
  busy: boolean;
  confirm: (c: DraftChoice) => Promise<string | null>;
  dismiss: () => Promise<string | null>;
}) {
  const t = useTheme();
  const credit = draft.direction === 'credit';
  const [editing, setEditing] = useState(false);
  const [category, setCategory] = useState<Category | null>(null);
  const [fixed, setFixed] = useState<boolean | null>(null);
  const [splitOn, setSplitOn] = useState(false);
  const [split, setSplit] = useState<SplitState>(EMPTY_SPLIT);
  const [payer, setPayer] = useState<PersonBalance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const plan = planSplit({ totalPaise: draft.amount_paise, ...split });

  const run = async (p: Promise<string | null>) => setError(await p);

  const saveEdited = () => {
    if (splitOn && plan.error) return setError(plan.error);
    run(confirm({
      kind: 'expense',
      categoryId: category?.id ?? null,
      isFixed: fixed ?? (category?.is_fixed_default === 1),
      shares: splitOn ? plan.shares : undefined,
    }));
  };

  const chips = (onPress: (c: Category) => void, selectedId?: number) => (
    <View style={styles.chips}>
      {cats.map((c) => (
        <Pressable
          key={c.id}
          disabled={busy}
          onPress={() => onPress(c)}
          style={({ pressed }) => [
            styles.chip,
            { borderColor: selectedId === c.id ? t.text : t.border, backgroundColor: pressed ? t.pressed : t.surface },
          ]}
        >
          <CategoryIcon name={c.icon} color={t.muted} size={14} />
          <Text style={{ color: t.text, fontSize: 12 }} numberOfLines={1}>{c.name}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <Card style={{ gap: 10 }}>
      <View style={styles.top}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }} numberOfLines={1}>
            {credit ? 'From ' : ''}{draft.merchant || (credit ? 'UPI credit' : 'UPI payment')}
          </Text>
          <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
            {credit ? 'Money in · ' : ''}{(draft.source_app && APP_NAMES[draft.source_app]) || 'UPI'} · {when(draft.detected_at)}
          </Text>
        </View>
        <PrivacyAmount
          paise={draft.amount_paise}
          format={{ showPlus: credit }}
          style={{ color: credit ? t.emerald : t.coral, fontSize: 18, fontWeight: '700' }}
        />
      </View>

      {credit ? (
        <>
          <Text style={{ color: t.muted, fontSize: 12 }}>Log as income:</Text>
          {chips((c) => run(confirm({ kind: 'income', categoryId: c.id })))}
          <Text style={{ color: t.muted, fontSize: 12 }}>Or a repayment from someone who owes you:</Text>
          <PersonPicker direction="receivable" selected={payer?.id ?? null} onSelect={setPayer} />
          {payer && (
            <Button
              small
              kind="good"
              label={`${payer.name} paid me back`}
              disabled={busy}
              onPress={() => run(confirm({ kind: 'repayment', personId: payer.id }))}
            />
          )}
          <View style={styles.row}>
            <Button small label="Income, no category" onPress={() => run(confirm({ kind: 'income', categoryId: null }))} style={{ flex: 1 }} disabled={busy} />
            <Button small label="Not income" onPress={() => run(dismiss())} style={{ flex: 1 }} disabled={busy} />
          </View>
        </>
      ) : !editing ? (
        <>
          {chips((c) => run(confirm({ kind: 'expense', categoryId: c.id, isFixed: c.is_fixed_default === 1 })))}
          <View style={styles.row}>
            <Button small label="Edit / split" onPress={() => setEditing(true)} style={{ flex: 1 }} disabled={busy} />
            <Button small label="No category" onPress={() => run(confirm({ kind: 'expense', categoryId: null, isFixed: false }))} style={{ flex: 1 }} disabled={busy} />
            <Button small label="Not an expense" onPress={() => run(dismiss())} style={{ flex: 1 }} disabled={busy} />
          </View>
        </>
      ) : (
        <>
          <Text style={{ color: t.muted, fontSize: 12 }}>
            Category: <Text style={{ color: t.text, fontWeight: '600' }}>{category?.name ?? 'none'}</Text>
          </Text>
          {chips((c) => setCategory((x) => (x?.id === c.id ? null : c)), category?.id)}
          <CategorySearch bucket="expense" onPick={setCategory} disabled={busy} />
          <Pressable onPress={() => setFixed((v) => !(v ?? (category?.is_fixed_default === 1)))} accessibilityRole="switch">
            <Text style={{ color: t.muted, fontSize: 13 }}>
              {(fixed ?? (category?.is_fixed_default === 1)) ? '● Fixed · tap for controllable' : '○ Controllable · tap for fixed'}
            </Text>
          </Pressable>
          <Pressable onPress={() => setSplitOn((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: splitOn }}>
            <Text style={{ color: splitOn ? t.text : t.muted, fontSize: 13, fontWeight: splitOn ? '600' : '400' }}>
              {splitOn ? '● Split with people: on' : '○ Split with people (they owe you)'}
            </Text>
          </Pressable>
          {splitOn && <SplitEditor totalPaise={draft.amount_paise} value={split} onChange={setSplit} />}
          <View style={styles.row}>
            <Button small label="Cancel" onPress={() => { setEditing(false); setError(null); }} style={{ flex: 1 }} disabled={busy} />
            <Button
              small
              kind="primary"
              label={splitOn ? 'Split & log' : 'Log'}
              onPress={saveEdited}
              style={{ flex: 2 }}
              disabled={busy || (splitOn && !!plan.error)}
            />
          </View>
        </>
      )}
      {error && <Text style={{ color: t.coral, fontSize: 13 }}>{error}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    width: '32%', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 6,
  },
  row: { flexDirection: 'row', gap: 8 },
});
