import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Accent, BottomTabInset, ExpiryColors, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { daysUntil, expiryState, sortByExpiry, today as todayISO } from '@/lib/expiry';
import type { Item, ItemStatus } from '@/lib/items';
import { useItems } from '@/lib/items-store';

import { AddMenu, type AddChoice } from './add-menu';
import { ItemRow } from './item-row';
import { ThemedText } from './themed-text';
import { ThemedView } from './themed-view';

const UNDO_MS = 5000;

type Props = {
  /** Open the add/edit screen: an item id, or a new item (leftover or not). */
  onOpenItem: (target: { id: string } | { leftover: boolean }) => void;
  onScanReceipt: () => void;
};

type Undo = { item: Item; status: ItemStatus };

/** The Fridge tab: active items sorted by expiry, swipe to consume/waste, + to add. */
export function FridgeList({ onOpenItem, onScanReceipt }: Props) {
  const theme = useTheme();
  const { status, items, error, refreshing, refresh, update } = useItems();
  const [menuOpen, setMenuOpen] = useState(false);
  const [undo, setUndo] = useState<Undo | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const today = todayISO();

  const sorted = useMemo(() => sortByExpiry(items), [items]);
  const counts = useMemo(() => {
    const c = { expired: 0, soon: 0 };
    for (const i of items) {
      const s = expiryState(daysUntil(i.expiry_date, today));
      if (s === 'expired' || s === 'soon') c[s]++;
    }
    return c;
  }, [items, today]);

  useEffect(() => () => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
  }, []);

  const showUndo = (next: Undo | null) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(next);
    if (next) undoTimer.current = setTimeout(() => setUndo(null), UNDO_MS);
  };

  const setItemStatus = async (item: Item, next: ItemStatus) => {
    try {
      await update(item.id, { status: next });
      showUndo({ item, status: next });
      return true;
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : 'Please try again.');
      return false;
    }
  };

  const undoLast = async () => {
    if (!undo) return;
    showUndo(null);
    try {
      await update(undo.item.id, { status: 'active' });
    } catch (e) {
      Alert.alert('Could not undo', e instanceof Error ? e.message : 'Please try again.');
    }
  };

  const choose = (choice: AddChoice) => {
    if (choice === 'scan') onScanReceipt();
    else onOpenItem({ leftover: choice === 'leftover' });
  };

  const summary =
    items.length === 0
      ? null
      : [
          `${items.length} item${items.length === 1 ? '' : 's'}`,
          counts.expired ? `${counts.expired} expired` : null,
          counts.soon ? `${counts.soon} expiring soon` : null,
        ]
          .filter(Boolean)
          .join('  ·  ');

  let body;
  if (status === 'loading') {
    body = <ActivityIndicator style={styles.center} accessibilityLabel="Loading your fridge" />;
  } else if (status === 'error') {
    body = (
      <View style={styles.center}>
        <ThemedText style={styles.centerText}>Could not load your fridge</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          {error}
        </ThemedText>
        <Button label="Try again" onPress={refresh} />
      </View>
    );
  } else {
    body = (
      <FlatList
        data={sorted}
        keyExtractor={(i) => i.id}
        renderItem={({ item }) => (
          <ItemRow
            item={item}
            today={today}
            onPress={(i) => onOpenItem({ id: i.id })}
            onConsume={(i) => setItemStatus(i, 'consumed')}
            onWaste={(i) => setItemStatus(i, 'wasted')}
          />
        )}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.backgroundElement }]} />
        )}
        refreshControl={<RefreshControl refreshing={refreshing && status === 'ready'} onRefresh={refresh} />}
        contentContainerStyle={sorted.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <View style={styles.center}>
            <ThemedText style={styles.bigEmoji}>🧊</ThemedText>
            <ThemedText style={styles.centerText}>Your fridge is empty</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
              Scan your first receipt to fill it.
            </ThemedText>
            <Button label="Scan your first receipt" onPress={onScanReceipt} />
          </View>
        }
      />
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="subtitle">My fridge</ThemedText>
          {summary && (
            <ThemedText type="small" themeColor="textSecondary">
              {summary}
            </ThemedText>
          )}
          {status === 'ready' && error && (
            <ThemedText type="small" style={{ color: ExpiryColors.expired.fg }}>
              Could not refresh: {error}
            </ThemedText>
          )}
        </View>
        {body}
      </SafeAreaView>

      {undo && (
        <View style={[styles.undo, { backgroundColor: theme.text }]} testID="undo-bar">
          <ThemedText type="small" style={[styles.undoText, { color: theme.background }]} numberOfLines={1}>
            {undo.item.name} marked as {undo.status === 'consumed' ? 'eaten' : 'wasted'}
          </ThemedText>
          <Pressable onPress={undoLast} accessibilityRole="button" hitSlop={12}>
            <ThemedText type="smallBold" style={{ color: Accent }}>
              Undo
            </ThemedText>
          </Pressable>
        </View>
      )}

      <Pressable
        onPress={() => setMenuOpen(true)}
        accessibilityRole="button"
        accessibilityLabel="Add to fridge"
        style={({ pressed }) => [styles.fab, { opacity: pressed ? 0.8 : 1 }]}>
        <ThemedText style={styles.fabText}>+</ThemedText>
      </Pressable>

      <AddMenu visible={menuOpen} onClose={() => setMenuOpen(false)} onChoose={choose} />
    </ThemedView>
  );
}

function Button({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.button, { opacity: pressed ? 0.8 : 1 }]}>
      <ThemedText type="smallBold" style={styles.buttonText}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const FAB_SIZE = 60;

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.half },
  listContent: { paddingLeft: Spacing.three, paddingBottom: BottomTabInset + FAB_SIZE + Spacing.five },
  emptyContainer: { flexGrow: 1, paddingBottom: BottomTabInset },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.five + Spacing.three },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    gap: Spacing.two,
    padding: Spacing.four,
  },
  centerText: { textAlign: 'center' },
  bigEmoji: { fontSize: 56, lineHeight: 64 },
  button: {
    marginTop: Spacing.three,
    backgroundColor: Accent,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: 999,
  },
  buttonText: { color: '#ffffff' },
  fab: {
    position: 'absolute',
    right: Spacing.four,
    bottom: BottomTabInset + Spacing.four,
    width: FAB_SIZE,
    height: FAB_SIZE,
    borderRadius: FAB_SIZE / 2,
    backgroundColor: Accent,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: { color: '#ffffff', fontSize: 34, lineHeight: 38, fontWeight: 400 },
  undo: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three + FAB_SIZE + Spacing.three,
    bottom: BottomTabInset + Spacing.four + (FAB_SIZE - 44) / 2,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  undoText: { flex: 1 },
});
