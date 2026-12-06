import { migratedDb } from '../../testing/memory-db';
import {
  addIouEntry, addPerson, deletePerson, getIouTotals, getLedger, getPerson, IouError, listPeople, settle,
  splitAndLog, updatePerson,
} from '../ious';

const net = async (db: Awaited<ReturnType<typeof migratedDb>>['db'], id: number) => (await getPerson(db, id))!.net_paise;

describe('IOU ledger', () => {
  it('nets a balance that flips sign: +500 lent then -700 borrowed = -200 payable', async () => {
    const { db } = await migratedDb();
    const ravi = await addPerson(db, 'Ravi');
    await addIouEntry(db, ravi, 50000);
    await addIouEntry(db, ravi, -70000);
    expect(await net(db, ravi)).toBe(-20000);
    expect(await getIouTotals(db)).toEqual({ receivablePaise: 0, payablePaise: 20000 });
    expect(await getLedger(db, ravi)).toHaveLength(2);
  });

  it('sums receivables and payables across people separately', async () => {
    const { db } = await migratedDb();
    const a = await addPerson(db, 'A');
    const b = await addPerson(db, 'B');
    const c = await addPerson(db, 'C');
    await addIouEntry(db, a, 30000);
    await addIouEntry(db, b, 12000);
    await addIouEntry(db, c, -5000);
    expect(await getIouTotals(db)).toEqual({ receivablePaise: 42000, payablePaise: 5000 });
    const list = await listPeople(db);
    expect(list.map((p) => p.name)).toEqual(['A', 'B', 'C']);
  });

  it('logs partial and full settlements without going past zero', async () => {
    const { db } = await migratedDb();
    const p = await addPerson(db, 'Priya');
    await addIouEntry(db, p, 100000);
    await settle(db, p, 40000);
    expect(await net(db, p)).toBe(60000);
    await expect(settle(db, p, 60001)).rejects.toThrow(IouError);
    await settle(db, p, 60000);
    expect(await net(db, p)).toBe(0);
    await expect(settle(db, p, 1)).rejects.toThrow('Nothing to settle');
    const ledger = await getLedger(db, p);
    expect(ledger.filter((e) => e.is_settlement === 1)).toHaveLength(2);
  });

  it('settles what you owe with a positive row', async () => {
    const { db } = await migratedDb();
    const p = await addPerson(db, 'Sam');
    await addIouEntry(db, p, -25000);
    await settle(db, p, 25000);
    expect(await net(db, p)).toBe(0);
  });

  it('reuses a person by name, case-insensitively, and blocks renames onto another name', async () => {
    const { db } = await migratedDb();
    const a = await addPerson(db, ' Ravi  Kumar ');
    expect(await addPerson(db, 'ravi kumar')).toBe(a);
    const b = await addPerson(db, 'Sam', '98765 43210');
    await expect(updatePerson(db, b, 'RAVI KUMAR', null)).rejects.toThrow(/already/);
    await updatePerson(db, b, 'Samir', '9999999999');
    expect((await getPerson(db, b))!.name).toBe('Samir');
    await expect(addPerson(db, '   ')).rejects.toThrow(IouError);
  });

  it('deletes a person with their history', async () => {
    const { db, raw } = await migratedDb();
    const a = await addPerson(db, 'Gone');
    await addIouEntry(db, a, 100);
    await deletePerson(db, a);
    expect((raw.prepare('SELECT COUNT(*) AS n FROM iou_entries').get() as { n: number }).n).toBe(0);
  });
});

describe('splitAndLog', () => {
  it('logs only your share as an expense; friends owe the rest; totals match the bill', async () => {
    const { db, raw } = await migratedDb();
    const ids = [await addPerson(db, 'A'), await addPerson(db, 'B'), await addPerson(db, 'C')];
    const food = raw.prepare("SELECT id FROM categories WHERE default_type = 'expense' LIMIT 1").get() as { id: number };
    await splitAndLog(db, {
      totalPaise: 200000, myPaise: 50000, categoryId: food.id, isFixed: false,
      shares: ids.map((personId) => ({ personId, paise: 50000 })),
    });
    const tx = raw.prepare('SELECT * FROM transactions').all() as { id: number; amount_paise: number; type: string }[];
    expect(tx).toHaveLength(1);
    expect(tx[0]).toMatchObject({ amount_paise: 50000, type: 'expense' });
    const ious = raw.prepare('SELECT * FROM iou_entries').all() as { amount_signed_paise: number; linked_transaction_id: number }[];
    expect(ious).toHaveLength(3);
    expect(ious.every((i) => i.linked_transaction_id === tx[0].id)).toBe(true);
    expect(tx[0].amount_paise + ious.reduce((a, i) => a + i.amount_signed_paise, 0)).toBe(200000);
    expect(await getIouTotals(db)).toEqual({ receivablePaise: 150000, payablePaise: 0 });
    const used = raw.prepare('SELECT usage_count FROM categories WHERE id = ?').get(food.id) as { usage_count: number };
    expect(used.usage_count).toBe(1);
  });

  it('logs no expense when you paid only for others', async () => {
    const { db, raw } = await migratedDb();
    const a = await addPerson(db, 'A');
    await splitAndLog(db, { totalPaise: 1000, myPaise: 0, categoryId: null, isFixed: false, shares: [{ personId: a, paise: 1000 }] });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 });
    expect(await getIouTotals(db)).toEqual({ receivablePaise: 1000, payablePaise: 0 });
  });

  it('writes nothing when the split is invalid or a person is missing', async () => {
    const { db, raw } = await migratedDb();
    const a = await addPerson(db, 'A');
    await expect(
      splitAndLog(db, { totalPaise: 1000, myPaise: 600, categoryId: null, isFixed: false, shares: [{ personId: a, paise: 500 }] }),
    ).rejects.toThrow(/add up/);
    await expect(
      splitAndLog(db, { totalPaise: 1000, myPaise: 500, categoryId: null, isFixed: false, shares: [{ personId: 999, paise: 500 }] }),
    ).rejects.toThrow();
    expect(raw.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM iou_entries').get()).toEqual({ n: 0 });
  });
});
