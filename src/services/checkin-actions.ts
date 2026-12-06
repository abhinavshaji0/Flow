import * as Notifications from 'expo-notifications';
import { openDatabaseAsync } from 'expo-sqlite';

import { DATABASE_NAME } from '@/db/database';
import { markCheckin } from '@/db/queries/checkins';
import { openAppDb } from '@/db/open';
import type { QueryDb } from '@/db/query-db';
import { ACTION_SNOOZE, ACTION_ZERO } from '@/lib/checkin';
import { checkinDay, rescheduleCheckins, snoozeCheckin } from './notifications';

/**
 * Zero-spend / Snooze, from the background task (db = null: opens its own
 * encrypted connection) or from the foreground listener (uses the app's).
 * Both may fire for one tap; both actions are idempotent.
 * Returns true when it handled the action.
 */
export async function handleCheckinAction(
  response: Notifications.NotificationResponse,
  appDb: QueryDb | null,
): Promise<boolean> {
  const day = checkinDay(response);
  const action = response.actionIdentifier;
  if (!day || (action !== ACTION_ZERO && action !== ACTION_SNOOZE)) return false;

  await Notifications.dismissNotificationAsync(response.notification.request.identifier).catch(() => {});
  if (action === ACTION_SNOOZE) {
    await snoozeCheckin(day);
    return true;
  }
  const db = appDb ?? (await openBackgroundDb());
  try {
    await markCheckin(db, day, 'zero_spend');
    await rescheduleCheckins(db);
  } finally {
    if (!appDb) await (db as unknown as { closeAsync(): Promise<void> }).closeAsync().catch(() => {});
  }
  return true;
}

async function openBackgroundDb(): Promise<QueryDb> {
  const db = await openDatabaseAsync(DATABASE_NAME);
  await openAppDb(db);
  return db;
}
