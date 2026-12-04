import { EmptyState } from '@/components/empty-state';

/** Learned shopping list and favourites (built in issue #12). */
export default function ShoppingScreen() {
  return (
    <EmptyState
      title="Shopping list"
      heading="Nothing to buy yet"
      message="Suggestions appear as the app learns what you buy."
    />
  );
}
