import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { CategoryIcon } from '@/components/category-icon';
import { Category, cleanCategoryName, createCategory, getAllCategories } from '@/db/queries/logging';
import type { Bucket } from '@/lib/sheet';
import { useTheme } from '@/hooks/use-theme';

/**
 * Type to find any category, or add the typed name as a new one. For
 * expenses you choose whether the new category is fixed or controllable;
 * it is saved, so it shows up in search and (once used) in the top chips.
 */
export function CategorySearch({
  bucket,
  onPick,
  disabled,
}: {
  bucket: Bucket;
  onPick: (c: Category) => void;
  disabled?: boolean;
}) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [all, setAll] = useState<Category[]>([]);
  const [query, setQuery] = useState('');
  const [fixed, setFixed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getAllCategories(db, bucket).then((c) => alive && setAll(c));
    setQuery('');
    return () => { alive = false; };
  }, [db, bucket]);

  const name = cleanCategoryName(query);
  const matches = useMemo(() => {
    const q = name.toLowerCase();
    if (!q) return [];
    return all.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6);
  }, [all, name]);
  const exact = matches.some((c) => c.name.toLowerCase() === name.toLowerCase());

  const add = async () => {
    try {
      const c = await createCategory(db, { name, type: bucket, isFixed: fixed });
      setAll(await getAllCategories(db, bucket));
      setQuery('');
      onPick(c);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add');
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <TextInput
        value={query}
        onChangeText={(v) => { setQuery(v); setError(null); }}
        placeholder="Search or type a new category"
        placeholderTextColor={t.muted}
        maxLength={60}
        returnKeyType="done"
        onSubmitEditing={() => name && !exact && add()}
        style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.canvas }]}
      />
      {name.length > 0 && (
        <View style={styles.results}>
          {matches.map((c) => (
            <Pressable
              key={c.id}
              disabled={disabled}
              onPress={() => { setQuery(''); onPick(c); }}
              style={({ pressed }) => [styles.chip, { borderColor: t.border, backgroundColor: pressed ? t.pressed : t.surface }]}
            >
              <CategoryIcon name={c.icon} color={t.muted} size={14} />
              <Text style={{ color: t.text, fontSize: 13 }} numberOfLines={1}>{c.name}</Text>
            </Pressable>
          ))}
          {!exact && (
            <View style={[styles.addRow, { borderColor: t.border }]}>
              <Text style={{ color: t.text, fontSize: 13, flex: 1 }} numberOfLines={1}>New: “{name}”</Text>
              {bucket === 'expense' && (
                <View style={[styles.seg, { borderColor: t.border }]}>
                  {[false, true].map((f) => (
                    <Pressable
                      key={String(f)}
                      onPress={() => setFixed(f)}
                      style={[styles.segItem, fixed === f && { backgroundColor: t.text }]}
                      accessibilityRole="radio"
                      accessibilityState={{ selected: fixed === f }}
                    >
                      <Text style={{ fontSize: 12, color: fixed === f ? t.canvas : t.muted }}>{f ? 'Fixed' : 'Controllable'}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
              <Pressable onPress={add} disabled={disabled} hitSlop={8} style={[styles.addBtn, { backgroundColor: t.text }]}>
                <Text style={{ color: t.canvas, fontSize: 12, fontWeight: '600' }}>Add</Text>
              </Pressable>
            </View>
          )}
        </View>
      )}
      {error && <Text style={{ color: t.coral, fontSize: 12 }}>{error}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 14 },
  results: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row', gap: 4, alignItems: 'center', borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 10, paddingVertical: 6, paddingHorizontal: 8, maxWidth: '48%',
  },
  addRow: {
    width: '100%', flexDirection: 'row', alignItems: 'center', gap: 8,
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 6,
  },
  seg: { flexDirection: 'row', borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, overflow: 'hidden' },
  segItem: { paddingHorizontal: 8, paddingVertical: 4 },
  addBtn: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
});
