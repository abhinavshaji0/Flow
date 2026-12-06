import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { dayKey } from '@/lib/compete';
import { dayLabel, monthGrid, parseDayKey } from '@/lib/log-date';
import { useTheme } from '@/hooks/use-theme';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

/**
 * The date an entry is for. Shows "Today"; tap to open a small month calendar.
 * Pure JS (no native date picker), so it works in every build. Future days are off.
 */
export function DateField({ value, onChange }: { value: string; onChange: (day: string) => void }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const picked = parseDayKey(value);
  const [view, setView] = useState({ y: picked.getFullYear(), m: picked.getMonth() });
  const today = dayKey(new Date());
  const now = new Date();
  const atCurrentMonth = view.y === now.getFullYear() && view.m === now.getMonth();

  const shift = (n: number) =>
    setView((v) => {
      const d = new Date(v.y, v.m + n, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });

  return (
    <View style={open ? { width: '100%' } : undefined}>
      <Pressable
        onPress={() => {
          setView({ y: picked.getFullYear(), m: picked.getMonth() });
          setOpen((o) => !o);
        }}
        accessibilityRole="button"
        accessibilityLabel={`Date: ${dayLabel(value)}. Tap to change`}
        style={[styles.pill, { borderColor: value === today ? t.border : t.text, backgroundColor: t.canvas }]}
      >
        <Text style={{ color: t.text, fontSize: 13, fontWeight: '600' }}>📅 {dayLabel(value)}</Text>
        {value !== today && (
          <Pressable hitSlop={10} onPress={() => { onChange(today); setOpen(false); }} accessibilityLabel="Back to today">
            <Text style={{ color: t.muted, fontSize: 13 }}>  ✕</Text>
          </Pressable>
        )}
      </Pressable>

      {open && (
        <View style={[styles.cal, { borderColor: t.border, backgroundColor: t.canvas }]}>
          <View style={styles.calHead}>
            <Pressable hitSlop={12} onPress={() => shift(-1)} accessibilityLabel="Previous month">
              <Text style={{ color: t.text, fontSize: 18 }}>‹</Text>
            </Pressable>
            <Text style={{ color: t.text, fontWeight: '600' }}>{MONTHS[view.m]} {view.y}</Text>
            <Pressable hitSlop={12} onPress={() => !atCurrentMonth && shift(1)} disabled={atCurrentMonth} accessibilityLabel="Next month">
              <Text style={{ color: atCurrentMonth ? t.border : t.text, fontSize: 18 }}>›</Text>
            </Pressable>
          </View>
          <View style={styles.week}>
            {WEEKDAYS.map((d, i) => (
              <Text key={i} style={[styles.cell, { color: t.muted, fontSize: 11 }]}>{d}</Text>
            ))}
          </View>
          {monthGrid(view.y, view.m).map((week, wi) => (
            <View key={wi} style={styles.week}>
              {week.map((day, di) => {
                if (!day) return <View key={di} style={styles.cell} />;
                const future = day > today;
                const on = day === value;
                return (
                  <Pressable
                    key={di}
                    disabled={future}
                    onPress={() => { onChange(day); setOpen(false); }}
                    style={[styles.cell, styles.day, on && { backgroundColor: t.text }]}
                    accessibilityLabel={day}
                  >
                    <Text style={{ color: on ? t.canvas : future ? t.border : t.text, fontSize: 13, fontWeight: day === today ? '700' : '400' }}>
                      {Number(day.slice(8))}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  pill: {
    alignSelf: 'center', flexDirection: 'row', alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5,
  },
  cal: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 12, padding: 8, marginTop: 6 },
  calHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 8, paddingBottom: 4 },
  week: { flexDirection: 'row' },
  cell: { flex: 1, height: 30, textAlign: 'center', textAlignVertical: 'center', alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: 15 },
});
