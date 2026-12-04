import { getConnection, isNetworkError, reportOffline, reportOnline, reportPending, withTimeout } from './connection';
import { makeProductKey } from './items';
import type { Offer } from './offers';
import { createSyncQueue, isTempId, readJson, tempId, writeJson, type KeyValueStorage } from './offline-queue';
import type { Favorite, NewEntry, ShoppingEntry, ShoppingRepo, Suggestion } from './shopping';

/**
 * Offline mode for the shopping list (issue #16): the last list, suggestions, favourites
 * and offers are saved on the phone; ticking, adding and removing items and starring
 * favourites work offline and are sent when the connection is back.
 */

export type ShoppingOp =
  | { kind: 'addEntry'; tempId: string; entry: NewEntry }
  | { kind: 'setChecked'; id: string; checked: boolean }
  | { kind: 'removeEntry'; id: string }
  | { kind: 'addFavorite'; favorite: { name: string; category: string } }
  | { kind: 'removeFavorite'; productKey: string };

type Saved = {
  entries: ShoppingEntry[];
  suggestions: Suggestion[];
  favorites: Favorite[];
  offers: [string, Offer][];
};

export interface OfflineShoppingRepo extends ShoppingRepo {
  /** Sends queued changes. Resolves true when the queue is empty, false while offline. */
  sync(): Promise<boolean>;
}

export function offlineShoppingRepo(options: {
  remote: ShoppingRepo;
  storage: KeyValueStorage;
  userId: string;
}): OfflineShoppingRepo {
  const { remote, storage, userId } = options;
  const cacheKey = `smart-fridge:shopping:${userId}`;
  let saved: Saved | null = null;

  const load = async (): Promise<Saved> => {
    saved ??= (await readJson<Saved>(storage, cacheKey)) ?? { entries: [], suggestions: [], favorites: [], offers: [] };
    return saved;
  };
  const save = async (patch: Partial<Saved>) => {
    saved = { ...(await load()), ...patch };
    await writeJson(storage, cacheKey, saved);
  };

  const queue = createSyncQueue<ShoppingOp>({
    storage,
    key: `smart-fridge:shopping-queue:${userId}`,
    onCount: (n) => reportPending('shopping', n),
    run: async (op, resolveId) => {
      switch (op.kind) {
        case 'addEntry': {
          const row = await withTimeout(remote.addEntry(op.entry));
          return { tempId: op.tempId, realId: row.id };
        }
        case 'setChecked':
          await withTimeout(remote.setChecked(resolveId(op.id), op.checked));
          return;
        case 'removeEntry':
          await withTimeout(remote.removeEntry(resolveId(op.id)));
          return;
        case 'addFavorite':
          await withTimeout(remote.addFavorite(op.favorite));
          return;
        case 'removeFavorite':
          await withTimeout(remote.removeFavorite(op.productKey));
      }
    },
  });

  const sync = async (): Promise<boolean> => {
    try {
      await queue.flush();
      return true;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      reportOffline();
      return false;
    }
  };

  /** Loads from Supabase and saves the answer; offline, answers from the saved copy. */
  const read = async <K extends keyof Saved, T>(
    field: K,
    fetch: () => Promise<T>,
    toSaved: (value: T) => Saved[K],
    fromSaved: (value: Saved[K]) => T,
  ): Promise<T> => {
    try {
      const value = await withTimeout(fetch());
      reportOnline(true);
      await save({ [field]: toSaved(value) } as Partial<Saved>);
      return value;
    } catch (e) {
      if (!isNetworkError(e)) throw e;
      reportOffline();
      return fromSaved((await load())[field]);
    }
  };

  /** Online with nothing queued: send now. Otherwise apply to the saved copy and queue. */
  const change = async <T>(
    online: () => Promise<T>,
    offline: (s: Saved) => { result: T; patch: Partial<Saved>; op: ShoppingOp },
    touchesTempRow = false,
  ): Promise<T> => {
    if (!touchesTempRow && (await queue.count()) === 0) {
      try {
        const result = await withTimeout(online());
        reportOnline();
        return result;
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        reportOffline();
      }
    }
    const { result, patch, op } = offline(await load());
    await save(patch);
    await queue.push(op);
    return result;
  };

  const identity = <T>(v: T) => v;

  return {
    sync,

    async listEntries() {
      if (!(await sync())) return (await load()).entries;
      return read('entries', () => remote.listEntries(), identity, identity);
    },

    suggestions() {
      return read('suggestions', () => remote.suggestions(), identity, (list) => {
        // Offline, hide suggestions that were added to the list in the meantime.
        const onList = new Set((saved?.entries ?? []).filter((e) => !e.checked).map((e) => e.product_key));
        return list.filter((s) => !onList.has(s.product_key));
      });
    },

    listFavorites() {
      return read('favorites', () => remote.listFavorites(), identity, identity);
    },

    async offers(productKeys) {
      const fresh = await remote.offers(productKeys); // never throws; empty when unavailable
      if (fresh.size > 0) {
        await save({ offers: [...fresh.entries()] });
        return fresh;
      }
      if (getConnection().online) return fresh;
      const wanted = new Set(productKeys);
      return new Map((await load()).offers.filter(([key]) => wanted.has(key)));
    },

    addEntry(entry) {
      return change(
        () => remote.addEntry(entry),
        (s) => {
          const row: ShoppingEntry = {
            ...entry,
            id: tempId(),
            user_id: userId,
            product_key: makeProductKey(entry.name),
            checked: false,
            created_at: new Date().toISOString(),
          };
          return { result: row, patch: { entries: [...s.entries, row] }, op: { kind: 'addEntry', tempId: row.id, entry } };
        },
      );
    },

    setChecked(id, checked) {
      return change(
        () => remote.setChecked(id, checked),
        (s) => {
          const before = s.entries.find((e) => e.id === id);
          if (!before) throw new Error('Item not found');
          const row = { ...before, checked };
          return {
            result: row,
            patch: { entries: s.entries.map((e) => (e.id === id ? row : e)) },
            op: { kind: 'setChecked', id, checked },
          };
        },
        isTempId(id),
      );
    },

    removeEntry(id) {
      return change(
        () => remote.removeEntry(id),
        (s) => ({ result: undefined, patch: { entries: s.entries.filter((e) => e.id !== id) }, op: { kind: 'removeEntry', id } }),
        isTempId(id),
      );
    },

    addFavorite(favorite) {
      return change(
        () => remote.addFavorite(favorite),
        (s) => {
          const product_key = makeProductKey(favorite.name);
          const row: Favorite = { ...favorite, product_key, user_id: userId, created_at: new Date().toISOString() };
          return {
            result: row,
            patch: { favorites: [...s.favorites.filter((f) => f.product_key !== product_key), row] },
            op: { kind: 'addFavorite', favorite },
          };
        },
      );
    },

    removeFavorite(productKey) {
      return change(
        () => remote.removeFavorite(productKey),
        (s) => ({
          result: undefined,
          patch: { favorites: s.favorites.filter((f) => f.product_key !== productKey) },
          op: { kind: 'removeFavorite', productKey },
        }),
      );
    },
  };
}
