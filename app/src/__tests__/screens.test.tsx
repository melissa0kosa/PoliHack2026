import { render, screen } from '@testing-library/react-native';

import RecipesScreen from '@/app/(tabs)/recipes';
import ShoppingScreen from '@/app/(tabs)/shopping';

// The Fridge tab has its own tests in fridge.test.tsx.
describe('tab screens', () => {
  it('Recipes shows its empty state', async () => {
    await render(<RecipesScreen />);
    expect(screen.getByText('No recipes yet')).toBeTruthy();
  });

  it('Shopping shows its empty state', async () => {
    await render(<ShoppingScreen />);
    expect(screen.getByText('Nothing to buy yet')).toBeTruthy();
  });
});
