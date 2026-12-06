import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { listOpenBalances, PersonBalance } from '@/db/queries/ious';
import { formatPaise } from '@/lib/money';
import { useTheme } from '@/hooks/use-theme';

/**
 * One person with an open balance: people you owe ('payable') or people who
 * owe you ('receivable'), with the amount open.
 */
export function PersonPicker({
  direction,
  selected,
  onSelect,
}: {
  direction: 'payable' | 'receivable';
  selected: number | null;
  onSelect: (p: PersonBalance | null) => void;
}) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [people, setPeople] = useState<PersonBalance[] | null>(null);

  useEffect(() => { listOpenBalances(db, direction).then(setPeople); }, [db, direction]);

  if (people && people.length === 0) {
    return (
      <Text style={{ color: t.muted, fontSize: 13, textAlign: 'center', paddingVertical: 6 }}>
        {direction === 'payable' ? 'You don’t owe anyone right now.' : 'Nobody owes you right now.'}
      </Text>
    );
  }
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {(people ?? []).map((p) => {
        const on = p.id === selected;
        return (
          <Pressable
            key={p.id}
            onPress={() => onSelect(on ? null : p)}
            style={[styles.chip, { borderColor: on ? t.text : t.border, backgroundColor: on ? t.pressed : t.surface }]}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Text style={{ color: t.text, fontSize: 13, fontWeight: '600' }} numberOfLines={1}>{p.name}</Text>
            <Text style={{ color: direction === 'payable' ? t.coral : t.emerald, fontSize: 12 }}>
              {formatPaise(Math.abs(p.net_paise), { dropZeroPaise: true })}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: 6, alignItems: 'center', paddingVertical: 2 },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, alignItems: 'center', maxWidth: 160 },
});
