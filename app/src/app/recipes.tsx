import { EmptyState } from '@/components/empty-state';

/** Zero-waste recipe suggestions (built in issue #10). */
export default function RecipesScreen() {
  return (
    <EmptyState
      title="Recipes"
      heading="No recipes yet"
      message="Add food to your fridge to get recipes that use it up."
    />
  );
}
