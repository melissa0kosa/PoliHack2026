import { isNetworkError } from './connection';

/**
 * Building blocks for offline mode (issue #16): JSON saved on the phone, and a queue
 * of changes made offline that is sent to Supabase, in order, when the connection is back.
 */

/** The subset of AsyncStorage used here (AsyncStorage works on iOS and Android). */
export type KeyValueStorage = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
};

/** In-memory storage for tests. */
export function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return {
    data,
    async getItem(key) {
      return data.get(key) ?? null;
    },
    async setItem(key, value) {
      data.set(key, value);
    },
    async removeItem(key) {
      data.delete(key);
    },
  };
}

/** Reads saved JSON; a missing or broken value reads as null (never throws). */
export async function readJson<T>(storage: KeyValueStorage, key: string): Promise<T | null> {
  try {
    const text = await storage.getItem(key);
    return text === null ? null : (JSON.parse(text) as T);
  } catch {
    return null;
  }
}

/** Saves JSON; a full or failing storage only costs the saved copy (never throws). */
export async function writeJson(storage: KeyValueStorage, key: string, value: unknown): Promise<void> {
  try {
    await storage.setItem(key, JSON.stringify(value));
  } catch {
    // The app still works with the data in memory.
  }
}

let tempCounter = 0;

/** Id for a row created offline; replaced by the real id once it is sent. */
export function tempId(): string {
  tempCounter += 1;
  return `offline-${Date.now().toString(36)}-${tempCounter}`;
}

export function isTempId(id: string): boolean {
  return id.startsWith('offline-');
}

/**
 * Sends one queued change. `resolveId` turns the temporary id of a row created offline
 * into its real id once that row has been sent. Return `{ tempId, realId }` after
 * creating a row, so later changes to it go to the right row.
 */
export type QueueRunner<Op> = (
  op: Op,
  resolveId: (id: string) => string,
) => Promise<{ tempId: string; realId: string } | void>;

type SavedQueue<Op> = { ops: Op[]; ids: Record<string, string> };

export type SyncQueue<Op> = {
  /** Number of changes still to send. */
  count(): Promise<number>;
  push(op: Op): Promise<void>;
  /**
   * Sends queued changes in order. Stops and rejects with the network error when the
   * connection drops (the rest stays queued). A change the server rejects for another
   * reason is dropped, so one bad change cannot block the queue forever.
   * Calls made while a flush is running share it.
   */
  flush(): Promise<void>;
  /** The real id for a temporary one, once known. */
  resolveId(id: string): Promise<string>;
};

export function createSyncQueue<Op>(options: {
  storage: KeyValueStorage;
  key: string;
  run: QueueRunner<Op>;
  /** Called with the queue length after every change to it. */
  onCount?: (count: number) => void;
  /** Called when the server rejects a change (it is dropped). */
  onDropped?: (op: Op, error: unknown) => void;
}): SyncQueue<Op> {
  const { storage, key, run, onCount, onDropped } = options;
  let saved: SavedQueue<Op> | null = null;
  let flushing: Promise<void> | null = null;

  const load = async (): Promise<SavedQueue<Op>> => {
    if (!saved) {
      const stored = await readJson<SavedQueue<Op>>(storage, key);
      saved = stored && Array.isArray(stored.ops) ? { ops: stored.ops, ids: stored.ids ?? {} } : { ops: [], ids: {} };
      onCount?.(saved.ops.length);
    }
    return saved;
  };

  const save = async (q: SavedQueue<Op>) => {
    if (q.ops.length === 0) q.ids = {};
    onCount?.(q.ops.length);
    await writeJson(storage, key, q);
  };

  const flushOnce = async () => {
    const q = await load();
    const resolve = (id: string) => q.ids[id] ?? id;
    while (q.ops.length > 0) {
      const op = q.ops[0];
      try {
        const created = await run(op, resolve);
        if (created) q.ids[created.tempId] = created.realId;
      } catch (e) {
        if (isNetworkError(e)) {
          await save(q);
          throw e;
        }
        onDropped?.(op, e);
      }
      q.ops.shift();
      await save(q);
    }
  };

  return {
    async count() {
      return (await load()).ops.length;
    },
    async push(op) {
      const q = await load();
      q.ops.push(op);
      await save(q);
    },
    flush() {
      flushing ??= flushOnce().finally(() => {
        flushing = null;
      });
      return flushing;
    },
    async resolveId(id) {
      return (await load()).ids[id] ?? id;
    },
  };
}
