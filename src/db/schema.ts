/**
 * Versioned schema migrations, from the plan's section 4.
 *
 * Each entry runs once, in order, inside a transaction. The version applied
 * last is stored in SQLite's `PRAGMA user_version`. Never edit a migration
 * that has shipped to the phone: add a new one at the end instead.
 */
export const MIGRATIONS: readonly string[] = [
  // v1: initial schema
  `
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    icon TEXT NOT NULL,
    default_type TEXT NOT NULL CHECK(default_type IN ('income', 'expense', 'asset', 'liability')),
    is_fixed_default INTEGER NOT NULL DEFAULT 0,
    usage_count INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS transactions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount_paise INTEGER NOT NULL,
    type TEXT NOT NULL CHECK(type IN ('income', 'expense', 'asset', 'liability')),
    category_id INTEGER REFERENCES categories(id),
    is_fixed INTEGER NOT NULL DEFAULT 0,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS people (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL UNIQUE,
    phone TEXT
  );

  CREATE TABLE IF NOT EXISTS iou_entries (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
    amount_signed_paise INTEGER NOT NULL,
    is_settlement INTEGER NOT NULL DEFAULT 0,
    linked_transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
    note TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS daily_checkins (
    date_key TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK(status IN ('logged', 'zero_spend', 'skipped')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE TABLE IF NOT EXISTS pending_upi_drafts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    amount_paise INTEGER NOT NULL,
    merchant TEXT,
    source_app TEXT,
    raw_text TEXT,
    detected_at INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'dismissed'))
  );

  CREATE TABLE IF NOT EXISTS recurring_bills (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    category_id INTEGER REFERENCES categories(id),
    day_of_month INTEGER NOT NULL CHECK(day_of_month BETWEEN 1 AND 28),
    last_posted_month TEXT,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS impulse_wishlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_name TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'cooling' CHECK(status IN ('cooling', 'resisted', 'bought')),
    created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
  );

  CREATE INDEX IF NOT EXISTS idx_tx_created_type ON transactions(created_at, type);
  CREATE INDEX IF NOT EXISTS idx_iou_person ON iou_entries(person_id);
  CREATE INDEX IF NOT EXISTS idx_drafts_status ON pending_upi_drafts(status);
  `,
  // v2: UPI drafts carry the native queue's uid, so a draft delivered twice
  // (app killed between the SQLite insert and the native ack) is stored once.
  `
  ALTER TABLE pending_upi_drafts ADD COLUMN uid TEXT;
  CREATE UNIQUE INDEX IF NOT EXISTS idx_drafts_uid ON pending_upi_drafts(uid);
  `,
  // v3: app settings (reminder time, lock, prompts seen), and no raw UPI text
  // kept for drafts already reviewed.
  `
  CREATE TABLE IF NOT EXISTS app_settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  UPDATE pending_upi_drafts SET raw_text = NULL WHERE status != 'pending';
  `,
  // v4: bank SMS drafts can be money in (credit) as well as money out (debit).
  `
  ALTER TABLE pending_upi_drafts ADD COLUMN direction TEXT NOT NULL DEFAULT 'debit'
    CHECK(direction IN ('debit', 'credit'));
  `,
  // v5: an entry can be logged without a time of day (time_set = 0, stored as 00:00:00).
  `
  ALTER TABLE transactions ADD COLUMN time_set INTEGER NOT NULL DEFAULT 1;
  `,
  // v6: UPI reference number on drafts, so one payment reported by both the bank
  // SMS and the bank email becomes one draft.
  `
  ALTER TABLE pending_upi_drafts ADD COLUMN upi_ref TEXT;
  CREATE INDEX IF NOT EXISTS idx_drafts_upi_ref ON pending_upi_drafts(upi_ref);
  `,
];

export const SCHEMA_VERSION = MIGRATIONS.length;
