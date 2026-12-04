import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, ExpiryColors, Spacing } from '@/constants/theme';
import { daysUntil, expiryLabel } from '@/lib/expiry';
import type { Item } from '@/lib/items';
import { findItemFor, type Recipe } from '@/lib/recipes';

type Props = {
  recipe: Recipe;
  index: number;
  items: Item[];
  today: string;
  /** Adds the missing ingredients to the shopping list; resolves to how many were added. */
  onAddMissing: (recipe: Recipe) => Promise<number>;
};

/** "Spanac (expires tomorrow)", using the real expiry date from the fridge. */
export function usesLabel(ingredient: string, items: Item[], today: string): string {
  const item = findItemFor(ingredient, items);
  if (!item?.expiry_date) return ingredient;
  return `${ingredient} (${expiryLabel(daysUntil(item.expiry_date, today)).toLowerCase()})`;
}

/** One recipe: what it rescues from the fridge, what is missing, and the steps. */
export function RecipeCard({ recipe, index, items, today, onAddMissing }: Props) {
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<'idle' | 'busy' | 'done'>('idle');
  const missing = recipe.ingredientsMissing;

  const addMissing = async () => {
    setAdded('busy');
    try {
      await onAddMissing(recipe);
      setAdded('done');
    } catch {
      setAdded('idle');
    }
  };

  return (
    <ThemedView type="backgroundElement" style={styles.card} testID={`recipe-${index}`}>
      <View style={styles.titleRow}>
        <ThemedText type="default" style={styles.title}>
          {recipe.title}
        </ThemedText>
        <ThemedText type="small" themeColor="textSecondary">
          ⏱ {recipe.minutes} min
        </ThemedText>
      </View>

      {recipe.usesExpiring.length > 0 && (
        <View style={[styles.uses, { backgroundColor: ExpiryColors.soon.bg }]}>
          <ThemedText type="small" style={{ color: ExpiryColors.soon.fg }}>
            Uses: {recipe.usesExpiring.map((i) => usesLabel(i, items, today)).join(', ')}
          </ThemedText>
        </View>
      )}

      {recipe.ingredientsOwned.length > 0 && (
        <ThemedText type="small" themeColor="textSecondary">
          You have: {recipe.ingredientsOwned.join(', ')}
        </ThemedText>
      )}
      <ThemedText type="small" themeColor="textSecondary">
        {missing.length ? `Missing: ${missing.join(', ')}` : 'Nothing to buy'}
      </ThemedText>

      <View style={styles.actions}>
        <Pressable
          onPress={() => setOpen((o) => !o)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={8}>
          <ThemedText type="smallBold" style={{ color: Accent }}>
            {open ? 'Hide steps' : `Show steps (${recipe.steps.length})`}
          </ThemedText>
        </Pressable>
        {missing.length > 0 && (
          <Pressable
            onPress={addMissing}
            disabled={added !== 'idle'}
            accessibilityRole="button"
            accessibilityLabel={`Add missing ingredients for ${recipe.title} to the shopping list`}
            hitSlop={8}>
            <ThemedText type="smallBold" style={{ color: added === 'done' ? ExpiryColors.ok.fg : Accent }}>
              {added === 'done' ? 'Added to shopping list ✓' : added === 'busy' ? 'Adding…' : 'Add missing to shopping list'}
            </ThemedText>
          </Pressable>
        )}
      </View>

      {open && (
        <View style={styles.steps}>
          {recipe.steps.map((step, i) => (
            <View key={i} style={styles.step}>
              <ThemedText type="smallBold" style={styles.stepNumber}>
                {i + 1}.
              </ThemedText>
              <ThemedText type="small" style={styles.stepText}>
                {step}
              </ThemedText>
            </View>
          ))}
        </View>
      )}
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: 16, padding: Spacing.three, gap: Spacing.two },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: Spacing.two },
  title: { flex: 1, fontWeight: 700 },
  uses: { alignSelf: 'flex-start', paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, borderRadius: 8 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: Spacing.two, marginTop: Spacing.one },
  steps: { gap: Spacing.two, marginTop: Spacing.one },
  step: { flexDirection: 'row', gap: Spacing.two },
  stepNumber: { minWidth: 20 },
  stepText: { flex: 1 },
});
