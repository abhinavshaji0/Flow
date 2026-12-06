import { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Field } from '@/components/form';
import { PrivacyAmount } from '@/components/privacy-amount';
import { addPerson, getIouTotals, IouTotals, listPeople, PersonBalance } from '@/db/queries/ious';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';

export default function IousScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const { dataVersion, bumpData } = useAppStore();
  const [people, setPeople] = useState<PersonBalance[]>([]);
  const [totals, setTotals] = useState<IouTotals>({ receivablePaise: 0, payablePaise: 0 });
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, tt] = await Promise.all([listPeople(db), getIouTotals(db)]);
    setPeople(p);
    setTotals(tt);
  }, [db]);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  useEffect(() => { load(); }, [load, dataVersion]);

  const q = query.trim().toLowerCase();
  const shown = useMemo(() => (q ? people.filter((p) => p.name.toLowerCase().includes(q)) : people), [people, q]);
  const exact = people.some((p) => p.name.toLowerCase() === q);

  const add = async () => {
    try {
      const id = await addPerson(db, query);
      setQuery('');
      setAdding(false);
      bumpData();
      router.push({ pathname: '/person/[id]', params: { id: String(id) } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add');
    }
  };

  const header = (
    <View style={{ gap: 12, paddingTop: 12 }}>
      <Text style={[styles.title, { color: t.text }]}>IOUs</Text>
      <View style={styles.row}>
        <View style={[styles.total, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.label, { color: t.muted }]}>Owed to you</Text>
          <PrivacyAmount paise={totals.receivablePaise} style={[styles.big, { color: t.emerald }]} numberOfLines={1} adjustsFontSizeToFit />
        </View>
        <View style={[styles.total, { backgroundColor: t.surface, borderColor: t.border }]}>
          <Text style={[styles.label, { color: t.muted }]}>You owe</Text>
          <PrivacyAmount paise={totals.payablePaise} style={[styles.big, { color: t.coral }]} numberOfLines={1} adjustsFontSizeToFit />
        </View>
      </View>
      <View style={styles.row}>
        <Field
          value={query}
          onChangeText={(v) => { setQuery(v); setError(null); }}
          placeholder={adding ? 'New person’s name' : 'Search people'}
          style={{ flex: 1 }}
          autoCorrect={false}
          returnKeyType={adding ? 'done' : 'search'}
          onSubmitEditing={adding ? add : undefined}
        />
        {adding ? (
          <Button label="Add" kind="primary" onPress={add} disabled={!q || exact} />
        ) : (
          <Button label="+ Person" onPress={() => setAdding(true)} />
        )}
      </View>
      {error && <Text style={{ color: t.coral }}>{error}</Text>}
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top']}>
      <FlatList
        data={shown}
        keyExtractor={(p) => String(p.id)}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={[styles.empty, { color: t.muted }]}>
            {q ? 'No one by that name.' : 'No IOUs yet. Add a person, or use Split in the + logger.'}
          </Text>
        }
        ItemSeparatorComponent={() => <View style={[styles.sep, { backgroundColor: t.border }]} />}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: '/person/[id]', params: { id: String(item.id) } })}
            style={({ pressed }) => [styles.person, pressed && { backgroundColor: t.pressed }]}
          >
            <View style={[styles.avatar, { backgroundColor: t.surface, borderColor: t.border }]}>
              <Text style={{ color: t.text, fontWeight: '600' }}>{item.name.slice(0, 1).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.name, { color: t.text }]} numberOfLines={1}>{item.name}</Text>
              <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
                {item.net_paise > 0 ? 'Owes you' : item.net_paise < 0 ? 'You owe' : 'Settled'}
              </Text>
            </View>
            {item.net_paise !== 0 && (
              <PrivacyAmount
                paise={Math.abs(item.net_paise)}
                style={[styles.amt, { color: item.net_paise > 0 ? t.emerald : t.coral }]}
              />
            )}
          </Pressable>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 120 },
  title: { fontSize: 28, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  total: { flex: 1, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  label: { fontSize: 13, fontWeight: '500' },
  big: { fontSize: 22, fontWeight: '700', marginTop: 8 },
  empty: { textAlign: 'center', marginTop: 24, fontSize: 14, paddingHorizontal: 24 },
  sep: { height: StyleSheet.hairlineWidth, marginLeft: 52 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderRadius: 10 },
  avatar: {
    width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { fontSize: 16, fontWeight: '500' },
  amt: { fontSize: 16, fontWeight: '600' },
});
