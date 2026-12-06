import type { MigratableDb } from '../database';
import type { QueryDb } from '../query-db';
import { MARK_LOGGED_DAY_SQL } from './checkins';
import { IouError, writeSettlement, writeSplit } from './ious';

/** One draft as the native UPI listener queued it. */
export type NativeUpiDraft = {
  uid: string;
  amountPaise: number;
  merchant: string;
  sourceApp: string;
  rawText: string;
  detectedAt: number; // epoch ms
  /** Money out or in. Older queue entries have none and are debits. */
  direction?: 'debit' | 'credit';
  /** UPI reference number from the bank SMS or email, when there is one. */
  upiRef?: string;
};

export type DraftDirection = 'debit' | 'credit';

/** The native queue's two-step drain. Injected so tests don't need a phone. */
export interface DraftSource {
  peekPendingDrafts(): NativeUpiDraft[];
  ackDrafts(uids: string[]): number;
}

/** Same caps as the Kotlin parser, applied again here because native input is untrusted. */
export const MAX_MERCHANT = 100;
export const MAX_RAW_TEXT = 200;
export const MAX_SOURCE_APP = 100;

const cap = (v: unknown, max: number): string | null =>
  typeof v === 'string' ? v.slice(0, max) : null;

const inFlight = new WeakMap<object, Promise<number>>();

/**
 * Moves queued native drafts into SQLite. Safe to call on every app open and
 * from the 9:30 PM reminder: concurrent calls share one run.
 *
 * Order matters: peek, insert inside a transaction, and only then ack. If the
 * app dies before the ack, the drafts stay queued natively and are re-delivered
 * next time; the unique uid keeps that from creating duplicates.
 * Drafts the listener adds after the peek are not acked and wait for the next sync.
 */
export function syncUpiDrafts(db: MigratableDb, source: DraftSource): Promise<number> {
  let run = inFlight.get(db);
  if (!run) {
    run = doSync(db, source).finally(() => inFlight.delete(db));
    inFlight.set(db, run);
  }
  return run;
}

async function doSync(db: MigratableDb, source: DraftSource): Promise<number> {
  const drafts = source.peekPendingDrafts();
  if (drafts.length === 0) return 0;

  await db.withTransactionAsync(async () => {
    for (const d of drafts) {
      const ref = typeof d.upiRef === 'string' && /^\d{6,20}$/.test(d.upiRef) ? d.upiRef : null;
      // A UPI payment already seen (from the bank SMS or the email, reviewed or
      // not) is skipped, so the same payment never becomes two drafts.
      await db.runAsync(
        // ON CONFLICT, not INSERT OR IGNORE: OR IGNORE would also swallow a
        // NOT NULL failure, and the bad draft would then be acked and lost.
        `INSERT INTO pending_upi_drafts
           (uid, amount_paise, merchant, source_app, raw_text, detected_at, direction, upi_ref)
         SELECT ?, ?, ?, ?, ?, ?, ?, ?
          WHERE ?8 IS NULL OR NOT EXISTS (SELECT 1 FROM pending_upi_drafts WHERE upi_ref = ?8)
         ON CONFLICT(uid) DO NOTHING`,
        d.uid,
        d.amountPaise,
        cap(d.merchant, MAX_MERCHANT),
        cap(d.sourceApp, MAX_SOURCE_APP),
        cap(d.rawText, MAX_RAW_TEXT),
        d.detectedAt,
        d.direction === 'credit' ? 'credit' : 'debit',
        ref,
      );
    }
  });
  source.ackDrafts(drafts.map((d) => d.uid));
  return drafts.length;
}

// ---- Review screen -------------------------------------------------------


export type PendingDraft = {
  id: number;
  amount_paise: number;
  merchant: string | null;
  source_app: string | null;
  detected_at: number;
  direction: DraftDirection;
};

const DRAFT_COLS = 'id, amount_paise, merchant, source_app, detected_at, direction';

export async function listPendingDrafts(db: QueryDb): Promise<PendingDraft[]> {
  return db.getAllAsync<PendingDraft>(
    `SELECT ${DRAFT_COLS}
       FROM pending_upi_drafts WHERE status = 'pending'
      ORDER BY detected_at DESC, id DESC`,
  );
}

