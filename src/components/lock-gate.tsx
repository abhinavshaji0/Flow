import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useSQLiteContext } from 'expo-sqlite';

import { Button } from '@/components/form';
import { getSetting } from '@/db/queries/settings';
import { shouldRelock } from '@/lib/lock';
import { useTheme } from '@/hooks/use-theme';

type State = 'checking' | 'locked' | 'open';

/**
 * Covers the app with an opaque lock screen on cold start and after 60 s in
 * the background, until fingerprint/face or the phone's screen lock passes.
 * Screens stay mounted underneath (navigation is kept); FLAG_SECURE keeps them
 * out of screenshots and the recent-apps preview.
 * A phone with no screen lock at all can't be locked: the app opens.
 */
export function LockGate({ children }: { children: ReactNode }) {
  const db = useSQLiteContext();
  const t = useTheme();
  const [state, setState] = useState<State>(Platform.OS === 'web' ? 'open' : 'checking');
  const [message, setMessage] = useState<string | null>(null);
  const backgroundedAt = useRef<number | null>(null);
  const enabled = useRef(true);
  const prompting = useRef(false);

  const unlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    try {
      const level = await LocalAuthentication.getEnrolledLevelAsync();
      if (level === LocalAuthentication.SecurityLevel.NONE) {
        setState('open'); // nothing to check against
        return;
      }
      const r = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock Flow',
        disableDeviceFallback: false,
      });
      if (r.success) {
        setMessage(null);
        setState('open');
      } else if (r.error !== 'user_cancel' && r.error !== 'system_cancel' && r.error !== 'app_cancel') {
        setMessage('Could not verify. Try again.');
      }
    } catch {
      setMessage('Could not verify. Try again.');
    } finally {
      prompting.current = false;
    }
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    getSetting(db, 'appLock').then((v) => {
      if (!alive) return;
      enabled.current = v === '1';
      if (enabled.current) {
        setState('locked');
        unlock();
      } else {
        setState('open');
      }
    }).catch(() => setState('locked'));
    const sub = AppState.addEventListener('change', async (s) => {
      if (s === 'background') {
        backgroundedAt.current = Date.now();
        enabled.current = (await getSetting(db, 'appLock').catch(() => '1')) === '1';
      } else if (s === 'active') {
        if (shouldRelock(enabled.current, backgroundedAt.current, Date.now())) {
          setState('locked');
          unlock();
        }
        backgroundedAt.current = null;
      }
    });
    return () => {
      alive = false;
      sub.remove();
    };
  }, [db, unlock]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {state !== 'open' && (
        <View style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: t.canvas }]} accessibilityViewIsModal>
          {state === 'locked' && (
            <>
              <Text style={[styles.title, { color: t.text }]}>Flow is locked</Text>
              {message && <Text style={{ color: t.coral, marginBottom: 12 }}>{message}</Text>}
              <Button label="Unlock" kind="primary" onPress={unlock} style={{ minWidth: 180 }} />
            </>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { alignItems: 'center', justifyContent: 'center', padding: 32, zIndex: 1000, elevation: 1000 },
  title: { fontSize: 20, fontWeight: '700', marginBottom: 16 },
});
