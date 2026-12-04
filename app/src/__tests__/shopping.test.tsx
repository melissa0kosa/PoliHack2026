import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { ShoppingList } from '@/components/shopping/shopping-list';
import { makeProductKey } from '@/lib/items';
import { sampleShopping } from '@/lib/sample-shopping';
import { memoryShoppingRepo, supabaseShoppingRepo, type ShoppingRepo } from '@/lib/shopping';

jest.setTimeout(30_000);

const KEY = {
  oua: makeProductKey('Ouă'),
  salata: makeProductKey('Salată verde'),
  cafea: makeProductKey('Cafea'),
  ciocolata: makeProductKey('Ciocolată neagră'),
  iaurt: makeProductKey('Iaurt grecesc'),
};

async function renderShopping(repo: ShoppingRepo = memoryShoppingRepo(sampleShopping())) {
  await render(<ShoppingList repo={repo} />);
  await screen.findByText('Shopping list');
  await screen.findByText('SUGGESTIONS');
  return repo;
}

const ids = (prefix: string) =>
  screen.getAllByTestId(new RegExp(`^${prefix}-`)).map((el) => el.props.testID.slice(prefix.length + 1));

describe('Shopping screen', () => {
  it('shows suggestions with reason tags, the list, and bought items', async () => {
    await renderShopping();
    expect(screen.getByText('1 to buy  ·  4 suggestions')).toBeTruthy();
    // running out first, then favourites not in the fridge (Iaurt grecesc is in the fridge)
    expect(ids('suggestion')).toEqual([KEY.oua, KEY.salata, KEY.cafea, KEY.ciocolata]);
    expect(within(screen.getByTestId(`suggestion-${KEY.oua}`)).getByText('Running out')).toBeTruthy();
    expect(within(screen.getByTestId(`suggestion-${KEY.cafea}`)).getByText('Favourite')).toBeTruthy();
    expect(within(screen.getByTestId(`suggestion-${KEY.salata}`)).getByText('Buy less: often thrown away')).toBeTruthy();
    expect(screen.getByText('TO BUY')).toBeTruthy();
    expect(screen.getByText('BOUGHT')).toBeTruthy();
    expect(screen.getByLabelText('Mere').props.accessibilityState).toEqual({ checked: true });
  });

  it('shows the best store offer under a product', async () => {
    await renderShopping();
    expect(await screen.findByText('Reducere la Lidl: 24,99 lei (−22%)')).toBeTruthy();
    expect(screen.getByText('Reducere la Kaufland: 32,90 lei (−21%)')).toBeTruthy();
  });

  it('adds a suggestion to the list with its reason', async () => {
    const repo = await renderShopping();
    await fireEvent.press(screen.getByLabelText('Add Ouă to the list'));
    expect(await screen.findByText('2 to buy  ·  3 suggestions')).toBeTruthy();
    expect(screen.queryByTestId(`suggestion-${KEY.oua}`)).toBeNull();
    const added = (await repo.listEntries()).find((e) => e.product_key === KEY.oua);
    expect(added).toMatchObject({ name: 'Ouă', category: 'dairy', reason: 'runningOut', checked: false });
  });

  it('adds a typed item, reusing a known category, and ignores duplicates', async () => {
    const repo = await renderShopping();
    await fireEvent.changeText(screen.getByLabelText('New item name'), '  ciocolată   neagră ');
    await fireEvent.press(screen.getByLabelText('Add item'));
    expect(await screen.findByText('2 to buy  ·  3 suggestions')).toBeTruthy();
    expect((await repo.listEntries()).at(-1)).toMatchObject({
      name: 'ciocolată neagră',
      category: 'pantry',
      reason: 'manual',
    });

    await fireEvent.changeText(screen.getByLabelText('New item name'), 'Ulei de măsline');
    await fireEvent(screen.getByLabelText('New item name'), 'submitEditing');
    expect((await repo.listEntries()).filter((e) => e.name === 'Ulei de măsline')).toHaveLength(1);
  });

  it('checks off, deletes and clears bought items', async () => {
    const repo = await renderShopping();
    await fireEvent.press(screen.getByLabelText('Ulei de măsline'));
    expect((await repo.listEntries()).find((e) => e.id === 'sample-list-1')?.checked).toBe(true);
    expect(await screen.findByText('4 suggestions')).toBeTruthy();

    await fireEvent.press(screen.getByLabelText('Ulei de măsline'));
    expect((await repo.listEntries()).find((e) => e.id === 'sample-list-1')?.checked).toBe(false);

    await fireEvent.press(screen.getByLabelText('Delete Ulei de măsline'));
    expect(await repo.listEntries()).toHaveLength(1);

    await fireEvent.press(screen.getByText('Clear'));
    expect(await repo.listEntries()).toHaveLength(0);
    expect(screen.queryByText('BOUGHT')).toBeNull();
  });

  it('stars and unstars favourites', async () => {
    const repo = await renderShopping();
    await fireEvent.press(screen.getByLabelText('Add Ouă to favourites'));
    expect(await screen.findByLabelText('Remove Ouă from favourites')).toBeTruthy();
    expect((await repo.listFavorites()).map((f) => f.product_key)).toContain(KEY.oua);

    await fireEvent.press(screen.getByLabelText('Remove Cafea from favourites'));
    expect((await repo.listFavorites()).map((f) => f.product_key)).not.toContain(KEY.cafea);
    // no longer a favourite → no longer suggested
    expect(await screen.findByText('1 to buy  ·  3 suggestions')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    await render(<ShoppingList repo={memoryShoppingRepo()} />);
    expect(await screen.findByText('Nothing to buy yet')).toBeTruthy();
  });

  it('shows an error with a retry button when loading fails', async () => {
    const repo = memoryShoppingRepo();
    const list = jest.spyOn(repo, 'listEntries').mockRejectedValueOnce(new Error('network down'));
    await render(<ShoppingList repo={repo} />);
    expect(await screen.findByText('Could not load your shopping list')).toBeTruthy();
    expect(screen.getByText('network down')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Nothing to buy yet')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('keeps the list and shows the error when a change fails', async () => {
    const repo = memoryShoppingRepo(sampleShopping());
    jest.spyOn(repo, 'removeEntry').mockRejectedValueOnce(new Error('offline'));
    await renderShopping(repo);
    await fireEvent.press(screen.getByLabelText('Delete Ulei de măsline'));
    expect(await screen.findByText('offline')).toBeTruthy();
    expect(screen.getByLabelText('Ulei de măsline')).toBeTruthy();
  });
});

describe('supabaseShoppingRepo', () => {
  it('reads suggestions from suggest_shopping_list and skips unknown reasons', async () => {
    const rpc = jest.fn(async () => ({
      data: [
        { name: 'Lapte', product_key: 'lapte', category: 'dairy', reason: 'runningOut', hint: null },
        { name: 'Cafea', product_key: 'cafea', category: 'pantry', reason: 'favorite', hint: 'buy less' },
        { name: 'X', product_key: 'x', category: 'other', reason: 'mystery', hint: null },
      ],
      error: null,
    }));
    const repo = supabaseShoppingRepo({ rpc } as never);
    await expect(repo.suggestions()).resolves.toEqual([
      { name: 'Lapte', product_key: 'lapte', category: 'dairy', reason: 'runningOut', hint: null },
      { name: 'Cafea', product_key: 'cafea', category: 'pantry', reason: 'favorite', hint: 'buy less' },
    ]);
    expect(rpc).toHaveBeenCalledWith('suggest_shopping_list');
  });

  it('turns database errors into exceptions', async () => {
    const rpc = jest.fn(async () => ({ data: null, error: { message: 'permission denied' } }));
    await expect(supabaseShoppingRepo({ rpc } as never).suggestions()).rejects.toThrow('permission denied');
  });
});
