import type { QueryDb } from '../query-db';
import { MARK_LOGGED_DAY_SQL } from './checkins';
import { createdAtFor, entryStamp, TimeChoice } from '@/lib/log-date';
import { cleanNote } from './logging';
import { settlementRow, SplitPlan, validateSplit } from '@/lib/iou';

export type Person = { id: number; name: string; phone: string | null };
export type PersonBalance = Person & { net_paise: number; last_activity: string | null };
export type IouEntry = {
  id: number;
  person_id: number;
  amount_signed_paise: number;
  is_settlement: number;
  linked_transaction_id: number | null;
  note: string | null;
  created_at: string;
};
export type IouTotals = { receivablePaise: number; payablePaise: number };

export class IouError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IouError';
  }
}

const cleanName = (name: string) => name.trim().replace(/\s+/g, ' ').slice(0, 60);

/** Everyone, with their net balance (0 when settled or never used), biggest balance first. */
export async function listPeople(db: QueryDb): Promise<PersonBalance[]> {
  return db.getAllAsync<PersonBalance>(
    `SELECT p.id, p.name, p.phone,
            COALESCE(SUM(i.amount_signed_paise), 0) AS net_paise,
            MAX(i.created_at) AS last_activity
       FROM people p
       LEFT JOIN iou_entries i ON i.person_id = p.id
      GROUP BY p.id
      ORDER BY ABS(COALESCE(SUM(i.amount_signed_paise), 0)) DESC, MAX(i.created_at) DESC, p.name COLLATE NOCASE`,
  );
}

/** People the split picker offers: most recently used first. */
export async function listPeopleForSplit(db: QueryDb): Promise<Person[]> {
  return db.getAllAsync<Person>(
    `SELECT p.id, p.name, p.phone
       FROM people p LEFT JOIN iou_entries i ON i.person_id = p.id
      GROUP BY p.id
      ORDER BY MAX(i.created_at) DESC, p.name COLLATE NOCASE`,
  );
}

export async function getPerson(db: QueryDb, id: number): Promise<PersonBalance | null> {
  return db.getFirstAsync<PersonBalance>(
    `SELECT p.id, p.name, p.phone,
            COALESCE(SUM(i.amount_signed_paise), 0) AS net_paise,
            MAX(i.created_at) AS last_activity
       FROM people p LEFT JOIN iou_entries i ON i.person_id = p.id
      WHERE p.id = ?
      GROUP BY p.id`,
    id,
  );
}

/** Sum of everyone who owes you, and of everyone you owe (as a positive number). */
export async function getIouTotals(db: QueryDb): Promise<IouTotals> {
  const row = await db.getFirstAsync<{ r: number | null; p: number | null }>(
    `SELECT SUM(CASE WHEN net > 0 THEN net ELSE 0 END) AS r,
            SUM(CASE WHEN net < 0 THEN -net ELSE 0 END) AS p
       FROM (SELECT SUM(amount_signed_paise) AS net FROM iou_entries GROUP BY person_id)`,
  );
  return { receivablePaise: row?.r ?? 0, payablePaise: row?.p ?? 0 };
}

export async function getLedger(db: QueryDb, personId: number): Promise<IouEntry[]> {
  return db.getAllAsync<IouEntry>(
    'SELECT * FROM iou_entries WHERE person_id = ? ORDER BY created_at DESC, id DESC',
    personId,
  );
}

/** Adds someone, or returns the existing person with that name (case-insensitive). */
export async function addPerson(db: QueryDb, name: string, phone?: string | null): Promise<number> {
  const n = cleanName(name);
  if (!n) throw new IouError('Type a name');
  const existing = await db.getFirstAsync<{ id: number }>('SELECT id FROM people WHERE name = ? COLLATE NOCASE', n);
  if (existing) return existing.id;
  const r = await db.runAsync('INSERT INTO people (name, phone) VALUES (?, ?)', n, phone?.trim() || null);
  return r.lastInsertRowId;
}

