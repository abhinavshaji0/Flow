import { migratedDb } from '../../testing/memory-db';
import { getCheckin } from '../checkins';
import { addIouEntry, addPerson, getLedger, getPerson, IouError, listOpenBalances, payBack, receiveRepayment, splitAndLog } from '../ious';
import { checkGoal, getCategoryBreakdown, getGoalStatus, getWeekSpend } from '../insights';
import { createCategory, getAllCategories, getTopCategories, logTransaction } from '../logging';
import { setSetting } from '../settings';
import { confirmDraft, listPendingDrafts, syncUpiDrafts } from '../upi-drafts';

type Db = Awaited<ReturnType<typeof migratedDb>>['db'];
const NOW = new Date(2026, 11, 6, 12, 0, 0); // Sun 6 Dec 2026; week = Mon 30 Nov .. Sun 6 Dec
const txs = (db: Db) =>
  db.getAllAsync<{ amount_paise: number; type: string; category_id: number | null; is_fixed: number; note: string | null; created_at: string }>(
    'SELECT amount_paise, type, category_id, is_fixed, note, created_at FROM transactions ORDER BY id',
  );
const net = async (db: Db, id: number) => (await getPerson(db, id))!.net_paise;

describe('back-dated entries and typed categories', () => {
  it('logs on a chosen past day and marks that day as logged', async () => {
    const { db } = await migratedDb();
    await logTransaction(db, { amountPaise: 5000, type: 'expense', categoryId: null, isFixed: false, date: '2026-12-01' }, NOW);
    const [t] = await txs(db);
    expect(t.created_at).toBe('2026-12-01 12:00:00');
    expect(await getCheckin(db, '2026-12-01')).toBe('logged');
  });

  it('refuses future and impossible dates', async () => {
    const { db } = await migratedDb();
    const base = { amountPaise: 5000, type: 'expense' as const, categoryId: null, isFixed: false };
    await expect(logTransaction(db, { ...base, date: '2026-12-07' }, NOW)).rejects.toThrow('future');
    await expect(logTransaction(db, { ...base, date: '2026-02-30' }, NOW)).rejects.toThrow('valid date');
    expect(await txs(db)).toHaveLength(0);
  });

  it('saves a typed category as fixed or controllable and remembers it', async () => {
    const { db } = await migratedDb();
    const gym = await createCategory(db, { name: '  Gym   membership ', type: 'expense', isFixed: true });
    expect(gym).toMatchObject({ name: 'Gym membership', default_type: 'expense', is_fixed_default: 1, icon: 'tag' });
    const snacks = await createCategory(db, { name: 'Late-night snacks', type: 'expense', isFixed: false });
    expect(snacks.is_fixed_default).toBe(0);
    // Same name in another case is the same category, not a duplicate.
    expect((await createCategory(db, { name: 'GYM MEMBERSHIP', type: 'expense', isFixed: false })).id).toBe(gym.id);
    expect((await getAllCategories(db, 'expense')).map((c) => c.name)).toEqual(expect.arrayContaining(['Gym membership', 'Late-night snacks']));
    // Used a few times, it climbs into the top chips.
    for (let i = 0; i < 50; i++) await logTransaction(db, { amountPaise: 100, type: 'expense', categoryId: gym.id, isFixed: true }, NOW);
    expect((await getTopCategories(db, 'expense'))[0].name).toBe('Gym membership');
    await expect(createCategory(db, { name: '   ', type: 'expense', isFixed: false })).rejects.toThrow();
  });

  it('a typed income category is never fixed', async () => {
    const { db } = await migratedDb();
    expect((await createCategory(db, { name: 'Tutoring', type: 'income', isFixed: true })).is_fixed_default).toBe(0);
  });
});

