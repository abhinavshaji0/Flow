import { migratedDb } from '../../testing/memory-db';
import { countPendingDrafts, getCheckin, markCheckin } from '../checkins';
import { addPerson, splitAndLog } from '../ious';
import { getSetting, parseTime, setSetting } from '../settings';
import { confirmDraft, dismissAllDrafts, dismissDraft, listPendingDrafts } from '../upi-drafts';

const today = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

async function withDrafts() {
  const x = await migratedDb();
  const at = new Date(2026, 10, 20, 13, 5).getTime();
  x.raw.exec(`INSERT INTO pending_upi_drafts (uid, amount_paise, merchant, source_app, raw_text, detected_at)
    VALUES ('a', 25000, 'Tea Stall', 'com.phonepe.app', 'Paid ₹250 to Tea Stall from A/c XX1234', ${at}),
           ('b', 9900, 'Store', 'net.one97.paytm', 'Paid Rs 99', ${at + 1000}),
           ('c', 100, NULL, NULL, 'Sent ₹1', ${at + 2000})`);
  return x;
}

describe('UPI draft review', () => {
  it('confirms a draft as an expense on the day it was paid and wipes the raw text', async () => {
    const { db, raw } = await withDrafts();
    expect(await countPendingDrafts(db)).toBe(3);
    const [, , a] = await listPendingDrafts(db);
    expect(a.merchant).toBe('Tea Stall');
    expect(a).not.toHaveProperty('raw_text');
    expect(await confirmDraft(db, a.id, { kind: 'expense', categoryId: 1, isFixed: false })).toBe(true);
    const tx = raw.prepare('SELECT * FROM transactions').get() as { amount_paise: number; created_at: string; note: string; category_id: number };
    expect(tx).toMatchObject({ amount_paise: 25000, created_at: '2026-11-20 13:05:00', note: 'UPI: Tea Stall', category_id: 1 });
    const d = raw.prepare('SELECT status, raw_text FROM pending_upi_drafts WHERE id = ?').get(a.id);
    expect(d).toEqual({ status: 'confirmed', raw_text: null });
    expect(await getCheckin(db, '2026-11-20')).toBe('logged');
    // confirming twice does nothing
    expect(await confirmDraft(db, a.id, { kind: 'expense', categoryId: 1, isFixed: false })).toBe(false);
    expect(raw.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 1 });
  });

  it('dismisses one or all drafts and wipes their raw text', async () => {
    const { db, raw } = await withDrafts();
    const [b] = await listPendingDrafts(db);
    await dismissDraft(db, b.id);
    expect(await countPendingDrafts(db)).toBe(2);
    expect(await dismissAllDrafts(db)).toBe(2);
    expect(raw.prepare("SELECT COUNT(*) AS n FROM pending_upi_drafts WHERE raw_text IS NOT NULL").get()).toEqual({ n: 0 });
    expect(raw.prepare('SELECT COUNT(*) AS n FROM transactions').get()).toEqual({ n: 0 });
  });
});

describe('check-ins and settings', () => {
  it('records zero-spend and lets a later log overwrite it', async () => {
    const { db } = await migratedDb();
    const day = today();
    await markCheckin(db, day, 'zero_spend');
    expect(await getCheckin(db, day)).toBe('zero_spend');
    const p = await addPerson(db, 'A');
    await splitAndLog(db, { totalPaise: 200, myPaise: 100, categoryId: null, isFixed: false, shares: [{ personId: p, paise: 100 }] });
    expect(await getCheckin(db, day)).toBe('logged');
    await expect(markCheckin(db, 'today', 'logged')).rejects.toThrow();
  });

  it('stores settings with defaults', async () => {
    const { db } = await migratedDb();
    expect(await getSetting(db, 'reminderTime')).toBe('21:30');
    await setSetting(db, 'reminderTime', '22:05');
    await setSetting(db, 'reminderTime', '22:10');
    expect(await getSetting(db, 'reminderTime')).toBe('22:10');
    expect(parseTime('21:30')).toEqual({ hour: 21, minute: 30 });
    expect(parseTime('9:05')).toEqual({ hour: 9, minute: 5 });
    expect(parseTime('24:00')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });
});
