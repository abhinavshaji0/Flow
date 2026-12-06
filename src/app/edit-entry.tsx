import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { CategoryIcon } from '@/components/category-icon';
import { CategorySearch } from '@/components/category-search';
import { DateField } from '@/components/date-field';
import { Button, Card, Field, ScreenHeader, SectionLabel } from '@/components/form';
import { TimeField } from '@/components/time-field';
import { deleteTransaction } from '@/db/queries/balance-sheet';
import {
  Category, EditableTransaction, getTopCategories, getTransaction, MAX_NOTE, updateTransaction,
} from '@/db/queries/logging';
import type { TimeChoice } from '@/lib/log-date';
import { parseRupeesToPaise } from '@/lib/money';
import { BUCKET_LABEL } from '@/lib/sheet';
import { useAppStore } from '@/store/use-app-store';
import { bucketColor, useTheme } from '@/hooks/use-theme';

const rupees = (p: number) => (p % 100 === 0 ? String(p / 100) : (p / 100).toFixed(2));

/** Opened by holding an entry on the Sheet: change amount, category, fixed/controllable, date, time and note, or delete it. */
export default function EditEntry() {
  const db = useSQLiteContext();
  const t = useTheme();
  const bumpData = useAppStore((s) => s.bumpData);
  const { id } = useLocalSearchParams<{ id: string }>();
  const txId = Number(id);

  const [tx, setTx] = useState<EditableTransaction | null | undefined>(undefined);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState<{ id: number; name: string; icon: string | null } | null>(null);
  const [isFixed, setIsFixed] = useState(false);
  const [day, setDay] = useState('');
  const [time, setTime] = useState<TimeChoice>('none');
  const [note, setNote] = useState('');
  const [chips, setChips] = useState<Category[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const row = await getTransaction(db, txId);
      setTx(row);
      if (!row) return;
      setAmount(rupees(row.amount_paise));
      setCategory(row.category_id != null ? { id: row.category_id, name: row.category_name ?? '', icon: row.category_icon } : null);
      setIsFixed(row.is_fixed === 1);
      setDay(row.created_at.slice(0, 10));
      setTime(row.time_set ? row.created_at.slice(11, 16) : 'none');
      setNote(row.note ?? '');
      setChips(await getTopCategories(db, row.type, 9));
    })();
  }, [db, txId]);

  if (tx === undefined) return <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} />;
  if (tx === null) {
    return (
      <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]}>
        <View style={styles.content}>
          <ScreenHeader title="Edit entry" onBack={() => router.back()} />
          <Text style={{ color: t.muted, textAlign: 'center' }}>This entry no longer exists.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const locked = tx.linked_ious > 0;
  const accent = bucketColor(t, tx.type);

  const save = async () => {
    const paise = parseRupeesToPaise(amount);
    if (paise == null || paise <= 0) return setError('Type an amount like 250 or 99.50');
    setSaving(true);
    try {
      await updateTransaction(db, tx.id, {
        amountPaise: paise, categoryId: category?.id ?? null, isFixed, note, date: day, time,
      });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      bumpData();
      router.back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
      setSaving(false);
    }
  };

  const remove = () =>
    Alert.alert('Delete this entry?', locked ? 'It stays in the IOU history, but this expense is removed.' : undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteTransaction(db, tx.id);
          bumpData();
          router.back();
        },
      },
    ]);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title={`Edit ${BUCKET_LABEL[tx.type].toLowerCase()}`} onBack={() => router.back()} />

        <SectionLabel>Amount (₹)</SectionLabel>
        <Field
          value={amount}
          onChangeText={(v) => { setAmount(v); setError(null); }}
          keyboardType="decimal-pad"
          editable={!locked}
          maxLength={12}
          style={{ fontSize: 22, fontWeight: '600', color: accent, opacity: locked ? 0.6 : 1 }}
        />
        {locked && (
          <Text style={{ color: t.muted, fontSize: 12, marginTop: 4 }}>
            Linked to an IOU (split or pay back), so the amount is fixed. Everything else can change.
          </Text>
        )}

        <SectionLabel>When</SectionLabel>
        <Card style={{ gap: 8 }}>
          <View style={styles.when}>
            <DateField value={day} onChange={setDay} />
            <TimeField value={time} onChange={setTime} />
          </View>
        </Card>

        <SectionLabel>Note</SectionLabel>
        <Field
          value={note}
          onChangeText={setNote}
          placeholder="Restaurant, auto/metro, who it was for…"
          maxLength={MAX_NOTE}
          multiline
        />

        <SectionLabel>Category</SectionLabel>
        <Card style={{ gap: 10 }}>
          <Text style={{ color: t.muted, fontSize: 13 }}>
            Now: <Text style={{ color: t.text, fontWeight: '600' }}>{category?.name || 'none'}</Text>
            {category && (
              <Text onPress={() => setCategory(null)} style={{ color: t.coral }}>   Remove</Text>
            )}
          </Text>
          <View style={styles.chips}>
            {chips.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => { setCategory(c); if (tx.type === 'expense') setIsFixed(c.is_fixed_default === 1); }}
                style={[styles.chip, { borderColor: category?.id === c.id ? t.text : t.border, backgroundColor: t.surface }]}
              >
                <CategoryIcon name={c.icon} color={t.muted} size={14} />
                <Text style={{ color: t.text, fontSize: 12 }} numberOfLines={1}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
          <CategorySearch
            bucket={tx.type}
            onPick={(c) => { setCategory(c); if (tx.type === 'expense') setIsFixed(c.is_fixed_default === 1); }}
          />
          {tx.type === 'expense' && (
            <Pressable onPress={() => setIsFixed((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: isFixed }}>
              <Text style={{ color: t.muted, fontSize: 13 }}>
                {isFixed ? '● Fixed (rent, EMI, bills) · tap for controllable' : '○ Controllable · tap for fixed'}
              </Text>
            </Pressable>
          )}
        </Card>

        {error && <Text style={{ color: t.coral, marginTop: 12 }}>{error}</Text>}
        <View style={styles.actions}>
          <Button label="Delete" kind="bad" onPress={remove} disabled={saving} style={{ flex: 1 }} />
          <Button label="Save" kind="primary" onPress={save} disabled={saving} style={{ flex: 2 }} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  when: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 8, flexWrap: 'wrap' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    width: '32%', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 6,
  },
  actions: { flexDirection: 'row', gap: 8, marginTop: 20 },
});
