import { migratedDb } from '../../testing/memory-db';
import { getRecentTransactions } from '../balance-sheet';
import { addIouEntry, addPerson, payBack, splitAndLog } from '../ious';
import { createCategory, getTransaction, logTransaction, updateTransaction } from '../logging';

const NOW = new Date(2026, 11, 6, 18, 20, 5);
type Db = Awaited<ReturnType<typeof migratedDb>>['db'];
const row = async (db: Db, id: number) => (await getTransaction(db, id))!;

describe('time of day', () => {
  it('defaults to now, can be set, or left out', async () => {
    const { db } = await migratedDb();
    const base = { amountPaise: 100, type: 'expense' as const, categoryId: null, isFixed: false };
    const a = await logTransaction(db, base, NOW);
    const b = await logTransaction(db, { ...base, date: '2026-12-04', time: '9:05' }, NOW);
    const c = await logTransaction(db, { ...base, date: '2026-12-03', time: 'none' }, NOW);
    expect(await row(db, a)).toMatchObject({ created_at: '2026-12-06 18:20:05', time_set: 1 });
    expect(await row(db, b)).toMatchObject({ created_at: '2026-12-04 09:05:00', time_set: 1 });
    expect(await row(db, c)).toMatchObject({ created_at: '2026-12-03 00:00:00', time_set: 0 });
    await expect(logTransaction(db, { ...base, time: '25:00' }, NOW)).rejects.toThrow('24-hour');
  });

  it('splits and pay backs take a time and a note too', async () => {
    const { db } = await migratedDb();
    const p = await addPerson(db, 'Asha');
    await splitAndLog(db, { totalPaise: 2000, myPaise: 1000, shares: [{ personId: p, paise: 1000 }], categoryId: null, isFixed: false, time: 'none', note: 'Dosa Plaza' }, NOW);
    await addIouEntry(db, p, -5000);
    await payBack(db, { personId: p, amountPaise: 1000, categoryId: null, time: '08:00', note: 'via GPay' }, NOW);
    const [pb, split] = await getRecentTransactions(db as never);
    expect(split).toMatchObject({ note: 'Dosa Plaza', time_set: 0 });
    expect(pb).toMatchObject({ note: 'Paid back Asha · via GPay', created_at: '2026-12-06 08:00:00' });
  });
});

describe('notes', () => {
  it('are trimmed, cleaned and blank means none', async () => {
    const { db } = await migratedDb();
    const base = { amountPaise: 100, type: 'expense' as const, categoryId: null, isFixed: false };
    const a = await logTransaction(db, { ...base, note: '  Meghana Foods\n biryani ' }, NOW);
    const b = await logTransaction(db, { ...base, note: '   ' }, NOW);
    const c = await logTransaction(db, { ...base, note: 'x'.repeat(500) }, NOW);
    expect((await row(db, a)).note).toBe('Meghana Foods biryani');
    expect((await row(db, b)).note).toBeNull();
    expect((await row(db, c)).note).toHaveLength(200);
  });
});

describe('editing an entry', () => {
  it('changes amount, category, fixed, date, time and note', async () => {
    const { db } = await migratedDb();
    const food = await createCategory(db, { name: 'Food x', type: 'expense', isFixed: false });
    const cab = await createCategory(db, { name: 'Cab x', type: 'expense', isFixed: false });
    const id = await logTransaction(db, { amountPaise: 25000, type: 'expense', categoryId: food.id, isFixed: false }, NOW);
    await updateTransaction(db, id, { amountPaise: 30050, categoryId: cab.id, isFixed: true, note: 'Uber to office', date: '2026-12-05', time: 'none' }, NOW);
    expect(await row(db, id)).toMatchObject({
      amount_paise: 30050, category_id: cab.id, is_fixed: 1, note: 'Uber to office', created_at: '2026-12-05 00:00:00', time_set: 0,
    });
    const usage = await db.getAllAsync<{ id: number; usage_count: number }>('SELECT id, usage_count FROM categories WHERE id IN (?, ?) ORDER BY id', food.id, cab.id);
    expect(usage.map((u) => u.usage_count)).toEqual([0, 1]);
  });

  it('income is never fixed', async () => {
    const { db } = await migratedDb();
    const id = await logTransaction(db, { amountPaise: 100, type: 'income', categoryId: null, isFixed: false }, NOW);
    await updateTransaction(db, id, { amountPaise: 100, categoryId: null, isFixed: true, note: null, date: '2026-12-06', time: 'now' }, NOW);
    expect((await row(db, id)).is_fixed).toBe(0);
  });

  it('locks the amount of an entry linked to an IOU, but other fields can change', async () => {
    const { db } = await migratedDb();
    const p = await addPerson(db, 'Ben');
    await splitAndLog(db, { totalPaise: 2000, myPaise: 1000, shares: [{ personId: p, paise: 1000 }], categoryId: null, isFixed: false }, NOW);
    const [{ id }] = await getRecentTransactions(db as never);
    expect((await row(db, id)).linked_ious).toBe(1);
    const edit = { amountPaise: 1500, categoryId: null, isFixed: false, note: null, date: '2026-12-06', time: 'now' };
    await expect(updateTransaction(db, id, edit, NOW)).rejects.toThrow('linked to an IOU');
    await updateTransaction(db, id, { ...edit, amountPaise: 1000, note: 'Pizza' }, NOW);
    expect((await row(db, id)).note).toBe('Pizza');
  });

  it('refuses future dates and missing entries', async () => {
    const { db } = await migratedDb();
    const id = await logTransaction(db, { amountPaise: 100, type: 'expense', categoryId: null, isFixed: false }, NOW);
    const edit = { amountPaise: 100, categoryId: null, isFixed: false, note: null, date: '2026-12-07', time: 'none' };
    await expect(updateTransaction(db, id, edit, NOW)).rejects.toThrow('future');
    await expect(updateTransaction(db, 999, { ...edit, date: '2026-12-06' }, NOW)).rejects.toThrow('deleted');
  });
});
