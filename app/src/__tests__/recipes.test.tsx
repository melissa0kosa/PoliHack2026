import { FunctionsHttpError } from '@supabase/supabase-js';
import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { RecipesList } from '@/components/recipes/recipes-list';
import { today } from '@/lib/expiry';
import demo from '@/lib/fixtures/demo-recipes.json';
import { memoryItemsRepo, type ItemsRepo } from '@/lib/items';
import { ItemsProvider } from '@/lib/items-store';
import { RecipeError, supabaseRecipeService, type Recipe, type RecipeService } from '@/lib/recipes';
import { notifyItemsChanged } from '@/lib/reminder-settings';
import { sampleItems } from '@/lib/sample-items';
import { memoryShoppingRepo, type ShoppingRepo } from '@/lib/shopping';
import { resetRecipeCache } from '@/lib/use-recipes';

jest.setTimeout(30_000);

const RECIPES = demo.recipes as Recipe[];

function fakeService(...answers: (Recipe[] | RecipeError)[]) {
  let calls = 0;
  const suggest = jest.fn(async (_options: { maxRecipes?: number; language?: 'en' | 'ro' }): Promise<Recipe[]> => {
    const answer = answers[Math.min(calls++, answers.length - 1)];
    if (answer instanceof RecipeError) throw answer;
    return answer;
  });
  return { suggest } satisfies RecipeService;
}

async function renderRecipes(
  service: RecipeService,
  items: ItemsRepo = memoryItemsRepo(sampleItems(today())),
  shopping: ShoppingRepo = memoryShoppingRepo(),
) {
  const ui = (key: string) => (
    <ItemsProvider repo={items}>
      <RecipesList key={key} service={service} shoppingRepo={shopping} />
    </ItemsProvider>
  );
  const result = await render(ui('first'));
  /** Mounts a fresh Recipes screen, like switching tabs away and back. */
  const remount = () => result.rerender(ui('second'));
  return { ...result, shopping, items, remount };
}

beforeEach(() => resetRecipeCache());

describe('Recipes screen', () => {
  it('asks for recipes once when the fridge has food and shows the cards', async () => {
    const service = fakeService(RECIPES);
    const { remount } = await renderRecipes(service);
    expect(await screen.findByText('Chicken breast with spinach and sour cream')).toBeTruthy();
    expect(service.suggest).toHaveBeenCalledTimes(1);
    expect(service.suggest).toHaveBeenCalledWith({ maxRecipes: 3, language: 'en' });

    const card = within(screen.getByTestId('recipe-0'));
    expect(card.getByText('⏱ 30 min')).toBeTruthy();
    // expiry comes from the fridge: Piept de pui expires in 2 days, Spanac in 4; Smântână is not in the fridge
    expect(card.getByText('Uses: Piept de pui (2 days left), Spanac (4 days left), Smântână')).toBeTruthy();
    expect(card.getByText('Missing: Garlic')).toBeTruthy();
    expect(within(screen.getByTestId('recipe-2')).getByText('Nothing to buy')).toBeTruthy();

    // switching tabs and back does not spend another AI request
    await remount();
    expect(await screen.findByText('Chicken breast with spinach and sour cream')).toBeTruthy();
    expect(service.suggest).toHaveBeenCalledTimes(1);
  });

  it('does not call the AI when the fridge is empty', async () => {
    const service = fakeService(RECIPES);
    await renderRecipes(service, memoryItemsRepo([]));
    expect(await screen.findByText('Add food to your fridge to get recipes that use it up.')).toBeTruthy();
    expect(service.suggest).not.toHaveBeenCalled();
  });

  it('shows a busy message with Try again', async () => {
    const service = fakeService(new RecipeError('busy', 'The recipe AI is busy right now. Try again in a minute.'), RECIPES);
    await renderRecipes(service);
    expect(await screen.findByText('The recipe AI is busy')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Spinach and cheese omelette')).toBeTruthy();
    expect(service.suggest).toHaveBeenCalledTimes(2);
  });

  it('shows the steps on demand', async () => {
    await renderRecipes(fakeService(RECIPES));
    const card = within(await screen.findByTestId('recipe-0'));
    expect(card.queryByText('Boil the rice in salted water for 15 minutes.')).toBeNull();
    await fireEvent.press(card.getByText('Show steps (5)'));
    expect(card.getByText('Boil the rice in salted water for 15 minutes.')).toBeTruthy();
    await fireEvent.press(card.getByText('Hide steps'));
    expect(card.queryByText('Boil the rice in salted water for 15 minutes.')).toBeNull();
  });

  it('adds missing ingredients to the shopping list once', async () => {
    const { shopping } = await renderRecipes(fakeService(RECIPES));
    await screen.findByTestId('recipe-0');
    await fireEvent.press(
      screen.getByLabelText('Add missing ingredients for Chicken breast with spinach and sour cream to the shopping list'),
    );
    expect(await screen.findByText('Added to shopping list ✓')).toBeTruthy();
    expect(await shopping.listEntries()).toEqual([
      expect.objectContaining({ name: 'Garlic', category: 'other', reason: 'manual', checked: false }),
    ]);
  });

  it('offers new recipes after the fridge changes', async () => {
    const service = fakeService(RECIPES, RECIPES.slice(0, 1));
    await renderRecipes(service);
    await screen.findByTestId('recipe-2');
    expect(screen.queryByText('Get new recipes')).toBeNull();

    notifyItemsChanged();
    await fireEvent.press(await screen.findByText('Get new recipes'));
    expect(service.suggest).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId('recipe-1')).toBeNull();
    expect(screen.queryByText('Get new recipes')).toBeNull();
  });
});

describe('supabaseRecipeService', () => {
  const client = (result: { data: unknown; error: unknown }) =>
    ({ functions: { invoke: jest.fn(async () => result) } }) as never;

  it('calls suggest-recipes and drops malformed recipes', async () => {
    const c = client({ data: { recipes: [RECIPES[0], { title: 'broken' }] }, error: null });
    await expect(supabaseRecipeService(c).suggest({ maxRecipes: 2, language: 'ro' })).resolves.toEqual([RECIPES[0]]);
    expect((c as { functions: { invoke: jest.Mock } }).functions.invoke).toHaveBeenCalledWith('suggest-recipes', {
      body: { maxRecipes: 2, language: 'ro' },
    });
  });

  it('maps 503 to "busy" and other failures to "failed"', async () => {
    const busy = client({ data: null, error: new FunctionsHttpError(new Response(null, { status: 503 })) });
    await expect(supabaseRecipeService(busy).suggest({})).rejects.toMatchObject({ kind: 'busy' });
    const bad = client({ data: null, error: new FunctionsHttpError(new Response(null, { status: 502 })) });
    await expect(supabaseRecipeService(bad).suggest({})).rejects.toMatchObject({ kind: 'failed' });
  });

  it('says new recipes need internet when the server cannot be reached', async () => {
    const returned = client({ data: null, error: new Error('Failed to send a request to the Edge Function') });
    await expect(supabaseRecipeService(returned).suggest({})).rejects.toMatchObject({ kind: 'offline' });
    const thrown = { functions: { invoke: jest.fn(async () => Promise.reject(new TypeError('Network request failed'))) } };
    await expect(supabaseRecipeService(thrown as never).suggest({})).rejects.toMatchObject({ kind: 'offline' });
  });
});
