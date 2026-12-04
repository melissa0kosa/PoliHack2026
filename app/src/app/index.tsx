import { EmptyState } from '@/components/empty-state';

/** Fridge inventory sorted by expiry (built in issue #7). */
export default function FridgeScreen() {
  return (
    <EmptyState
      title="My fridge"
      heading="Your fridge is empty"
      message="Scan your first receipt to fill it."
    />
  );
}
