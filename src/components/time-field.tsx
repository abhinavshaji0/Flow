import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { normaliseTime, TimeChoice, timeLabel } from '@/lib/log-date';
import { useTheme } from '@/hooks/use-theme';

const pad = (n: number) => String(n).padStart(2, '0');
const nowHm = () => {
  const d = new Date();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

/**
 * Time of an entry: Now (default), No time, or a time you set.
 * Tap to open; hour and minute steppers, or type HH:MM.
 */
export function TimeField({ value, onChange }: { value: TimeChoice; onChange: (t: TimeChoice) => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const label = value === 'now' ? 'Now' : value === 'none' ? 'No time' : timeLabel(value);
  const current = value === 'now' || value === 'none' ? nowHm() : value;
  const [h, m] = current.split(':').map(Number);

  const step = (dh: number, dm: number) => {
    let mins = (h * 60 + m + dh * 60 + dm) % 1440;
    if (mins < 0) mins += 1440;
    onChange(`${pad(Math.floor(mins / 60))}:${pad(mins % 60)}`);
  };

  return (
    <View style={open ? { width: '100%' } : undefined}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={`Time: ${label}. Tap to change`}
        style={[styles.pill, { borderColor: value === 'now' ? t.border : t.text, backgroundColor: t.canvas }]}
      >
        <Text style={{ color: t.text, fontSize: 13, fontWeight: '600' }}>🕒 {label}</Text>
      </Pressable>
      {open && (
        <View style={[styles.panel, { borderColor: t.border, backgroundColor: t.canvas }]}>
          <View style={styles.row}>
            {(['now', 'none'] as const).map((k) => (
              <Pressable
                key={k}
                onPress={() => { onChange(k); setOpen(false); }}
                style={[styles.chip, { borderColor: value === k ? t.text : t.border, backgroundColor: t.surface }]}
              >
                <Text style={{ color: t.text, fontSize: 13 }}>{k === 'now' ? 'Now' : 'No time'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={styles.row}>
            <Stepper label={pad(h)} onMinus={() => step(-1, 0)} onPlus={() => step(1, 0)} />
            <Text style={{ color: t.text, fontSize: 18, fontWeight: '600' }}>:</Text>
            <Stepper label={pad(m)} onMinus={() => step(0, -5)} onPlus={() => step(0, 5)} />
            <TextInput
              value={typed}
              onChangeText={setTyped}
              onSubmitEditing={() => {
                const v = normaliseTime(typed);
                if (v) { onChange(v); setTyped(''); setOpen(false); }
              }}
              placeholder="or type 13:45"
              placeholderTextColor={t.muted}
              keyboardType="numbers-and-punctuation"
              maxLength={5}
              returnKeyType="done"
              style={[styles.input, { color: t.text, borderColor: t.border, backgroundColor: t.surface }]}
            />
          </View>
        </View>
      )}
    </View>
  );
}

function Stepper({ label, onMinus, onPlus }: { label: string; onMinus: () => void; onPlus: () => void }) {
  const t = useTheme();
  return (
    <View style={[styles.stepper, { borderColor: t.border, backgroundColor: t.surface }]}>
      <Pressable onPress={onMinus} hitSlop={6} style={styles.stepBtn} accessibilityLabel="Earlier">
        <Text style={{ color: t.text, fontSize: 16 }}>−</Text>
      </Pressable>
      <Text style={{ color: t.text, fontSize: 16, fontWeight: '600', minWidth: 24, textAlign: 'center' }}>{label}</Text>
      <Pressable onPress={onPlus} hitSlop={6} style={styles.stepBtn} accessibilityLabel="Later">
        <Text style={{ color: t.text, fontSize: 16 }}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 999,
    paddingHorizontal: 12, paddingVertical: 5,
  },
  panel: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 8, marginTop: 6, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  chip: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10 },
  stepBtn: { paddingHorizontal: 10, paddingVertical: 6 },
  input: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5, fontSize: 13, width: 110 },
});
