import { useEffect, useState } from 'react';
import { AppState, Platform, Text } from 'react-native';
import { Button, Card } from '@/components/form';
import { useAppStore } from '@/store/use-app-store';
import { useTheme } from '@/hooks/use-theme';
import { isPermissionGranted, openNotificationSettings } from '../../modules/upi-listener';

/**
 * Shown when UPI auto-drafts can't work. On the Sheet only after access was on
 * and then got revoked; on the review screen (alwaysWhenOff) whenever it is off.
 */
export function UpiAccessBanner({ alwaysWhenOff = false }: { alwaysWhenOff?: boolean }) {
  const t = useTheme();
  const lost = useAppStore((s) => s.upiAccessLost);
  const [off, setOff] = useState(false);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const check = () => {
      try {
        setOff(!isPermissionGranted());
      } catch {
        setOff(true);
      }
    };
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    return () => sub.remove();
  }, []);

  if (Platform.OS !== 'android' || !off || !(alwaysWhenOff || lost)) return null;
  return (
    <Card style={{ gap: 8, borderColor: t.coral }}>
      <Text style={{ color: t.text, fontWeight: '600' }}>
        {lost ? 'UPI auto-drafts stopped' : 'UPI auto-drafts are off'}
      </Text>
      <Text style={{ color: t.muted, fontSize: 13 }}>
        {lost
          ? 'Notification access for "Flow UPI Auto-Draft" was turned off, so new UPI payments are not captured. Nothing already saved is lost.'
          : 'Turn on notification access for "Flow UPI Auto-Draft" to get a draft for each UPI payment.'}
      </Text>
      <Button small label="Open notification access" onPress={() => { try { openNotificationSettings(); } catch {} }} />
    </Card>
  );
}
