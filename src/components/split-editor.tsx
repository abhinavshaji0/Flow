import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { addPerson, listPeopleForSplit, Person } from '@/db/queries/ious';
import { formatPaise } from '@/lib/money';
import { planSplit } from '@/lib/split-plan';
import { useTheme } from '@/hooks/use-theme';

const fmt = (p: number) => formatPaise(p, { dropZeroPaise: true });

/** What the split editor holds; the parent keeps it and runs planSplit on it. */
export type SplitState = { people: number[]; typed: Record<number, string>; includeMe: boolean };
export const EMPTY_SPLIT: SplitState = { people: [], typed: {}, includeMe: true };

/**
 * Pick who shares a bill and, if you like, type how much each person owes.
 * Blank amounts share the rest evenly (with you, when Me is on).
 */
export function SplitEditor({
  totalPaise,
  value,
  onChange,
}: {
  totalPaise: number;
  value: SplitState;
  onChange: (s: SplitState) => void;
}) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [people, setPeople] = useState<Person[]>([]);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const { people: picked, typed, includeMe } = value;

  useEffect(() => { listPeopleForSplit(db).then(setPeople); }, [db]);

  const plan = planSplit({ totalPaise, ...value });
  const set = (patch: Partial<SplitState>) => onChange({ ...value, ...patch });
  const toggle = (id: number) => set({ people: picked.includes(id) ? picked.filter((x) => x !== id) : [...picked, id] });

  const addNew = async () => {
    if (!newName.trim()) return;
    try {
      const id = await addPerson(db, newName);
      setNewName('');
      setPeople(await listPeopleForSplit(db));
      if (!picked.includes(id)) set({ people: [...picked, id] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add');
    }
  };

  const nameOf = (id: number) => people.find((p) => p.id === id)?.name ?? '';
  const accent = t.coral;

  return (
    <View style={[styles.panel, { borderColor: t.border, backgroundColor: t.canvas }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.row}>
        <Pressable
          onPress={() => set({ includeMe: !includeMe })}
          style={[styles.chip, { borderColor: includeMe ? accent : t.border, backgroundColor: t.surface }]}
        >
          <Text style={{ color: t.text, fontSize: 13 }}>{includeMe ? '✓ ' : ''}Me</Text>
        </Pressable>
        {people.map((p) => {
          const on = picked.includes(p.id);
          return (
            <Pressable key={p.id} onPress={() => toggle(p.id)} style={[styles.chip, { borderColor: on ? accent : t.border, backgroundColor: t.surface }]}>
              <Text style={{ color: t.text, fontSize: 13 }} numberOfLines={1}>{on ? '✓ ' : ''}{p.name}</Text>
            </Pressable>
          );
        })}
        <TextInput
          value={newName}
          onChangeText={setNewName}
          onSubmitEditing={addNew}
          placeholder="+ New name"
          placeholderTextColor={t.muted}
          returnKeyType="done"
          style={[styles.chip, styles.newPerson, { borderColor: t.border, color: t.text }]}
        />
      </ScrollView>

      {picked.map((id) => {
        const share = plan.shares.find((s) => s.personId === id)?.paise ?? 0;
        return (
          <View key={id} style={styles.owesRow}>
            <Text style={{ color: t.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{nameOf(id)} owes you</Text>
            <Text style={{ color: t.muted, fontSize: 13 }}>₹</Text>
            <TextInput
              value={typed[id] ?? ''}
              onChangeText={(v) => set({ typed: { ...typed, [id]: v } })}
              placeholder={(share / 100).toFixed(2).replace(/\.00$/, '')}
              placeholderTextColor={t.muted}
              keyboardType="decimal-pad"
              maxLength={10}
              style={[styles.amount, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            />
          </View>
        );
      })}

      <Text style={{ color: plan.error && picked.length ? t.coral : t.muted, fontSize: 12, marginTop: 6 }} numberOfLines={2}>
        {error
          ?? (totalPaise <= 0
            ? 'Type the bill amount first.'
            : picked.length === 0
              ? 'Pick who shares this. Leave amounts blank to split evenly.'
              : plan.error ?? `Your expense ${fmt(plan.myPaise)} · they owe ${fmt(totalPaise - plan.myPaise)} in total`)}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 8, gap: 4 },
  row: { gap: 6, alignItems: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, maxWidth: 140 },
  newPerson: { minWidth: 110, fontSize: 13, paddingVertical: 4 },
  owesRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  amount: { width: 96, borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4, fontSize: 14, textAlign: 'right' },
});
