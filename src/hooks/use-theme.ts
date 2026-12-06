/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { Colors, DangerColors } from '@/constants/theme';
import type { TxType } from '@/db/types';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useAppStore } from '@/store/use-app-store';

export type Theme = {
  [K in keyof (typeof Colors)['light']]: string;
};

/** The app palette; red-tinted "danger mode" while over the weekly goal. */
export function useTheme(): Theme {
  const scheme = useColorScheme();
  const danger = useAppStore((s) => s.overGoal);
  const theme = scheme === 'dark' ? 'dark' : 'light';

  return danger ? DangerColors[theme] : Colors[theme];
}

/** Income and assets are emerald; expenses and liabilities are coral. */
export function bucketColor(theme: Theme, bucket: TxType): string {
  return bucket === 'income' || bucket === 'asset' ? theme.emerald : theme.coral;
}

/** Spread into every monetary Text so figures line up in columns. */
export const tabular = { fontVariant: ['tabular-nums' as const] };
