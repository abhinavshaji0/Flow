import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme } from 'react-native';

import { AnimatedSplashOverlay } from '@/components/animated-icon';
import { AppBoot } from '@/components/app-boot';
import { LockGate } from '@/components/lock-gate';
import { DATABASE_NAME } from '@/db/database';
import { openAppDb } from '@/db/open';
import { useTheme } from '@/hooks/use-theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const t = useTheme();
  return (
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={openAppDb}>
      <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
        <StatusBar style="auto" />
        <AppBoot />
        <LockGate>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.canvas } }}>
            <Stack.Screen name="(tabs)" />
            <Stack.Screen
              name="log-modal"
              options={{
                presentation: 'transparentModal',
                animation: 'slide_from_bottom',
                contentStyle: { backgroundColor: 'transparent' },
              }}
            />
          </Stack>
        </LockGate>
        <AnimatedSplashOverlay />
      </ThemeProvider>
    </SQLiteProvider>
  );
}
