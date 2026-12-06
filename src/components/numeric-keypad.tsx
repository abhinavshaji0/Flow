import { Pressable, StyleSheet, Text, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { KeypadKey } from '@/lib/keypad';
import { useTheme, tabular } from '@/hooks/use-theme';

const ROWS: KeypadKey[][] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['.', '0', 'back'],
];

export function NumericKeypad({ onKey, onClear }: { onKey: (k: KeypadKey) => void; onClear?: () => void }) {
  const t = useTheme();
  return (
    <View style={styles.grid}>
      {ROWS.map((row, i) => (
        <View key={i} style={styles.row}>
          {row.map((k) => (
            <Pressable
              key={k}
              accessibilityRole="button"
              accessibilityLabel={k === 'back' ? 'Delete' : k === '.' ? 'Decimal point' : k}
              onPress={() => {
                Haptics.selectionAsync();
                onKey(k);
              }}
              onLongPress={k === 'back' ? onClear : undefined}
              style={({ pressed }) => [styles.key, { backgroundColor: pressed ? t.pressed : 'transparent' }]}
            >
              <Text style={[styles.keyText, tabular, { color: t.text }]}>{k === 'back' ? '⌫' : k}</Text>
            </Pressable>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: 4 },
  row: { flexDirection: 'row', gap: 4 },
  key: { flex: 1, height: 58, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  keyText: { fontSize: 26, fontWeight: '500' },
});
