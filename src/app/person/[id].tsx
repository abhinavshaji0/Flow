import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, Field, ScreenHeader, SectionLabel } from '@/components/form';
import { PrivacyAmount } from '@/components/privacy-amount';
import {
  addIouEntry, deleteIouEntry, deletePerson, getLedger, getPerson, IouEntry, PersonBalance, settle, updatePerson,
} from '@/db/queries/ious';
import { nudgeMessage, whatsappUrl } from '@/lib/iou';
import { parseRupeesToPaise } from '@/lib/money';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';

type Mode = 'lent' | 'borrowed' | 'settle';

export default function PersonScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const personId = Number(id);
  const db = useSQLiteContext();
  const t = useTheme();
  const { dataVersion, bumpData } = useAppStore();
  const [person, setPerson] = useState<PersonBalance | null>(null);
  const [ledger, setLedger] = useState<IouEntry[]>([]);
  const [mode, setMode] = useState<Mode | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [p, l] = await Promise.all([getPerson(db, personId), getLedger(db, personId)]);
    setPerson(p);
    setLedger(l);
  }, [db, personId]);
  useEffect(() => { load(); }, [load, dataVersion]);

  if (!person) {
    return <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} />;
  }
  const net = person.net_paise;

  const submit = async () => {
    const paise = parseRupeesToPaise(amount);
    if (paise === null || paise <= 0) return setError('Type an amount');
    try {
      if (mode === 'settle') await settle(db, personId, paise, note);
      else await addIouEntry(db, personId, mode === 'lent' ? paise : -paise, note);
      setMode(null);
      setAmount('');
      setNote('');
      setError(null);
      bumpData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const nudge = async () => {
    const text = nudgeMessage(person.name, net, ledger);
    if (!text) return;
    const url = whatsappUrl(text, person.phone);
    try {
      await Linking.openURL(url);
    } catch {
      // WhatsApp not installed: fall back to the system share sheet (SMS, etc).
      await Share.share({ message: text });
    }
  };

  const saveEdit = async () => {
    try {
      await updatePerson(db, personId, name, phone || null);
      setEditing(false);
      setError(null);
      bumpData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save');
    }
  };

  const confirmDeletePerson = () =>
    Alert.alert(`Delete ${person.name}?`, 'Their whole IOU history is deleted too.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deletePerson(db, personId); bumpData(); router.back(); } },
    ]);

  const confirmDeleteEntry = (e: IouEntry) =>
    Alert.alert('Delete this IOU entry?', 'The balance is recalculated without it. A linked expense stays logged.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await deleteIouEntry(db, e.id); bumpData(); } },
    ]);

  const header = (
    <View style={{ gap: 12 }}>
      <ScreenHeader
        title={person.name}
        onBack={() => router.back()}
        right={
          <Pressable onPress={() => { setEditing((v) => !v); setName(person.name); setPhone(person.phone ?? ''); }} hitSlop={12}>
            <Text style={{ color: t.muted, fontSize: 15 }}>{editing ? 'Close' : 'Edit'}</Text>
          </Pressable>
        }
      />
      {editing && (
        <Card style={{ gap: 10 }}>
          <Field value={name} onChangeText={setName} placeholder="Name" />
          <Field value={phone} onChangeText={setPhone} placeholder="Phone (for WhatsApp)" keyboardType="phone-pad" />
          <View style={styles.row}>
            <Button label="Save" kind="primary" onPress={saveEdit} style={{ flex: 1 }} />
            <Button label="Delete person" kind="bad" onPress={confirmDeletePerson} style={{ flex: 1 }} />
          </View>
        </Card>
      )}
      <Card style={{ alignItems: 'center', gap: 4 }}>
        <Text style={{ color: t.muted, fontSize: 13 }}>
          {net > 0 ? `${person.name} owes you` : net < 0 ? `You owe ${person.name}` : 'All settled'}
        </Text>
        <PrivacyAmount paise={Math.abs(net)} style={[styles.net, { color: net > 0 ? t.emerald : net < 0 ? t.coral : t.text }]} />
      </Card>
      <View style={styles.row}>
        <Button label="They owe me" small onPress={() => setMode('lent')} style={{ flex: 1 }} />
        <Button label="I owe them" small onPress={() => setMode('borrowed')} style={{ flex: 1 }} />
        <Button label="Settle" small onPress={() => setMode('settle')} disabled={net === 0} style={{ flex: 1 }} />
      </View>
      {mode && (
        <Card style={{ gap: 10 }}>
          <Text style={{ color: t.text, fontWeight: '600' }}>
            {mode === 'lent' ? `${person.name} owes you…` : mode === 'borrowed' ? `You owe ${person.name}…` : net > 0 ? `${person.name} paid you back…` : `You paid ${person.name} back…`}
          </Text>
          <Field value={amount} onChangeText={(v) => { setAmount(v); setError(null); }} placeholder="₹ amount" keyboardType="decimal-pad" autoFocus />
          {mode === 'settle' && (
            <Pressable onPress={() => setAmount((Math.abs(net) / 100).toFixed(2))}>
              <Text style={{ color: t.muted, fontSize: 13 }}>Tap for the full balance</Text>
            </Pressable>
          )}
          <Field value={note} onChangeText={setNote} placeholder="Note (optional)" maxLength={80} />
          <View style={styles.row}>
            <Button label="Cancel" onPress={() => { setMode(null); setError(null); }} style={{ flex: 1 }} />
            <Button label="Save" kind="primary" onPress={submit} style={{ flex: 1 }} />
          </View>
        </Card>
      )}
      {error && <Text style={{ color: t.coral }}>{error}</Text>}
      {net > 0 && <Button label="Send a WhatsApp reminder" kind="good" onPress={nudge} />}
      <SectionLabel>History · long-press to delete</SectionLabel>
    </View>
  );

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top']}>
      <FlatList
        data={ledger}
        keyExtractor={(e) => String(e.id)}
        ListHeaderComponent={header}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={<Text style={{ color: t.muted, textAlign: 'center', marginTop: 16 }}>No entries yet.</Text>}
        ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: t.border }} />}
        renderItem={({ item }) => {
          const pos = item.amount_signed_paise > 0;
          return (
            <Pressable onLongPress={() => confirmDeleteEntry(item)} style={styles.entry}>
              <View style={{ flex: 1 }}>
                <Text style={{ color: t.text, fontSize: 15 }} numberOfLines={1}>
                  {item.note ?? (item.is_settlement ? 'Settled' : pos ? 'They owe you' : 'You owe them')}
                </Text>
                <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
                  {item.is_settlement ? 'Repayment · ' : ''}{item.created_at.slice(0, 16)}
                </Text>
              </View>
              <PrivacyAmount
                paise={item.amount_signed_paise}
                format={{ showPlus: true }}
                style={{ color: pos ? t.emerald : t.coral, fontSize: 15, fontWeight: '600' }}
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
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  row: { flexDirection: 'row', gap: 8 },
  net: { fontSize: 34, fontWeight: '700' },
  entry: { flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 12 },
});
