import { getConnection, resetConnection } from '@/lib/connection';
import { memoryItemsRepo, type ItemsRepo, type NewItem } from '@/lib/items';
import { offlineItemsRepo } from '@/lib/items-offline';
import { memoryStorage } from '@/lib/offline-queue';

const milk: NewItem = {
  name: 'Lapte',
  category: 'dairy',
  quantity: 1,
  unit: 'l',
  expiry_date: '2026-12-08',
  expiry_source: 'manual',
  is_leftover: false,
};

/** A Supabase stand-in that can lose its connection. */
function flakyServer(seed: NewItem[] = []) {
  const backing = memoryItemsRepo();
  const ready = backing.addMany(seed);
  const net = { up: true, calls: 0 };
  const guard =
    <A extends unknown[], R>(fn: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      await ready;
      net.calls += 1;
      if (!net.up) throw new TypeError('Network request failed');
      return fn(...args);
    };
  const remote: ItemsRepo = {
    listActive: guard(() => backing.listActive()),
    add: guard((i: NewItem) => backing.add(i)),
    addMany: guard((l: NewItem[]) => backing.addMany(l)),
    update: guard((id: string, p) => backing.update(id, p)),
    remove: guard((id: string) => backing.remove(id)),
  };
  return { remote, backing, net };
}

beforeEach(() => resetConnection());

describe('offlineItemsRepo', () => {
  it('saves every load on the phone and serves it when offline', async () => {
    const storage = memoryStorage();
    const { remote, net } = flakyServer([milk]);
    const repo = offlineItemsRepo({ remote, storage, userId: 'u1' });

    expect((await repo.listActive()).map((i) => i.name)).toEqual(['Lapte']);
    expect(getConnection().online).toBe(true);
    expect(getConnection().lastSyncedAt).not.toBeNull();

    net.up = false;
    // A fresh app start (new repo, same phone storage) still shows the fridge.
    const restarted = offlineItemsRepo({ remote, storage, userId: 'u1' });
    expect((await restarted.cached())?.map((i) => i.name)).toEqual(['Lapte']);
    expect((await restarted.listActive()).map((i) => i.name)).toEqual(['Lapte']);
    expect(getConnection().online).toBe(false);
  });

  it('keeps each user’s saved data separate', async () => {
    const storage = memoryStorage();
    const { remote } = flakyServer([milk]);
    await offlineItemsRepo({ remote, storage, userId: 'u1' }).listActive();
    expect(await offlineItemsRepo({ remote, storage, userId: 'u2' }).cached()).toBeNull();
  });

  it('fails clearly when offline with nothing saved yet', async () => {
    const { remote, net } = flakyServer();
    net.up = false;
    await expect(offlineItemsRepo({ remote, storage: memoryStorage(), userId: 'u1' }).listActive()).rejects.toThrow(
      /No internet/,
    );
  });

  it('applies offline changes at once and sends them in order when back online', async () => {
    const storage = memoryStorage();
    const { remote, backing, net } = flakyServer([milk]);
    const repo = offlineItemsRepo({ remote, storage, userId: 'u1' });
    const [saved] = await repo.listActive();

    net.up = false;
    await repo.update(saved.id, { status: 'consumed' }); // eaten
    const eggs = await repo.add({ ...milk, name: 'Ouă' }); // added by hand
    expect(eggs.id).toMatch(/^offline-/);
    await repo.update(eggs.id, { quantity: 10 }); // edited before it was ever sent
    expect((await repo.listActive()).map((i) => [i.name, i.quantity])).toEqual([['Ouă', 10]]);
    expect(await repo.pending()).toBe(3);
    expect(getConnection().pending).toBe(3);

    net.up = true;
    const fresh = await repo.listActive(); // syncs first, then reloads
    expect(await repo.pending()).toBe(0);
    expect(getConnection().pending).toBe(0);
    expect(fresh.map((i) => [i.name, i.quantity])).toEqual([['Ouă', 10]]);
    expect(fresh[0].id).not.toMatch(/^offline-/);
    expect((await backing.listActive()).map((i) => i.name)).toEqual(['Ouă']);
  });

  it('keeps the queue across app restarts', async () => {
    const storage = memoryStorage();
    const { remote, backing, net } = flakyServer();
    net.up = false;
    await offlineItemsRepo({ remote, storage, userId: 'u1' }).add(milk);

    net.up = true;
    const restarted = offlineItemsRepo({ remote, storage, userId: 'u1' });
    expect(await restarted.pending()).toBe(1);
    expect(await restarted.sync()).toBe(true);
    expect((await backing.listActive()).map((i) => i.name)).toEqual(['Lapte']);
  });

  it('queues new changes behind older offline ones, even once online', async () => {
    const storage = memoryStorage();
    const { remote, backing, net } = flakyServer();
    const repo = offlineItemsRepo({ remote, storage, userId: 'u1' });
    net.up = false;
    const local = await repo.add(milk);
    net.up = true;
    await repo.remove(local.id); // must not reach the server before the add
    expect(await repo.pending()).toBe(2);
    await repo.sync();
    expect(await backing.listActive()).toEqual([]);
  });

  it('drops a change the server rejects instead of blocking the queue', async () => {
    const storage = memoryStorage();
    const { remote, backing, net } = flakyServer([milk]);
    const repo = offlineItemsRepo({ remote, storage, userId: 'u1' });
    const [saved] = await repo.listActive();
    net.up = false;
    await repo.remove(saved.id);
    await repo.add({ ...milk, name: 'Pâine' });
    await backing.remove(saved.id); // someone else already removed it
    net.up = true;
    expect(await repo.sync()).toBe(true);
    expect((await backing.listActive()).map((i) => i.name)).toEqual(['Pâine']);
  });

  it('does not queue changes the server refuses while online', async () => {
    const { remote } = flakyServer();
    const repo = offlineItemsRepo({ remote, storage: memoryStorage(), userId: 'u1' });
    await expect(repo.update('missing', { quantity: 2 })).rejects.toThrow('Item not found');
    expect(await repo.pending()).toBe(0);
  });

  it('gives up on a hanging request after the timeout and uses saved data', async () => {
    jest.useFakeTimers();
    try {
      const storage = memoryStorage();
      const { remote } = flakyServer([milk]);
      const repo = offlineItemsRepo({ remote, storage, userId: 'u1' });
      await repo.listActive();
      remote.listActive = () => new Promise(() => {}); // never answers
      const result = repo.listActive();
      await jest.advanceTimersByTimeAsync(8000);
      expect((await result).map((i) => i.name)).toEqual(['Lapte']);
      expect(getConnection().online).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });
});
