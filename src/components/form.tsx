import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { useTheme } from '@/hooks/use-theme';

/** Small shared building blocks for the IOU, review, settings and compete screens. */

export function Field(props: TextInputProps) {
  const t = useTheme();
  return (
    <TextInput
      placeholderTextColor={t.muted}
      {...props}
      style={[styles.field, { color: t.text, borderColor: t.border, backgroundColor: t.surface }, props.style]}
    />
  );
}

type ButtonProps = {
  label: string;
  onPress: () => void;
  kind?: 'primary' | 'secondary' | 'good' | 'bad';
  disabled?: boolean;
  style?: ViewStyle;
  small?: boolean;
};

export function Button({ label, onPress, kind = 'secondary', disabled, style, small }: ButtonProps) {
  const t = useTheme();
  const bg = { primary: t.text, secondary: t.surface, good: t.emerald, bad: t.coral }[kind];
  const fg = kind === 'secondary' ? t.text : kind === 'primary' ? t.canvas : '#FFFFFF';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        small && styles.small,
        { backgroundColor: bg, borderColor: t.border, opacity: disabled ? 0.45 : pressed ? 0.75 : 1 },
        style,
      ]}
    >
      <Text style={[styles.buttonText, small && { fontSize: 13 }, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  return <View style={[styles.card, { backgroundColor: t.surface, borderColor: t.border }, style]}>{children}</View>;
}

export function SectionLabel({ children }: { children: ReactNode }) {
  const t = useTheme();
  return <Text style={[styles.section, { color: t.muted }]}>{children}</Text>;
}

/** Header row for pushed screens: a Back link and a title. */
export function ScreenHeader({ title, onBack, right }: { title: string; onBack: () => void; right?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={styles.header}>
      <Pressable onPress={onBack} hitSlop={12} accessibilityRole="button" accessibilityLabel="Back">
        <Text style={{ color: t.muted, fontSize: 15 }}>‹ Back</Text>
      </Pressable>
      <Text style={[styles.title, { color: t.text }]} numberOfLines={1}>{title}</Text>
      <View style={{ minWidth: 48, alignItems: 'flex-end' }}>{right}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  field: {
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15,
  },
  button: {
    borderRadius: 12, paddingVertical: 12, paddingHorizontal: 16, alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  small: { paddingVertical: 8, paddingHorizontal: 12, borderRadius: 10 },
  buttonText: { fontSize: 15, fontWeight: '600' },
  card: { borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 14 },
  section: { fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 6 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  title: { flex: 1, fontSize: 18, fontWeight: '700', textAlign: 'center' },
});
