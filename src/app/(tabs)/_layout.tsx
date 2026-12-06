import { ColorValue, Pressable, StyleSheet, Text, View } from 'react-native';
import { router, Tabs } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/hooks/use-theme';

const TAB_BAR_HEIGHT = 56;

function TabGlyph({ glyph, color }: { glyph: string; color: ColorValue }) {
  return <Text style={{ color, fontSize: 18 }}>{glyph}</Text>;
}

export default function TabsLayout() {
  const t = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <View style={{ flex: 1 }}>
      <Tabs
        screenOptions={{
          headerShown: false,
          tabBarActiveTintColor: t.text,
          tabBarInactiveTintColor: t.muted,
          tabBarStyle: {
            backgroundColor: t.surface,
            borderTopColor: t.border,
            height: TAB_BAR_HEIGHT + insets.bottom,
          },
          sceneStyle: { backgroundColor: t.canvas },
        }}
      >
        <Tabs.Screen
          name="index"
          options={{ title: 'Sheet', tabBarIcon: ({ color }) => <TabGlyph glyph="▦" color={color} /> }}
        />
        <Tabs.Screen
          name="ious"
          options={{ title: 'IOUs', tabBarIcon: ({ color }) => <TabGlyph glyph="⇄" color={color} /> }}
        />
        <Tabs.Screen
          name="compete"
          options={{ title: 'Compete', tabBarIcon: ({ color }) => <TabGlyph glyph="◔" color={color} /> }}
        />
      </Tabs>

      {/* Global + button, floats above the tab bar on every tab */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Log a transaction"
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          router.push('/log-modal');
        }}
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: t.text, bottom: TAB_BAR_HEIGHT + insets.bottom + 16, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        <Text style={[styles.fabText, { color: t.canvas }]}>+</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 6,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
  },
  fabText: { fontSize: 32, fontWeight: '400', marginTop: -2 },
});