/**
 * What to do with a draft:
 * - expense: a payment you made. With shares, people owe you their part and only
 *   the rest is your expense (the same as Split & Log).
 * - income: money you received, logged as income.
 * - repayment: money someone who owes you sent back; lowers their balance only.
 */
export type DraftChoice =
  | { kind: 'expense'; categoryId: number | null; isFixed: boolean; shares?: { personId: number; paise: number }[] }
  | { kind: 'income'; categoryId: number | null }
  | { kind: 'repayment'; personId: number };

const pad = (n: number) => String(n).padStart(2, '0');
/** Local "YYYY-MM-DD HH:MM:SS" for when the payment happened. */
export function draftCreatedAt(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

/**
 * Logs a draft as you chose, dated when the payment happened, and wipes the raw
 * notification text (it can hold account digits and isn't needed any more).
 * One transaction; a draft already reviewed is left alone (returns false).
 */
export async function confirmDraft(db: QueryDb, id: number, choice: DraftChoice): Promise<boolean> {
  let done = false;
  await db.withTransactionAsync(async () => {
    const d = await db.getFirstAsync<PendingDraft>(
      `SELECT ${DRAFT_COLS} FROM pending_upi_drafts WHERE id = ? AND status = 'pending'`,
      id,
    );
    if (!d) return;
    const createdAt = draftCreatedAt(d.detected_at);
    const who = d.merchant?.trim() || null;

    if (choice.kind === 'expense') {
      if (d.direction !== 'debit') throw new IouError('This was money in, not a payment');
      const note = who ? `UPI: ${who}` : 'UPI payment';
      const shares = choice.shares ?? [];
      if (shares.length > 0) {
        const myPaise = d.amount_paise - shares.reduce((a, s) => a + s.paise, 0);
        await writeSplit(db, {
          totalPaise: d.amount_paise, myPaise, shares, categoryId: choice.categoryId, isFixed: choice.isFixed, note,
        }, createdAt);
      } else {
        await insertTx(db, d.amount_paise, 'expense', choice.categoryId, choice.isFixed, note, createdAt);
      }
    } else if (choice.kind === 'income') {
      if (d.direction !== 'credit') throw new IouError('This was a payment, not money in');
      await insertTx(db, d.amount_paise, 'income', choice.categoryId, false, who ? `UPI from ${who}` : 'UPI credit', createdAt);
    } else {
      if (d.direction !== 'credit') throw new IouError('This was a payment, not money in');
      await writeSettlement(db, choice.personId, d.amount_paise, who ? `UPI from ${who}` : 'Paid you back', null, createdAt);
    }
    await db.runAsync(MARK_LOGGED_DAY_SQL, createdAt);
    await db.runAsync("UPDATE pending_upi_drafts SET status = 'confirmed', raw_text = NULL WHERE id = ?", id);
    done = true;
  });
  return done;
}

async function insertTx(
  db: QueryDb, paise: number, type: 'expense' | 'income', categoryId: number | null, isFixed: boolean,
  note: string, createdAt: string,
) {
  await db.runAsync(
    `INSERT INTO transactions (amount_paise, type, category_id, is_fixed, note, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
    paise, type, categoryId, isFixed ? 1 : 0, note, createdAt,
  );
  if (categoryId != null) {
    await db.runAsync('UPDATE categories SET usage_count = usage_count + 1 WHERE id = ?', categoryId);
  }
}

/** Not an expense (or a duplicate): drop it and wipe its raw text. */
export async function dismissDraft(db: QueryDb, id: number): Promise<void> {
  await db.runAsync(
    "UPDATE pending_upi_drafts SET status = 'dismissed', raw_text = NULL WHERE id = ? AND status = 'pending'",
    id,
  );
}

export async function dismissAllDrafts(db: QueryDb): Promise<number> {
  const r = await db.runAsync(
    "UPDATE pending_upi_drafts SET status = 'dismissed', raw_text = NULL WHERE status = 'pending'",
  );
  return r.changes;
}
