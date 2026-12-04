import { useCallback } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, BottomTabInset, MaxContentWidth, Spacing } from '@/constants/theme';
import { today as todayISO } from '@/lib/expiry';
import { makeProductKey } from '@/lib/items';
import { useItems } from '@/lib/items-store';
import type { Recipe, RecipeService } from '@/lib/recipes';
import type { ShoppingRepo } from '@/lib/shopping';
import { useRecipes } from '@/lib/use-recipes';
import { notifyShoppingListChanged, useShoppingRepo } from '@/lib/use-shopping';

import { RecipeCard } from './recipe-card';

type Props = { service?: RecipeService; shoppingRepo?: ShoppingRepo };

/** Adds a recipe's missing ingredients to the shopping list, skipping ones already on it. */
export async function addMissingToList(repo: ShoppingRepo, recipe: Recipe): Promise<number> {
  const onList = new Set((await repo.listEntries()).filter((e) => !e.checked).map((e) => e.product_key));
  let added = 0;
  for (const name of recipe.ingredientsMissing) {
    const key = makeProductKey(name);
    if (!key || onList.has(key)) continue;
    await repo.addEntry({ name, category: 'other', reason: 'manual' });
    onList.add(key);
    added++;
  }
  return added;
}

/** The Recipes tab (issue #10): zero-waste recipes for what is about to expire. */
export function RecipesList({ service, shoppingRepo }: Props) {
  const { status: itemsStatus, items } = useItems();
  const recipesState = useRecipes(service);
  const { status, recipes, error, stale, demo, refresh } = recipesState;
  const repo = useShoppingRepo(shoppingRepo);
  const today = todayISO();

  const onAddMissing = useCallback(
    async (recipe: Recipe) => {
      if (!repo) throw new Error('Still connecting');
      const added = await addMissingToList(repo, recipe);
      notifyShoppingListChanged();
      return added;
    },
    [repo],
  );

  const noFood = itemsStatus === 'ready' && items.length === 0;

  let body;
  if (status === 'loading' && recipes.length === 0) {
    body = (
      <View style={styles.center}>
        <ActivityIndicator accessibilityLabel="Finding recipes" />
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          Finding recipes that use what is about to expire…
        </ThemedText>
      </View>
    );
  } else if (status === 'error' && recipes.length === 0) {
    body = (
      <View style={styles.center}>
        <ThemedText style={styles.centerText}>
          {error?.kind === 'busy' ? 'The recipe AI is busy' : 'No recipes this time'}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          {error?.message}
        </ThemedText>
        <Button label="Try again" onPress={refresh} />
      </View>
    );
  } else if (noFood && recipes.length === 0) {
    body = (
      <View style={styles.center}>
        <ThemedText style={styles.bigEmoji}>🍳</ThemedText>
        <ThemedText style={styles.centerText}>No recipes yet</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          Add food to your fridge to get recipes that use it up.
        </ThemedText>
      </View>
    );
  } else if (status === 'ready' && recipes.length === 0) {
    body = (
      <View style={styles.center}>
        <ThemedText style={styles.centerText}>No recipes this time</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          The AI could not find a recipe with what you have.
        </ThemedText>
        <Button label="Try again" onPress={refresh} />
      </View>
    );
  } else if (recipes.length === 0) {
    body = <ActivityIndicator style={styles.center} accessibilityLabel="Loading your fridge" />;
  } else {
    body = (
      <FlatList
        data={recipes}
        keyExtractor={(r, i) => `${i}-${r.title}`}
        renderItem={({ item, index }) => (
          <RecipeCard recipe={item} index={index} items={items} today={today} onAddMissing={onAddMissing} />
        )}
        ItemSeparatorComponent={() => <View style={styles.gap} />}
        refreshControl={<RefreshControl refreshing={status === 'loading'} onRefresh={refresh} />}
        contentContainerStyle={styles.listContent}
      />
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Recipes</ThemedText>
          <ThemedText type="small" themeColor="textSecondary">
            {demo ? 'Sample recipes (demo mode)' : 'Use up what expires first'}
          </ThemedText>
          {recipes.length > 0 && status === 'error' && error && (
            <ThemedText type="small" themeColor="textSecondary">
              {error.message}
            </ThemedText>
          )}
          {stale && status !== 'loading' && (
            <Pressable onPress={refresh} accessibilityRole="button" style={styles.stale}>
              <ThemedText type="small" themeColor="textSecondary">
                Your fridge changed.{' '}
              </ThemedText>
              <ThemedText type="smallBold" style={{ color: Accent }}>
                Get new recipes
              </ThemedText>
            </Pressable>
          )}
        </View>
        {body}
      </SafeAreaView>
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.half },
  stale: { flexDirection: 'row', flexWrap: 'wrap', marginTop: Spacing.one },
  listContent: { paddingHorizontal: Spacing.three, paddingBottom: BottomTabInset + Spacing.five },
  gap: { height: Spacing.three },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.two, padding: Spacing.four },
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
});
