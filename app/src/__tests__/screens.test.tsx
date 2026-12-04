import { render, screen } from '@testing-library/react-native';

import RecipesScreen from '@/app/(tabs)/recipes';

// The Fridge and Shopping tabs have their own tests (fridge.test.tsx, shopping.test.tsx).
describe('tab screens', () => {
  it('Recipes shows its empty state', async () => {
    await render(<RecipesScreen />);
    expect(screen.getByText('No recipes yet')).toBeTruthy();
  });
});
