import { useRef } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import ReanimatedSwipeable, {
  SwipeDirection,
  type SwipeableMethods,
} from 'react-native-gesture-handler/ReanimatedSwipeable';

import { ExpiryColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryInfo } from '@/lib/categories';
import { daysUntil, expiryLabel, expiryState } from '@/lib/expiry';
import type { Item } from '@/lib/items';

import { ThemedText } from './themed-text';

type Props = {
  item: Item;
  today: string;
  onPress: (item: Item) => void;
  /** Resolve true if the change was saved; on false the row slides back. */
  onConsume: (item: Item) => Promise<boolean>;
  onWaste: (item: Item) => Promise<boolean>;
};

export function formatQuantity(item: Pick<Item, 'quantity' | 'unit'>): string {
  const qty = Number.isInteger(item.quantity) ? String(item.quantity) : String(+item.quantity.toFixed(2));
  return item.unit ? `${qty} ${item.unit}` : `× ${qty}`;
}

/** One fridge item. Swipe right = eaten, swipe left = thrown away, tap = edit. */
export function ItemRow({ item, today, onPress, onConsume, onWaste }: Props) {
  const theme = useTheme();
  const swipeable = useRef<SwipeableMethods>(null);
  const days = daysUntil(item.expiry_date, today);
  const state = expiryState(days);
  const colors = ExpiryColors[state];
  const info = categoryInfo(item.category);

  const run = async (action: (item: Item) => Promise<boolean>) => {
    const saved = await action(item);
    if (!saved) swipeable.current?.close();
  };

  return (
    <ReanimatedSwipeable
      ref={swipeable}
      friction={1.5}
      leftThreshold={80}
      rightThreshold={80}
      overshootLeft={false}
      overshootRight={false}
      renderLeftActions={() => (
        <View style={[styles.action, styles.actionLeft, { backgroundColor: ExpiryColors.ok.fg }]}>
          <ThemedText type="smallBold" style={styles.actionText}>
            ✓ Eaten
          </ThemedText>
        </View>
      )}
      renderRightActions={() => (
        <View style={[styles.action, styles.actionRight, { backgroundColor: ExpiryColors.expired.fg }]}>
          <ThemedText type="smallBold" style={styles.actionText}>
            Wasted 🗑
          </ThemedText>
        </View>
      )}
      onSwipeableOpen={(direction) => run(direction === SwipeDirection.RIGHT ? onConsume : onWaste)}>
      <Pressable
        testID={`item-${item.id}`}
        onPress={() => onPress(item)}
        accessibilityRole="button"
        accessibilityLabel={`${item.name}, ${formatQuantity(item)}, ${expiryLabel(days)}`}
        accessibilityHint="Swipe right if eaten, left if thrown away"
        accessibilityActions={[
          { name: 'activate', label: 'Edit' },
          { name: 'consume', label: 'Mark as eaten' },
          { name: 'waste', label: 'Mark as wasted' },
        ]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'consume') run(onConsume);
          else if (e.nativeEvent.actionName === 'waste') run(onWaste);
          else onPress(item);
        }}
        style={({ pressed }) => [
          styles.row,
          { backgroundColor: pressed ? theme.backgroundSelected : theme.background },
        ]}>
        <View style={[styles.stateBar, { backgroundColor: colors.fg }]} />
        <ThemedText style={styles.emoji}>{info.emoji}</ThemedText>
        <View style={styles.main}>
          <ThemedText numberOfLines={1}>{item.name}</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {formatQuantity(item)}
            {item.is_leftover ? '  ·  Leftover' : ''}
          </ThemedText>
        </View>
        <View style={[styles.pill, { backgroundColor: colors.bg }]}>
          <ThemedText type="smallBold" style={{ color: colors.fg }}>
            {expiryLabel(days)}
          </ThemedText>
        </View>
      </Pressable>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingRight: Spacing.three,
  },
  stateBar: { width: 4, alignSelf: 'stretch', borderRadius: 2 },
  emoji: { fontSize: 26, lineHeight: 32 },
  main: { flex: 1, gap: Spacing.half },
  pill: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, borderRadius: 999 },
  action: { flex: 1, justifyContent: 'center', paddingHorizontal: Spacing.four },
  actionLeft: { alignItems: 'flex-start' },
  actionRight: { alignItems: 'flex-end' },
  actionText: { color: '#ffffff' },
});
