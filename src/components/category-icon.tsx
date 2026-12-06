import {
  Briefcase, Bus, CalendarClock, ChartCandlestick, ChartLine, Circle, CirclePlus, Clapperboard,
  Coffee, Coins, CreditCard, Fuel, Gift, HandCoins, HeartPulse, House, KeyRound, Landmark, Laptop,
  LifeBuoy, LucideIcon, Percent, Plane, Repeat, Shield, ShoppingBag, ShoppingCart, Sparkles,
  Tag, TrendingUp, Utensils, Wifi, Zap,
} from 'lucide-react-native';

// Explicit map of the seeded icon names (src/db/seed.ts) so we don't bundle all of lucide.
// Add a line here when a new category uses a new icon.
const ICONS: Record<string, LucideIcon> = {
  utensils: Utensils, 'shopping-cart': ShoppingCart, coffee: Coffee, bus: Bus, fuel: Fuel,
  'shopping-bag': ShoppingBag, clapperboard: Clapperboard, 'heart-pulse': HeartPulse,
  sparkles: Sparkles, gift: Gift, plane: Plane, house: House, zap: Zap, wifi: Wifi,
  repeat: Repeat, shield: Shield, briefcase: Briefcase, laptop: Laptop, 'trending-up': TrendingUp,
  percent: Percent, 'key-round': KeyRound, 'circle-plus': CirclePlus, 'chart-line': ChartLine,
  'chart-candlestick': ChartCandlestick, coins: Coins, 'life-buoy': LifeBuoy, landmark: Landmark,
  'calendar-clock': CalendarClock, 'credit-card': CreditCard, 'hand-coins': HandCoins, tag: Tag,
};

export function CategoryIcon({ name, color, size = 18 }: { name: string | null; color: string; size?: number }) {
  const Icon = (name && ICONS[name]) || Circle;
  return <Icon color={color} size={size} strokeWidth={1.75} />;
}
