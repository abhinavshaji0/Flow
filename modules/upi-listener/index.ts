import { Platform, requireNativeModule } from 'expo-modules-core';

import type { DraftSource, NativeUpiDraft } from '@/db/queries/upi-drafts';

type UpiListenerNative = {
  isPermissionGranted(): boolean;
  openNotificationSettings(): void;
  peekPendingDrafts(): string;
  ackDrafts(uids: string[]): number;
};

const Native: UpiListenerNative | null =
  Platform.OS === 'android' ? requireNativeModule<UpiListenerNative>('UpiListener') : null;

/** True once "Flow UPI Auto-Draft" is on in Android's Notification access screen. */
export const isPermissionGranted = (): boolean => Native?.isPermissionGranted() ?? false;

export const openNotificationSettings = (): void => Native?.openNotificationSettings();

/** The native queue as a DraftSource for syncUpiDrafts. A no-op off Android. */
export const upiDraftSource: DraftSource = {
  peekPendingDrafts(): NativeUpiDraft[] {
    if (!Native) return [];
    try {
      return JSON.parse(Native.peekPendingDrafts()) as NativeUpiDraft[];
    } catch {
      return [];
    }
  },
  ackDrafts: (uids) => (Native && uids.length ? Native.ackDrafts(uids) : 0),
};