export async function updatePerson(db: QueryDb, id: number, name: string, phone: string | null) {
  const n = cleanName(name);
  if (!n) throw new IouError('Type a name');
  const clash = await db.getFirstAsync<{ id: number }>(
    'SELECT id FROM people WHERE name = ? COLLATE NOCASE AND id != ?', n, id,
  );
  if (clash) throw new IouError(`${n} is already in your list`);
  await db.runAsync('UPDATE people SET name = ?, phone = ? WHERE id = ?', n, phone?.trim() || null, id);
}

/** Deletes a person and their whole history (ON DELETE CASCADE). */
export async function deletePerson(db: QueryDb, id: number) {
  await db.runAsync('DELETE FROM people WHERE id = ?', id);
}

/** "I lent" (+) or "I borrowed" (-). Never edits old rows: the balance is always the SUM. */
export async function addIouEntry(
  db: QueryDb,
  personId: number,
  signedPaise: number,
  note?: string | null,
): Promise<void> {
  if (!Number.isInteger(signedPaise) || signedPaise === 0) throw new IouError('Type an amount first');
  await db.runAsync(
    'INSERT INTO iou_entries (person_id, amount_signed_paise, is_settlement, note) VALUES (?, ?, 0, ?)',
    personId, signedPaise, note?.trim() || null,
  );
}

/** Logs a full or partial repayment in either direction. Refuses to settle past zero. */
export async function settle(
  db: QueryDb,
  personId: number,
  amountPaise: number,
  note?: string | null,
  createdAt?: string,
) {
  await db.withTransactionAsync(() => writeSettlement(db, personId, amountPaise, note, null, createdAt ?? createdAtFor(null)));
}

/** Net balance with one person: + they owe you, - you owe them. */
async function netOf(db: QueryDb, personId: number): Promise<number> {
  const row = await db.getFirstAsync<{ net: number | null }>(
    'SELECT SUM(amount_signed_paise) AS net FROM iou_entries WHERE person_id = ?', personId,
  );
  return row?.net ?? 0;
}

/** Inserts a settlement row. Call inside a transaction. */
export async function writeSettlement(
  db: QueryDb,
  personId: number,
  amountPaise: number,
  note: string | null | undefined,
  linkedTxId: number | null,
  createdAt: string,
): Promise<void> {
  const net = await netOf(db, personId);
  const signed = settlementRow(net, amountPaise);
  if (signed === null) {
    throw new IouError(net === 0 ? 'Nothing to settle' : 'That is more than the open balance');
  }
  await db.runAsync(
    `INSERT INTO iou_entries (person_id, amount_signed_paise, is_settlement, linked_transaction_id, note, created_at)
     VALUES (?, ?, 1, ?, ?, ?)`,
    personId, signed, linkedTxId, note?.trim() || 'Settled', createdAt,
  );
}

/** People you owe (direction 'payable') or who owe you ('receivable'), biggest first. */
export async function listOpenBalances(db: QueryDb, direction: 'payable' | 'receivable'): Promise<PersonBalance[]> {
  const all = await listPeople(db);
  return all.filter((p) => (direction === 'payable' ? p.net_paise < 0 : p.net_paise > 0));
}

/**
 * "Pay back": you repay someone you owe. In one transaction this logs an
 * expense (the money leaves you now) and a settlement linked to it, so the
 * amount you owe them goes down. Refuses more than you owe.
 * The expense is always fixed, never controllable: repaying a debt is not
 * spending you chose this week, so it stays out of the weekly goal and Compete.
 */
