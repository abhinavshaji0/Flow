import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';

import { postDueBills } from '@/db/queries/bills';
import { countPendingDrafts } from '@/db/queries/checkins';
import { checkGoal } from '@/db/queries/insights';
import { getSetting, setSetting } from '@/db/queries/settings';
import { syncUpiDrafts } from '@/db/queries/upi-drafts';
import { ACTION_LOG } from '@/lib/checkin';
import { handleCheckinAction } from '@/services/checkin-actions';
import { notifyOverGoal, rescheduleCheckins, setupNotifications } from '@/services/notifications';
import { useAppStore } from '@/store/use-app-store';
import { isPermissionGranted, upiDraftSource } from '../../modules/upi-listener';

/**
 * Runs the daily loop's plumbing, renders nothing:
 * - on open and every return to the foreground: drain the native UPI queue,
 *   notice if notification access was revoked, re-plan the 9:30 PM check-ins;
 * - after any write (dataVersion): re-plan, so tonight's text stays current;
 * - on open, on return and after any write: check the weekly goal, switch danger
 *   mode on or off, and send the once-a-week "over your goal" alert;
 * - routes notification taps and handles Zero-spend / Snooze when the app is open.
 */
export function AppBoot() {
  const db = useSQLiteContext();
  const bumpData = useAppStore((s) => s.bumpData);
  const dataVersion = useAppStore((s) => s.dataVersion);
  const setUpiAccessLost = useAppStore((s) => s.setUpiAccessLost);
  const setOverGoal = useAppStore((s) => s.setOverGoal);
  const lastResponse = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      try {
        if (Platform.OS === 'android') {
          const granted = isPermissionGranted();
          if (granted) {
            await setSetting(db, 'upiWasEnabled', '1');
            setUpiAccessLost(false);
          } else {
            setUpiAccessLost((await getSetting(db, 'upiWasEnabled')) === '1');
          }
          if ((await syncUpiDrafts(db, upiDraftSource)) > 0 && alive) bumpData();
        }
      } catch {
        // A broken native queue must never block the app; the next open retries.
      }
      try {
        if ((await postDueBills(db)) > 0 && alive) bumpData();
      } catch {
        // Retried on the next open.
      }
      await rescheduleCheckins(db);
    };
    setupNotifications().catch(() => {});
    // Android 13+: ask once for notifications so the first 9:30 PM reminder can show.
    (async () => {
      const p = await Notifications.getPermissionsAsync();
      if (!p.granted && p.canAskAgain && (await getSetting(db, 'reminderEnabled')) === '1') {
        await Notifications.requestPermissionsAsync();
      }
    })().catch(() => {});
    refresh();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
    return () => {
      alive = false;
      sub.remove();
    };
  }, [db, bumpData, setUpiAccessLost]);

  useEffect(() => {
    if (dataVersion > 0) rescheduleCheckins(db);
  }, [db, dataVersion]);

  // Weekly goal: re-checked after every write and whenever the app comes back,
  // so danger mode also turns off on Monday without a new entry.
  useEffect(() => {
    const run = async () => {
      try {
        const { status, alert } = await checkGoal(db);
        setOverGoal(status?.over ?? false);
        if (alert) await notifyOverGoal();
      } catch {
        // Retried on the next write or open.
      }
    };
    run();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && run());
    return () => sub.remove();
  }, [db, dataVersion, setOverGoal]);

  useEffect(() => {
    if (!lastResponse) return;
    const key = `${lastResponse.notification.request.identifier}|${lastResponse.actionIdentifier}|${lastResponse.notification.date}`;
    if (handled.current === key) return;
    handled.current = key;
    Notifications.clearLastNotificationResponse();
    (async () => {
      if (await handleCheckinAction(lastResponse, db)) {
        bumpData();
        return;
      }
      const kind = (lastResponse.notification.request.content.data as { kind?: string } | undefined)?.kind;
      if (kind !== 'checkin') return;
      if (lastResponse.actionIdentifier === ACTION_LOG) {
        router.push('/log-modal');
      } else if ((await countPendingDrafts(db)) > 0) {
        router.push('/review-drafts');
      }
    })().catch(() => {});
  }, [lastResponse, db, bumpData]);

  return null;
}