describe('paying back and getting paid back', () => {
  it('pay back logs an expense and lowers what you owe', async () => {
    const { db } = await migratedDb();
    const asha = await addPerson(db, 'Asha');
    await addIouEntry(db, asha, -80000); // you owe Asha ₹800
    expect((await listOpenBalances(db, 'payable')).map((p) => p.id)).toEqual([asha]);
    await payBack(db, { personId: asha, amountPaise: 30000, categoryId: null, date: '2026-12-05' }, NOW);
    expect(await net(db, asha)).toBe(-50000);
    const [t] = await txs(db);
    expect(t).toMatchObject({ amount_paise: 30000, type: 'expense', is_fixed: 1, note: 'Paid back Asha', created_at: '2026-12-05 12:00:00' });
    // Fixed, so it never counts toward the weekly goal.
    expect(await getWeekSpend(db, NOW)).toBe(0);
    const entry = (await getLedger(db, asha)).find((e) => e.is_settlement === 1)!;
    expect(entry).toMatchObject({ is_settlement: 1, amount_signed_paise: 30000 });
    expect(entry.linked_transaction_id).not.toBeNull();
  });

  it('pay back refuses more than you owe, and people who owe you', async () => {
    const { db } = await migratedDb();
    const a = await addPerson(db, 'A');
    const b = await addPerson(db, 'B');
    await addIouEntry(db, a, -10000);
    await addIouEntry(db, b, 10000);
    await expect(payBack(db, { personId: a, amountPaise: 10001, categoryId: null }, NOW)).rejects.toThrow(IouError);
    await expect(payBack(db, { personId: b, amountPaise: 100, categoryId: null }, NOW)).rejects.toThrow(IouError);
    expect(await txs(db)).toHaveLength(0);
  });

  it('a repayment received lowers their balance and is not income', async () => {
    const { db } = await migratedDb();
    const ravi = await addPerson(db, 'Ravi');
    await splitAndLog(db, { totalPaise: 60000, myPaise: 30000, shares: [{ personId: ravi, paise: 30000 }], categoryId: null, isFixed: false }, NOW);
    expect((await listOpenBalances(db, 'receivable')).map((p) => p.id)).toEqual([ravi]);
    await receiveRepayment(db, { personId: ravi, amountPaise: 30000 }, NOW);
    expect(await net(db, ravi)).toBe(0);
    expect((await txs(db)).filter((t) => t.type === 'income')).toHaveLength(0);
    await expect(receiveRepayment(db, { personId: ravi, amountPaise: 1 }, NOW)).rejects.toThrow(IouError);
  });
});

describe('UPI drafts: debit and credit', () => {
  async function setup() {
    const x = await migratedDb();
    const at = new Date(2026, 11, 5, 19, 30).getTime();
    await syncUpiDrafts(x.db, {
      peekPendingDrafts: () => [
        { uid: 'd', amountPaise: 90000, merchant: 'Corner Cafe', sourceApp: 'com.google.android.apps.messaging', rawText: 'x', detectedAt: at, direction: 'debit' },
        { uid: 'c', amountPaise: 10500, merchant: 'Asha Rao', sourceApp: 'com.google.android.apps.messaging', rawText: 'x', detectedAt: at + 1, direction: 'credit' },
        { uid: 'old', amountPaise: 100, merchant: 'Shop', sourceApp: 'com.phonepe.app', rawText: 'x', detectedAt: at + 2 },
      ],
      ackDrafts: () => 3,
    });
    const drafts = await listPendingDrafts(x.db);
    const by = (m: string) => drafts.find((d) => d.merchant === m)!;
    return { ...x, debit: by('Corner Cafe'), credit: by('Asha Rao'), old: by('Shop') };
  }

  it('keeps the direction, and old queue entries are debits', async () => {
    const { debit, credit, old } = await setup();
    expect([debit.direction, credit.direction, old.direction]).toEqual(['debit', 'credit', 'debit']);
  });

  it('splits a UPI payment with custom amounts and a chosen category', async () => {
    const { db, debit } = await setup();
    const a = await addPerson(db, 'Asha');
    const b = await addPerson(db, 'Ben');
    const snacks = await createCategory(db, { name: 'Snacks', type: 'expense', isFixed: false });
    await confirmDraft(db, debit.id, {
      kind: 'expense', categoryId: snacks.id, isFixed: false,
      shares: [{ personId: a, paise: 50000 }, { personId: b, paise: 10000 }],
    });
    const [t] = await txs(db);
    expect(t).toMatchObject({ amount_paise: 30000, category_id: snacks.id, created_at: '2026-12-05 19:30:00' });
    expect(await net(db, a)).toBe(50000);
    expect(await net(db, b)).toBe(10000);
    expect((await listPendingDrafts(db)).map((d) => d.id)).not.toContain(debit.id);
  });

  it('refuses shares bigger than the payment and leaves the draft pending', async () => {
    const { db, debit } = await setup();
    const a = await addPerson(db, 'Asha');
    await expect(confirmDraft(db, debit.id, { kind: 'expense', categoryId: null, isFixed: false, shares: [{ personId: a, paise: 90001 }] })).rejects.toThrow();
    expect((await listPendingDrafts(db)).map((d) => d.id)).toContain(debit.id);
  });

  it('logs a credit as income, or as a repayment', async () => {
    const { db, credit } = await setup();
    const ravi = await addPerson(db, 'Asha Rao');
    await addIouEntry(db, ravi, 20000);
    await confirmDraft(db, credit.id, { kind: 'repayment', personId: ravi });
    expect(await net(db, ravi)).toBe(9500);
    expect(await txs(db)).toHaveLength(0);
  });

  it('logs a credit as income', async () => {
    const { db, credit } = await setup();
    await confirmDraft(db, credit.id, { kind: 'income', categoryId: null });
    expect((await txs(db))[0]).toMatchObject({ type: 'income', amount_paise: 10500, note: 'UPI from Asha Rao' });
  });

  it('will not log a credit as an expense or a debit as income', async () => {
    const { db, credit, debit } = await setup();
    await expect(confirmDraft(db, credit.id, { kind: 'expense', categoryId: null, isFixed: false })).rejects.toThrow();
    await expect(confirmDraft(db, debit.id, { kind: 'income', categoryId: null })).rejects.toThrow();
  });
});

