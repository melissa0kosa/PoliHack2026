import { render, screen } from '@testing-library/react-native';

import FridgeScreen from '@/app/index';
import RecipesScreen from '@/app/recipes';
import ShoppingScreen from '@/app/shopping';

describe('tab screens', () => {
  it('Fridge points to scanning the first receipt', async () => {
    await render(<FridgeScreen />);
    expect(screen.getByText('My fridge')).toBeTruthy();
    expect(screen.getByText('Scan your first receipt to fill it.')).toBeTruthy();
  });

  it('Recipes shows its empty state', async () => {
    await render(<RecipesScreen />);
    expect(screen.getByText('No recipes yet')).toBeTruthy();
  });

  it('Shopping shows its empty state', async () => {
    await render(<ShoppingScreen />);
    expect(screen.getByText('Nothing to buy yet')).toBeTruthy();
  });
});