export async function payBack(
  db: QueryDb,
  input: {
    personId: number; amountPaise: number; categoryId: number | null;
    date?: string | null; time?: TimeChoice | null; note?: string | null;
  },
  now = new Date(),
): Promise<void> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new IouError('Type an amount first');
  const { createdAt, timeSet } = entryStamp(input.date, input.time, now);
  await db.withTransactionAsync(async () => {
    const net = await netOf(db, input.personId);
    if (net >= 0) throw new IouError('You do not owe them anything');
    if (input.amountPaise > -net) throw new IouError('That is more than you owe them');
    const person = await db.getFirstAsync<{ name: string }>('SELECT name FROM people WHERE id = ?', input.personId);
    const extra = cleanNote(input.note);
    const note = `Paid back ${person?.name ?? ''}`.trim() + (extra ? ` · ${extra}` : '');
    const r = await db.runAsync(
      `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note, created_at, time_set)
       VALUES (?, 'expense', ?, 1, ?, ?, ?)`,
      input.amountPaise, input.categoryId, note, createdAt, timeSet,
    );
    if (input.categoryId != null) {
      await db.runAsync('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?', input.categoryId);
    }
    await writeSettlement(db, input.personId, input.amountPaise, note, r.lastInsertRowId, createdAt);
    await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
  });
}

/**
 * "Got paid back": someone who owes you returns money. Only their balance goes
 * down; it is not income, because lending it was never logged as an expense.
 */
export async function receiveRepayment(
  db: QueryDb,
  input: { personId: number; amountPaise: number; date?: string | null; time?: TimeChoice | null; note?: string | null },
  now = new Date(),
): Promise<void> {
  if (!Number.isInteger(input.amountPaise) || input.amountPaise <= 0) throw new IouError('Type an amount first');
  const { createdAt } = entryStamp(input.date, input.time, now);
  await db.withTransactionAsync(async () => {
    const net = await netOf(db, input.personId);
    if (net <= 0) throw new IouError('They do not owe you anything');
    await writeSettlement(db, input.personId, input.amountPaise, cleanNote(input.note) ?? 'Paid you back', null, createdAt);
    await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
  });
}

export async function deleteIouEntry(db: QueryDb, id: number) {
  await db.runAsync('DELETE FROM iou_entries WHERE id = ?', id);
}

export type SplitInput = SplitPlan & {
  totalPaise: number;
  categoryId: number | null;
  isFixed: boolean;
  note?: string | null;
  /** YYYY-MM-DD; today when left out. */
  date?: string | null;
  /** 'now' (default), 'none' or "HH:MM". */
  time?: TimeChoice | null;
};

/**
 * "Split & Log IOU": in one SQLite transaction, logs only your share as an
 * expense and adds each friend's share to their ledger, linked to that expense.
 * If your share is ₹0 (you paid for others only), no expense is logged.
 */
export async function splitAndLog(db: QueryDb, input: SplitInput, now = new Date()): Promise<void> {
  const { createdAt, timeSet } = entryStamp(input.date, input.time, now);
  await db.withTransactionAsync(() => writeSplit(db, input, createdAt, timeSet));
}

/** The body of splitAndLog, for callers already inside a transaction. */
export async function writeSplit(db: QueryDb, input: SplitInput, createdAt: string, timeSet: 0 | 1 = 1): Promise<void> {
  const problem = validateSplit(input.totalPaise, input);
  if (problem) throw new IouError(problem);
  const note = cleanNote(input.note);
  let txId: number | null = null;
  if (input.myPaise > 0) {
    const r = await db.runAsync(
      `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note, created_at, time_set) VALUES (?, 'expense', ?, ?, ?, ?, ?)`,
      input.myPaise, input.categoryId, input.isFixed ? 1 : 0, note, createdAt, timeSet,
    );
    txId = r.lastInsertRowId;
  }
  if (input.categoryId != null) {
    await db.runAsync('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?', input.categoryId);
  }
  const category = input.categoryId == null
    ? null
    : (await db.getFirstAsync<{ name: string }>('SELECT name FROM categories WHERE id = ?', input.categoryId))?.name;
  const iouNote = note ?? (category ? `${category} (split)` : 'Split bill');
  await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
  for (const s of input.shares) {
    await db.runAsync(
      `INSERT INTO iou_entries (person_id, amount_signed_paise, is_settlement, linked_transaction_id, note, created_at)
       VALUES (?, ?, 0, ?, ?, ?)`,
      s.personId, s.paise, txId, iouNote, createdAt,
    );
  }
}
