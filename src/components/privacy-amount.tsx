import { Text, TextProps } from 'react-native';
import { formatPaise, formatPaiseCompact, FormatPaiseOptions } from '@/lib/money';
import { useAppStore } from '@/store/use-app-store';
import { tabular } from '@/hooks/use-theme';

type Props = TextProps & {
  paise: number;
  compact?: boolean;
  /** Defaults to dropping ".00" on whole rupees. */
  format?: FormatPaiseOptions;
};

/**
 * Blur-aware currency text. GUESS: "blur" is a mask (₹ ••••) rather than a real
 * Gaussian blur, because a mask can't be read off a screenshot and costs nothing.
 */
export function PrivacyAmount({ paise, compact, format, style, ...rest }: Props) {
  const privacyMode = useAppStore((s) => s.privacyMode);
  const text = privacyMode
    ? '₹ ••••'
    : compact
      ? formatPaiseCompact(paise)
      : formatPaise(paise, { dropZeroPaise: true, ...format });
  return (
    <Text {...rest} style={[tabular, style]} accessibilityLabel={privacyMode ? 'Amount hidden' : text}>
      {text}
    </Text>
  );
}
