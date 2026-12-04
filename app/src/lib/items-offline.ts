import { isNetworkError, NetworkError, reportOffline, reportOnline, reportPending, withTimeout } from './connection';
import { makeProductKey, type Item, type ItemPatch, type ItemsRepo, type NewItem } from './items';
import { createSyncQueue, isTempId, readJson, tempId, writeJson, type KeyValueStorage } from './offline-queue';

/**
 * Offline mode for fridge items (issue #16). Wraps the Supabase repository:
 * - every successful load is saved on the phone, so the fridge opens instantly and
 *   still shows when there is no internet;
 * - changes made offline (eaten, thrown away, edited, added by hand) are applied to the
 *   saved copy at once and queued; `sync()` sends them in order when the connection is back.
 */

export type ItemOp =
  | { kind: 'add'; tempId: string; item: NewItem }
  | { kind: 'update'; id: string; patch: ItemPatch }
  | { kind: 'remove'; id: string };

export interface OfflineItemsRepo extends ItemsRepo {
  /** Items saved on the phone by the last load, or null when nothing was saved yet. */
  cached(): Promise<Item[] | null>;
  /** Sends queued changes. Resolves true when the queue is empty, false while offline. */
  sync(): Promise<boolean>;
  /** Changes waiting to be sent. */
  pending(): Promise<number>;
}

/** Puts a changed row into the list, or takes it out once it is no longer active. */
function applyRow(items: Item[], row: Item): Item[] {
  const rest = items.filter((i) => i.id !== row.id);
  return row.status === 'active' ? [...rest, row] : rest;
}

function localItem(item: NewItem, id: string, userId: string): Item {
  return {
    ...item,
    id,
    user_id: userId,
    product_key: makeProductKey(item.name),
    raw_name: item.raw_name ?? null,
    receipt_id: item.receipt_id ?? null,
    status: 'active',
    status_changed_at: null,
    added_at: new Date().toISOString(),
  };
}

export function offlineItemsRepo(options: { remote: ItemsRepo; storage: KeyValueStorage; userId: string }): OfflineItemsRepo {
  const { remote, storage, userId } = options;
  const cacheKey = `smart-fridge:items:${userId}`;
  let rows: Item[] | null = null;

  const savedRows = async (): Promise<Item[] | null> => {
    rows ??= await readJson<Item[]>(storage, cacheKey);
    return rows;
  };
  const saveRows = async (next: Item[]) => {
    rows = next;
    await writeJson(storage, cacheKey, next);
  };

  const queue = createSyncQueue<ItemOp>({
    storage,
    key: `smart-fridge:items-queue:${userId}`,
    onCount: (n) => reportPending('items', n),
    run: async (op, resolveId) => {
      if (op.kind === 'add') {
        const row = await withTimeout(remote.add(op.item));
        return { tempId: op.tempId, realId: row.id };
      }
      if (op.kind === 'update') {
        await withTimeout(remote.update(resolveId(op.id), op.patch));
        return;
      }
      await withTimeout(remote.remove(resolveId(op.id)));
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

  /**
   * Tries the change on Supabase. When offline (or when older offline changes are
   * still queued, to keep the order) it is applied to the saved copy and queued.
   */
  const change = async <T>(
    online: () => Promise<T>,
    onlineCache: (current: Item[], result: T) => Item[],
    offline: (current: Item[]) => { result: T; next: Item[]; ops: ItemOp[] },
    touchesTempRow = false,
  ): Promise<T> => {
    const current = (await savedRows()) ?? [];
    if (!touchesTempRow && (await queue.count()) === 0) {
      try {
        const result = await withTimeout(online());
        reportOnline();
        await saveRows(onlineCache((await savedRows()) ?? [], result));
        return result;
      } catch (e) {
        if (!isNetworkError(e)) throw e;
        reportOffline();
      }
    }
    const { result, next, ops } = offline(current);
    await saveRows(next);
    for (const op of ops) await queue.push(op);
    return result;
  };

  const findSaved = (current: Item[], id: string): Item => {
    const row = current.find((r) => r.id === id);
    if (!row) throw new NetworkError('This item is not saved on the phone; connect to the internet and try again');
    return row;
  };

  return {
    cached: savedRows,
    sync,
    pending: () => queue.count(),

    async listActive() {
      if (await sync()) {
        try {
          const fresh = await withTimeout(remote.listActive());
          await saveRows(fresh);
          reportOnline(true);
          return fresh;
        } catch (e) {
          if (!isNetworkError(e)) throw e;
          reportOffline();
        }
      }
      const saved = await savedRows();
      if (!saved) throw new NetworkError('No internet connection, and nothing saved on this phone yet');
      return saved;
    },

    add(item) {
      return change(
        () => remote.add(item),
        (current, row) => applyRow(current, row),
        (current) => {
          const row = localItem(item, tempId(), userId);
          return { result: row, next: [...current, row], ops: [{ kind: 'add', tempId: row.id, item }] };
        },
      );
    },

    addMany(list) {
      if (list.length === 0) return Promise.resolve([]);
      return change(
        () => remote.addMany(list),
        (current, added) => added.reduce(applyRow, current),
        (current) => {
          const added = list.map((item) => localItem(item, tempId(), userId));
          return {
            result: added,
            next: [...current, ...added],
            ops: added.map((row, i) => ({ kind: 'add' as const, tempId: row.id, item: list[i] })),
          };
        },
      );
    },

    update(id, patch) {
      return change(
        () => remote.update(id, patch),
        (current, row) => applyRow(current, row),
        (current) => {
          const before = findSaved(current, id);
          const row: Item = { ...before, ...patch };
          if (patch.name !== undefined) row.product_key = makeProductKey(patch.name);
          if (patch.status !== undefined && patch.status !== before.status) row.status_changed_at = new Date().toISOString();
          return { result: row, next: applyRow(current, row), ops: [{ kind: 'update', id, patch }] };
        },
        isTempId(id),
      );
    },

    remove(id) {
      return change(
        () => remote.remove(id),
        (current) => current.filter((r) => r.id !== id),
        (current) => ({ result: undefined, next: current.filter((r) => r.id !== id), ops: [{ kind: 'remove', id }] }),
        isTempId(id),
      );
    },
  };
}
