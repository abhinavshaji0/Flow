import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import { countPendingDrafts, dateKey, getCheckin } from '@/db/queries/checkins';
import { getSetting, parseTime, SETTING_DEFAULTS } from '@/db/queries/settings';
import type { QueryDb } from '@/db/query-db';
import {
  ACTION_LOG, ACTION_SNOOZE, ACTION_ZERO, CHECKIN_CATEGORY, CHECKIN_CHANNEL, CHECKIN_PREFIX, planCheckins,
  SNOOZE_ID, SNOOZE_MINUTES,
} from '@/lib/checkin';

export const GOAL_CHANNEL = 'weekly-goal';

let setupDone: Promise<void> | null = null;

/**
 * Channel + lock-screen actions. Safe to call many times.
 * The channel is VISIBILITY_PRIVATE: a locked screen shows only "Flow · Daily check-in"
 * with the text hidden until unlock.
 */
export function setupNotifications(): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  setupDone ??= (async () => {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false,
      }),
    });
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHECKIN_CHANNEL, {
        name: 'Daily check-in',
        importance: Notifications.AndroidImportance.HIGH,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
        showBadge: false,
      });
      await Notifications.setNotificationChannelAsync(GOAL_CHANNEL, {
        name: 'Weekly goal',
        importance: Notifications.AndroidImportance.HIGH,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE,
        showBadge: false,
      });
    }
    await Notifications.setNotificationCategoryAsync(CHECKIN_CATEGORY, [
      { identifier: ACTION_LOG, buttonTitle: '+ Log expense', options: { opensAppToForeground: true } },
      { identifier: ACTION_ZERO, buttonTitle: 'Zero-spend day', options: { opensAppToForeground: false } },
      { identifier: ACTION_SNOOZE, buttonTitle: `Snooze ${SNOOZE_MINUTES}m`, options: { opensAppToForeground: false } },
    ]);
  })().catch((e) => {
    setupDone = null;
    throw e;
  });
  return setupDone;
}

export async function hasNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return (await Notifications.getPermissionsAsync()).granted;
}

export async function askNotificationPermission(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Android 12+: without "Alarms & reminders", Android may deliver 9:30 PM a few minutes late. */
export async function hasExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  try {
    return (await Notifications.getExactAlarmPermissionsAsync()).granted;
  } catch {
    return false;
  }
}

export async function askExactAlarms(): Promise<boolean> {
  if (Platform.OS !== 'android') return true;
  return (await Notifications.requestExactAlarmPermissionsAsync()).granted;
}

let rescheduling: Promise<void> | null = null;

/**
 * Cancels and re-plans the next 7 check-ins from what is in the database.
 * Called on app open, after every log/review, from the background action
 * task, and when the reminder setting changes. Calls overlap safely.
 */
export function rescheduleCheckins(db: QueryDb, now = new Date()): Promise<void> {
  if (Platform.OS === 'web') return Promise.resolve();
  const run = (rescheduling ?? Promise.resolve()).then(() => doReschedule(db, now)).catch(() => {});
  rescheduling = run;
  return run;
}

async function doReschedule(db: QueryDb, now: Date) {
  await setupNotifications();
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  for (const n of scheduled) {
    if (n.identifier.startsWith(CHECKIN_PREFIX) && n.identifier !== SNOOZE_ID) {
      await Notifications.cancelScheduledNotificationAsync(n.identifier);
    }
  }
  if ((await getSetting(db, 'reminderEnabled')) !== '1') {
    await Notifications.cancelScheduledNotificationAsync(SNOOZE_ID);
    return;
  }
  const time = parseTime(await getSetting(db, 'reminderTime')) ?? parseTime(SETTING_DEFAULTS.reminderTime)!;
  const today = await getCheckin(db, dateKey(now));
  const plan = planCheckins({
    now,
    ...time,
    loggedToday: today === 'logged',
    zeroSpendToday: today === 'zero_spend',
    pendingDrafts: await countPendingDrafts(db),
  });
  for (const c of plan) {
    await Notifications.scheduleNotificationAsync({
      identifier: c.id,
      content: {
        title: c.title,
        body: c.body,
        categoryIdentifier: CHECKIN_CATEGORY,
        data: { kind: 'checkin', dateKey: c.dateKey },
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: c.date, channelId: CHECKIN_CHANNEL },
    });
  }
}

/** One-off reminder in 30 minutes, same buttons. Re-snoozing replaces it. */
export async function snoozeCheckin(day: string): Promise<void> {
  await setupNotifications();
  await Notifications.scheduleNotificationAsync({
    identifier: SNOOZE_ID,
    content: {
      title: 'Daily check-in',
      body: 'Log what you spent today, or mark a zero-spend day.',
      categoryIdentifier: CHECKIN_CATEGORY,
      data: { kind: 'checkin', dateKey: day },
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: SNOOZE_MINUTES * 60,
      channelId: CHECKIN_CHANNEL,
    },
  });
}

/** The day a check-in notification was for (a snoozed 9:30 PM reminder tapped after midnight still counts for its day). */
export function checkinDay(response: Notifications.NotificationResponse): string | null {
  const data = response.notification.request.content.data as { kind?: string; dateKey?: unknown } | undefined;
  if (data?.kind !== 'checkin') return null;
  return typeof data.dateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.dateKey) ? data.dateKey : dateKey(new Date());
}

/** Shown once a week, the first time spending passes the weekly goal. No amounts in the text. */
export async function notifyOverGoal(): Promise<void> {
  if (Platform.OS === 'web') return;
  await setupNotifications();
  await Notifications.scheduleNotificationAsync({
    identifier: 'weekly-goal-over',
    content: {
      title: 'Over your weekly goal',
      body: 'You have spent more than your goal for this week. Flow stays in danger mode until Monday.',
      data: { kind: 'goal' },
    },
    trigger: Platform.OS === 'android' ? { channelId: GOAL_CHANNEL } : null,
  });
}
