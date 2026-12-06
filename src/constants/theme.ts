/**
 * Below are the colors that are used in the app. The colors are defined in the light and dark mode.
 * There are many other ways to style your app. For example, [Nativewind](https://www.nativewind.dev/), [Tamagui](https://tamagui.dev/), [unistyles](https://unistyl.es/), etc.
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  // Plan tokens (canvas..pressed) plus the template's original keys.
  light: {
    canvas: '#FAFAFA',
    surface: '#FFFFFF',
    muted: '#6E6E73',
    border: '#E5E5EA',
    emerald: '#059669',
    coral: '#E11D48',
    pressed: '#F2F2F5',
    text: '#111113',
    background: '#FAFAFA',
    backgroundElement: '#F0F0F3',
    backgroundSelected: '#E0E1E6',
    textSecondary: '#60646C',
  },
  dark: {
    canvas: '#0E0E10',
    surface: '#18181B',
    muted: '#A1A1AA',
    border: '#27272A',
    emerald: '#10B981',
    coral: '#F43F5E',
    pressed: '#232327',
    text: '#F4F4F5',
    background: '#0E0E10',
    backgroundElement: '#212225',
    backgroundSelected: '#2E3135',
    textSecondary: '#B0B4BA',
  },
} as const;

/**
 * Danger mode: the whole app turns red-tinted while this week's spending is
 * over the weekly goal. Same keys as Colors so every screen picks it up.
 */
export const DangerColors = {
  light: {
    ...Colors.light,
    canvas: '#FFF1F2',
    surface: '#FFFFFF',
    border: '#FECDD3',
    pressed: '#FFE4E6',
    coral: '#BE123C',
    background: '#FFF1F2',
    backgroundElement: '#FFE4E6',
    backgroundSelected: '#FECDD3',
  },
  dark: {
    ...Colors.dark,
    canvas: '#1A0B0E',
    surface: '#2A1116',
    border: '#5B1E2A',
    pressed: '#3A1820',
    coral: '#FB7185',
    background: '#1A0B0E',
    backgroundElement: '#2A1116',
    backgroundSelected: '#3A1820',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    /** iOS `UIFontDescriptorSystemDesignDefault` */
    sans: 'system-ui',
    /** iOS `UIFontDescriptorSystemDesignSerif` */
    serif: 'ui-serif',
    /** iOS `UIFontDescriptorSystemDesignRounded` */
    rounded: 'ui-rounded',
    /** iOS `UIFontDescriptorSystemDesignMonospaced` */
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