describe('weekly goal and category breakdown', () => {
  async function seeded() {
    const x = await migratedDb();
    const food = await createCategory(x.db, { name: 'Food test', type: 'expense', isFixed: false });
    const rent = await createCategory(x.db, { name: 'Rent test', type: 'expense', isFixed: true });
    const log = (paise: number, categoryId: number | null, date: string, type: 'expense' | 'income' = 'expense', isFixed = false) =>
      logTransaction(x.db, { amountPaise: paise, type, categoryId, isFixed, date }, NOW);
    await log(40000, food.id, '2026-11-30'); // Monday, this week
    await log(10000, food.id, '2026-12-06');
    await log(150000, rent.id, '2026-12-01', 'expense', true);
    await log(99900, food.id, '2026-11-29'); // last week's Sunday, same month
    await log(500000, null, '2026-12-02', 'income');
    return { ...x, food, rent };
  }

  it('week spend covers Mon–Sun, controllable expenses only: no fixed, no income', async () => {
    const { db } = await seeded();
    expect(await getWeekSpend(db, NOW)).toBe(50000);
  });

  it('no goal means no status', async () => {
    const { db } = await seeded();
    expect(await getGoalStatus(db, NOW)).toBeNull();
    expect((await checkGoal(db, NOW)).alert).toBe(false);
  });

  it('alerts once per week when over the goal', async () => {
    const { db } = await seeded();
    await setSetting(db, 'weeklyGoal', '40000');
    const first = await checkGoal(db, NOW);
    expect(first.status).toMatchObject({ over: true, leftPaise: -10000, week: '2026-11-30' });
    expect(first.alert).toBe(true);
    expect((await checkGoal(db, NOW)).alert).toBe(false);
    // Next week starts fresh.
    expect((await checkGoal(db, new Date(2026, 11, 8))).status?.over).toBe(false);
  });

  it('exactly at the goal is not over', async () => {
    const { db } = await seeded();
    await setSetting(db, 'weeklyGoal', '50000');
    expect((await checkGoal(db, NOW)).status?.over).toBe(false);
  });

  it('a big fixed bill alone never trips the goal', async () => {
    const { db } = await seeded();
    await setSetting(db, 'weeklyGoal', '60000'); // rent this week is 1,500
    expect((await checkGoal(db, NOW)).status).toMatchObject({ over: false, spentPaise: 50000 });
  });

  it('breaks spending down by category for the week and the month', async () => {
    const { db } = await seeded();
    const week = await getCategoryBreakdown(db, 'week', NOW);
    expect(Object.fromEntries(week.map((r) => [r.name, r.paise]))).toEqual({ 'Food test': 50000, 'Rent test': 150000 });
    // 30 Nov is in this week but last month.
    const month = await getCategoryBreakdown(db, 'month', NOW);
    expect(Object.fromEntries(month.map((r) => [r.name, r.paise]))).toEqual({ 'Food test': 10000, 'Rent test': 150000 });
    const nov = await getCategoryBreakdown(db, 'month', new Date(2026, 10, 30));
    expect(Object.fromEntries(nov.map((r) => [r.name, r.paise]))).toEqual({ 'Food test': 139900 });
  });
});

describe('UPI drafts: same payment from bank SMS and email', () => {
  const at = new Date(2026, 11, 6, 10, 0).getTime();
  const sms = { uid: 's1', amountPaise: 1500, merchant: 'CITY STORE', sourceApp: 'com.google.android.apps.messaging', rawText: 'x', detectedAt: at, direction: 'debit' as const, upiRef: '633912345678' };
  const mail = { ...sms, uid: 'e1', sourceApp: 'com.google.android.gm', detectedAt: at + 60_000 };
  const src = (ds: typeof sms[]) => ({ peekPendingDrafts: () => ds, ackDrafts: (u: string[]) => u.length });

  it('keeps one draft per UPI reference, even after it was reviewed', async () => {
    const { db } = await migratedDb();
    await syncUpiDrafts(db, src([sms, mail]));
    let drafts = await listPendingDrafts(db);
    expect(drafts).toHaveLength(1);
    await confirmDraft(db, drafts[0].id, { kind: 'expense', categoryId: null, isFixed: false });
    await syncUpiDrafts(db, src([{ ...mail, uid: 'e2' }]));
    drafts = await listPendingDrafts(db);
    expect(drafts).toHaveLength(0);
  });

  it('drafts without a reference, or with different ones, are all kept', async () => {
    const { db } = await migratedDb();
    await syncUpiDrafts(db, src([
      { ...sms, upiRef: undefined as unknown as string },
      { ...mail, upiRef: undefined as unknown as string },
      { ...mail, uid: 'e3', upiRef: '633900000001' },
      { ...mail, uid: 'e4', upiRef: 'not-a-ref' },
    ]));
    expect(await listPendingDrafts(db)).toHaveLength(4);
  });
});
