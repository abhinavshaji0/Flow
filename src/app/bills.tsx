import { useCallback, useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CategoryIcon } from '@/components/category-icon';
import { Button, Card, Field, ScreenHeader, SectionLabel } from '@/components/form';
import { PrivacyAmount } from '@/components/privacy-amount';
import { addBill, Bill, deleteBill, listBills, postDueBills, setBillActive } from '@/db/queries/bills';
import { Category, getTopCategories } from '@/db/queries/logging';
import { nextDueLabel } from '@/lib/bills';
import { parseRupeesToPaise } from '@/lib/money';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';

export default function BillsScreen() {
  const db = useSQLiteContext();
  const t = useTheme();
  const { dataVersion, bumpData } = useAppStore();
  const [bills, setBills] = useState<Bill[]>([]);
  const [cats, setCats] = useState<Category[]>([]);
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState('');
  const [cat, setCat] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [b, c] = await Promise.all([listBills(db), getTopCategories(db, 'expense', 30)]);
    setBills(b);
    // Fixed-type categories first: rent, EMI, bills.
    setCats([...c].sort((a, z) => z.is_fixed_default - a.is_fixed_default).slice(0, 9));
  }, [db]);
  useEffect(() => { load(); }, [load, dataVersion]);

  const add = async () => {
    const paise = parseRupeesToPaise(amount);
    const d = Number(day);
    try {
      await addBill(db, { title, amountPaise: paise && paise > 0 ? paise : 0, categoryId: cat, dayOfMonth: Number.isInteger(d) ? d : 0 });
      await postDueBills(db);
      setTitle(''); setAmount(''); setDay(''); setCat(null); setError(null);
      bumpData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add');
    }
  };

  const now = new Date();

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: t.canvas }]} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <ScreenHeader title="Recurring bills" onBack={() => router.back()} />
        <Text style={{ color: t.muted, fontSize: 13 }}>
          Each bill is logged as a fixed expense on its due day, when you open the app on or after that day. It never counts against your ghost pace.
        </Text>

        <SectionLabel>Add a bill</SectionLabel>
        <Card style={{ gap: 10 }}>
          <Field value={title} onChangeText={setTitle} placeholder="Rent, EMI, Wi-Fi…" maxLength={60} />
          <View style={styles.row}>
            <Field value={amount} onChangeText={setAmount} placeholder="₹ amount" keyboardType="decimal-pad" style={{ flex: 1 }} />
            <Field value={day} onChangeText={(v) => setDay(v.replace(/\D/g, ''))} placeholder="Due day (1–28)" keyboardType="number-pad" style={{ flex: 1 }} maxLength={2} />
          </View>
          <View style={styles.chips}>
            {cats.map((c) => (
              <Pressable
                key={c.id}
                onPress={() => setCat((x) => (x === c.id ? null : c.id))}
                style={[styles.chip, { borderColor: cat === c.id ? t.coral : t.border, backgroundColor: t.surface }]}
              >
                <CategoryIcon name={c.icon} color={t.muted} size={14} />
                <Text style={{ color: t.text, fontSize: 12 }} numberOfLines={1}>{c.name}</Text>
              </Pressable>
            ))}
          </View>
          <Button label="Add bill" kind="primary" onPress={add} disabled={!title.trim() || !amount || !day} />
          {error && <Text style={{ color: t.coral, fontSize: 13 }}>{error}</Text>}
          <Text style={{ color: t.muted, fontSize: 12 }}>If this month’s due day has already passed, it starts next month.</Text>
        </Card>

        {bills.length > 0 && <SectionLabel>Your bills · long-press to delete</SectionLabel>}
        {bills.map((b) => (
          <Pressable
            key={b.id}
            onLongPress={() =>
              Alert.alert(`Delete ${b.title}?`, 'Expenses it already logged stay.', [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Delete', style: 'destructive', onPress: async () => { await deleteBill(db, b.id); bumpData(); } },
              ])
            }
          >
            <Card style={{ marginBottom: 8 }}>
              <View style={styles.row}>
                <CategoryIcon name={b.category_icon} color={t.coral} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: '500' }}>{b.title}</Text>
                  <Text style={{ color: t.muted, fontSize: 12, marginTop: 2 }}>
                    {b.is_active ? `Next on ${nextDueLabel(b, now)}` : 'Paused'} · day {b.day_of_month}
                  </Text>
                </View>
                <PrivacyAmount paise={b.amount_paise} style={{ color: t.text, fontWeight: '600' }} />
                <Switch value={b.is_active === 1} onValueChange={async (v) => { await setBillActive(db, b.id, v); bumpData(); }} />
              </View>
            </Card>
          </Pressable>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  content: { paddingHorizontal: 16, paddingBottom: 48 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    width: '32%', flexDirection: 'row', gap: 4, alignItems: 'center', justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 6,
  },
});
