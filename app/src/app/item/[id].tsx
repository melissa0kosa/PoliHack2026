import { Stack, router, useLocalSearchParams } from 'expo-router';
import { Alert, StyleSheet } from 'react-native';

import { ItemForm } from '@/components/item-form';
import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Spacing } from '@/constants/theme';
import { useItems } from '@/lib/items-store';

/** Add (`/item/new`, `?leftover=1` for a leftover) or edit (`/item/<id>`) a fridge item. */
export default function ItemScreen() {
  const { id, leftover } = useLocalSearchParams<{ id: string; leftover?: string }>();
  const { items, status, add, update, remove } = useItems();
  const isNew = id === 'new';
  const item = isNew ? undefined : items.find((i) => i.id === id);
  const isLeftover = isNew ? leftover === '1' : !!item?.is_leftover;
  const title = isNew ? (isLeftover ? 'Add leftover' : 'Add product') : 'Edit';
  const close = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/index'));

  if (!isNew && !item) {
    return (
      <ThemedView style={styles.missing}>
        <Stack.Screen options={{ title }} />
        <ThemedText themeColor="textSecondary">
          {status === 'loading' ? 'Loading…' : 'This item is no longer in your fridge.'}
        </ThemedText>
      </ThemedView>
    );
  }

  const confirmDelete = () =>
    item &&
    Alert.alert('Delete item?', `${item.name} will be removed without counting as eaten or wasted.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          remove(item.id).then(close, (e: unknown) =>
            Alert.alert('Could not delete', e instanceof Error ? e.message : 'Please try again.'),
          ),
      },
    ]);

  return (
    <ThemedView style={styles.container}>
      <Stack.Screen options={{ title }} />
      <ItemForm
        // Remount if the route switches to another item.
        key={item?.id ?? `new-${isLeftover}`}
        item={item}
        leftover={isLeftover}
        onCreate={add}
        onUpdate={(patch) => update(item!.id, patch)}
        onSetStatus={(next) => update(item!.id, { status: next })}
        onDelete={confirmDelete}
        onDone={close}
      />
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: Spacing.four },
});
