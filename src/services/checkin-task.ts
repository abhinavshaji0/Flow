/**
 * Handles the lock-screen buttons that don't open the app ("Zero-spend day",
 * "Snooze 30m"). Android runs this task even when the app was swiped away, so
 * it must be defined at module scope from the entry file (index.ts).
 */
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

import { handleCheckinAction } from './checkin-actions';

export const CHECKIN_TASK = 'richdad-checkin-action';

if (Platform.OS !== 'web') {
  TaskManager.defineTask<Notifications.NotificationTaskPayload>(CHECKIN_TASK, async ({ data }) => {
    if (data && 'actionIdentifier' in data) {
      await handleCheckinAction(data, null).catch(() => {});
    }
    return Notifications.BackgroundNotificationTaskResult.NoData;
  });
  Notifications.registerTaskAsync(CHECKIN_TASK).catch(() => {});
}
