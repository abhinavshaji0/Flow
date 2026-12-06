import type { QueryDb } from '../query-db';

/** Every setting the app stores, with its default. Values are strings in SQLite. */
export const SETTING_DEFAULTS = {
  /** Daily check-in reminder on/off. */
  reminderEnabled: '1',
  /** "HH:MM", 24-hour, local time. Plan: 9:30 PM. */
  reminderTime: '21:30',
  /** Set once the UPI listener has been seen working, so a later revoke can be flagged. */
  upiWasEnabled: '0',
  /** Biometric lock on cold start and after 60 s away. */
  appLock: '1',
  /** Monday (YYYY-MM-DD) of the last week whose "beat your pace" prompt was answered. */
  pacePromptWeek: '',
  /** Weekly spending goal in paise; '' = no goal. */
  weeklyGoal: '',
  /** Monday (YYYY-MM-DD) of the last week whose "over your goal" alert was sent. */
  goalAlertWeek: '',
} as const;

export type SettingKey = keyof typeof SETTING_DEFAULTS;

export async function getSetting(db: QueryDb, key: SettingKey): Promise<string> {
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM app_settings WHERE key = ?', key);
  return row?.value ?? SETTING_DEFAULTS[key];
}

export async function setSetting(db: QueryDb, key: SettingKey, value: string): Promise<void> {
  await db.runAsync(
    'INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    key, value,
  );
}

/** Parses "HH:MM"; null when it isn't a valid 24-hour time. */
export function parseTime(v: string): { hour: number; minute: number } | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v.trim());
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}
