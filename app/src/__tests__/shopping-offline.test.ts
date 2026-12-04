import { getConnection, resetConnection } from '@/lib/connection';
import { memoryStorage } from '@/lib/offline-queue';
import { memoryShoppingRepo, type ShoppingRepo } from '@/lib/shopping';
import { offlineShoppingRepo } from '@/lib/shopping-offline';

const offer = {
  productKey: 'lapte',
  store: 'Lidl',
  title: 'Lapte 1L',
  price: 5.49,
  oldPrice: 6.99,
  discountPct: 21,
  validTo: '2026-12-18',
};

/** A Supabase stand-in for the shopping list that can lose its connection. */
function flakyServer() {
  const backing = memoryShoppingRepo({
    learned: [{ name: 'Ouă', product_key: 'oua', category: 'dairy', reason: 'runningOut', hint: null }],
    favorites: [{ name: 'Cafea', product_key: 'cafea', category: 'drinks', user_id: 'u1', created_at: '' }],
  });
  const net = { up: true };
  const guard =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      if (!net.up) throw new TypeError('Network request failed');
      return fn(...args);
    };
  const remote: ShoppingRepo = {
    listEntries: guard(() => backing.listEntries()),
    suggestions: guard(() => backing.suggestions()),
    listFavorites: guard(() => backing.listFavorites()),
    addEntry: guard((e) => backing.addEntry(e)),
    setChecked: guard((id, c) => backing.setChecked(id, c)),
    removeEntry: guard((id) => backing.removeEntry(id)),
    addFavorite: guard((f) => backing.addFavorite(f)),
    removeFavorite: guard((k) => backing.removeFavorite(k)),
    // Like the real one: never throws, empty when unavailable.
    offers: async (keys) => (net.up ? new Map(keys.includes('lapte') ? [['lapte', offer]] : []) : new Map()),
  };
  return { remote, backing, net };
}

beforeEach(() => resetConnection());

describe('offlineShoppingRepo', () => {
  it('shows the saved list, suggestions, favourites and offers when offline', async () => {
    const storage = memoryStorage();
    const { remote, net } = flakyServer();
    const repo = offlineShoppingRepo({ remote, storage, userId: 'u1' });
    await repo.addEntry({ name: 'Lapte', category: 'dairy', reason: 'manual' });
    await repo.listEntries();
    await repo.suggestions();
    await repo.listFavorites();
    await repo.offers(['lapte']);

    net.up = false;
    const restarted = offlineShoppingRepo({ remote, storage, userId: 'u1' });
    expect((await restarted.listEntries()).map((e) => e.name)).toEqual(['Lapte']);
    expect((await restarted.suggestions()).map((s) => s.name)).toEqual(['Ouă', 'Cafea']);
    expect((await restarted.listFavorites()).map((f) => f.name)).toEqual(['Cafea']);
    expect((await restarted.offers(['lapte'])).get('lapte')?.store).toBe('Lidl');
    expect(getConnection().online).toBe(false);
  });

  it('ticks, adds, removes and stars offline, then sends it all in order', async () => {
    const storage = memoryStorage();
    const { remote, backing, net } = flakyServer();
    const repo = offlineShoppingRepo({ remote, storage, userId: 'u1' });
    const milk = await repo.addEntry({ name: 'Lapte', category: 'dairy', reason: 'manual' });
    await repo.listEntries();

    net.up = false;
    await repo.setChecked(milk.id, true);
    const eggs = await repo.addEntry({ name: 'Ouă', category: 'dairy', reason: 'runningOut' });
    expect(eggs.id).toMatch(/^offline-/);
    await repo.setChecked(eggs.id, true);
    await repo.removeEntry(milk.id);
    await repo.removeFavorite('cafea');
    await repo.addFavorite({ name: 'Iaurt', category: 'dairy' });
    expect((await repo.listEntries()).map((e) => [e.name, e.checked])).toEqual([['Ouă', true]]);
    expect((await repo.suggestions()).map((s) => s.name)).toEqual([]); // eggs are on the list now
    expect(getConnection().pending).toBe(6);

    net.up = true;
    expect(await repo.sync()).toBe(true);
    expect(getConnection().pending).toBe(0);
    expect((await backing.listEntries()).map((e) => [e.name, e.checked])).toEqual([['Ouă', true]]);
    expect((await backing.listFavorites()).map((f) => f.name)).toEqual(['Iaurt']);
    expect((await repo.listEntries())[0].id).not.toMatch(/^offline-/);
  });

  it('passes changes straight through while online', async () => {
    const { remote, backing } = flakyServer();
    const repo = offlineShoppingRepo({ remote, storage: memoryStorage(), userId: 'u1' });
    await repo.addEntry({ name: 'Pâine', category: 'bakery', reason: 'manual' });
    expect((await backing.listEntries()).map((e) => e.name)).toEqual(['Pâine']);
    expect(getConnection().pending).toBe(0);
  });
});
