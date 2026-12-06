import { migratedDb } from '../../testing/memory-db';
import { addBill, listBills, postDueBills, setBillActive } from '../bills';
import { markCheckin } from '../checkins';
import {
  addWish, getCategoryTotals, getDayHistory, listWishlist, logPaceWin, resolveWish, savedByResisting,
} from '../compete';

describe('getDayHistory', () => {
  it('counts only controllable expenses, and logs or check-ins as activity', async () => {
    const { db, raw } = await migratedDb();
    raw.exec(`INSERT INTO transactions (amount_paise, type, is_fixed, created_at) VALUES
      (500, 'expense', 0, '2026-12-01 10:00:00'),
      (700, 'expense', 0, '2026-12-01 20:00:00'),
      (90000, 'expense', 1, '2026-12-01 09:00:00'),
      (5000, 'asset', 0, '2026-12-02 09:00:00')`);
    await markCheckin(db, '2026-12-03', 'zero_spend');
    await markCheckin(db, '2026-12-04', 'skipped');
    const h = await getDayHistory(db);
    expect([...h.spend]).toEqual([['2026-12-01', 1200]]);
    expect([...h.active].sort()).toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
    expect([...h.zeroSpend]).toEqual(['2026-12-03']);
  });

  it('compares categories over the same span of the previous week', async () => {
    const { db, raw } = await migratedDb();
    raw.exec(`INSERT INTO transactions (amount_paise, type, is_fixed, category_id, created_at) VALUES
      (500, 'expense', 0, 1, '2026-12-01 10:00:00'),
      (300, 'expense', 0, 1, '2026-11-24 10:00:00'),
      (999, 'expense', 0, 1, '2026-11-27 10:00:00')`);
    const name = (raw.prepare('SELECT name FROM categories WHERE id = 1').get() as { name: string }).name;
    const t = await getCategoryTotals(db, 'week', new Date(2026, 11, 2));
    expect(t.now.get(name)).toBe(500);
    expect(t.before.get(name)).toBe(300); // 27 Nov is after the same point last week
  });

  it('logs a pace win as an asset transfer', async () => {
    const { db, raw } = await migratedDb();
    await logPaceWin(db, 120000);
    expect(raw.prepare('SELECT type, amount_paise FROM transactions').get()).toEqual({ type: 'asset', amount_paise: 120000 });
    await expect(logPaceWin(db, 0)).rejects.toThrow();
  });
});

describe('impulse wishlist', () => {
  it('locks for 48 hours, then resisted adds to savings and bought logs an expense', async () => {
    const { db, raw } = await migratedDb();
    await addWish(db, 'Headphones', 499900);
    await addWish(db, 'Sneakers', 799900);
    const [h, s] = await listWishlist(db);
    expect(await resolveWish(db, h.id, 'resisted')).toBe(false); // too early
    raw.exec(`UPDATE impulse_wishlist SET created_at = datetime('now', 'localtime', '-49 hours')`);
    expect(await resolveWish(db, h.id, 'resisted')).toBe(true);
    expect(await resolveWish(db, s.id, 'bought')).toBe(true);
    expect(await savedByResisting(db)).toBe(499900);
    expect(raw.prepare('SELECT amount_paise, type, is_fixed, note FROM transactions').get())
      .toEqual({ amount_paise: 799900, type: 'expense', is_fixed: 0, note: 'Sneakers' });
    expect(await listWishlist(db)).toHaveLength(0);
    await expect(addWish(db, ' ', 1)).rejects.toThrow();
  });
});

describe('recurring bills', () => {
  it('posts due bills once per month as fixed expenses on their due day', async () => {
    const { db, raw } = await migratedDb();
    const added = new Date(2026, 10, 2); // 2 Nov
    await addBill(db, { title: 'Rent', amountPaise: 2500000, categoryId: null, dayOfMonth: 1 }, added); // passed: starts Dec
    await addBill(db, { title: 'Wi-Fi', amountPaise: 99900, categoryId: null, dayOfMonth: 10 }, added);
    expect(await postDueBills(db, new Date(2026, 10, 5))).toBe(0);
    expect(await postDueBills(db, new Date(2026, 10, 10))).toBe(1);
    expect(await postDueBills(db, new Date(2026, 10, 20))).toBe(0);
    expect(await postDueBills(db, new Date(2026, 11, 12))).toBe(2);
    const rows = raw.prepare('SELECT note, is_fixed, created_at FROM transactions ORDER BY created_at').all();
    expect(rows).toEqual([
      { note: 'Wi-Fi', is_fixed: 1, created_at: '2026-11-10 09:00:00' },
      { note: 'Rent', is_fixed: 1, created_at: '2026-12-01 09:00:00' },
      { note: 'Wi-Fi', is_fixed: 1, created_at: '2026-12-10 09:00:00' },
    ]);
  });

  it('skips paused bills and validates input', async () => {
    const { db } = await migratedDb();
    const id = await addBill(db, { title: 'Gym', amountPaise: 100000, categoryId: null, dayOfMonth: 15 }, new Date(2026, 10, 1));
    await setBillActive(db, id, false);
    expect(await postDueBills(db, new Date(2026, 10, 20))).toBe(0);
    expect((await listBills(db))[0].is_active).toBe(0);
    await expect(addBill(db, { title: 'X', amountPaise: 1, categoryId: null, dayOfMonth: 31 })).rejects.toThrow(/1 to 28/);
    await expect(addBill(db, { title: '', amountPaise: 1, categoryId: null, dayOfMonth: 3 })).rejects.toThrow();
  });
});
