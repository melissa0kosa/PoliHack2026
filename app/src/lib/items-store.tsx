import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';

import { useAuth } from './auth';
import {
  memoryItemsRepo,
  supabaseItemsRepo,
  type Item,
  type ItemPatch,
  type ItemsRepo,
  type NewItem,
} from './items';
import { notifyItemsChanged } from './reminder-settings';
import { sampleItems } from './sample-items';
import { supabase } from './supabase';

type LoadStatus = 'loading' | 'ready' | 'error';

type ItemsContextValue = {
  status: LoadStatus;
  /** Active items, in no particular order (sort with `sortByExpiry`). */
  items: Item[];
  error: string | null;
  refreshing: boolean;
  /** True when showing local sample data instead of Supabase. */
  offline: boolean;
  refresh: () => Promise<void>;
  add: (item: NewItem) => Promise<Item>;
  addMany: (items: NewItem[]) => Promise<Item[]>;
  update: (id: string, patch: ItemPatch) => Promise<Item>;
  remove: (id: string) => Promise<void>;
};

const ItemsContext = createContext<ItemsContextValue | null>(null);

/** Puts a changed row into the list, or takes it out once it is no longer active. */
function applyRow(items: Item[], row: Item): Item[] {
  const rest = items.filter((i) => i.id !== row.id);
  return row.status === 'active' ? [...rest, row] : rest;
}

/**
 * Loads the user's active fridge items and keeps them in sync after every
 * change. Signed in: Supabase. Offline: in-memory sample data.
 * `repo` overrides the choice (tests).
 */
export function ItemsProvider({ children, repo: repoOverride }: { children: ReactNode; repo?: ItemsRepo }) {
  const auth = useAuth();
  const repo = useMemo<ItemsRepo | null>(() => {
    if (repoOverride) return repoOverride;
    if (auth.status === 'signedIn' && supabase) return supabaseItemsRepo(supabase);
    if (auth.status === 'offline') return memoryItemsRepo(sampleItems());
    return null; // still signing in
  }, [repoOverride, auth.status]);
  const offline = !repoOverride && auth.status === 'offline';
  // A new data source (signed in, went offline) starts from a clean state.
  return (
    <ItemsState key={repoOverride ? 'override' : auth.status} repo={repo} offline={offline}>
      {children}
    </ItemsState>
  );
}

function ItemsState({ children, repo, offline }: { children: ReactNode; repo: ItemsRepo | null; offline: boolean }) {
  const [items, setItems] = useState<Item[]>([]);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  // Ignore answers to older requests when refreshes overlap.
  const requestId = useRef(0);

  /** Fetches the list. State only changes in the promise callbacks, so effects may call it. */
  const load = useCallback((): Promise<void> => {
    if (!repo) return Promise.resolve();
    const id = ++requestId.current;
    return repo.listActive().then(
      (rows) => {
        if (id !== requestId.current) return;
        setItems(rows);
        setStatus('ready');
        setError(null);
      },
      (e: unknown) => {
        if (id !== requestId.current) return;
        setError(e instanceof Error ? e.message : 'Could not load your fridge');
        setStatus((s) => (s === 'ready' ? s : 'error'));
      },
    );
  }, [repo]);

  /** Pull to refresh / retry: same as load, with a spinner. */
  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await load();
    } finally {
      setRefreshing(false);
    }
  }, [load]);

  useEffect(() => {
    load();
    // Catch changes made on another device while the app was in the background.
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') load();
    });
    return () => sub.remove();
  }, [load]);

  const requireRepo = useCallback(() => {
    if (!repo) throw new Error('Still connecting, try again in a moment');
    return repo;
  }, [repo]);

  const add = useCallback(
    async (item: NewItem) => {
      const row = await requireRepo().add(item);
      setItems((current) => applyRow(current, row));
      notifyItemsChanged();
      return row;
    },
    [requireRepo],
  );

  const addMany = useCallback(
    async (list: NewItem[]) => {
      const rows = await requireRepo().addMany(list);
      setItems((current) => rows.reduce(applyRow, current));
      notifyItemsChanged();
      return rows;
    },
    [requireRepo],
  );

  const update = useCallback(
    async (id: string, patch: ItemPatch) => {
      const row = await requireRepo().update(id, patch);
      setItems((current) => applyRow(current, row));
      notifyItemsChanged();
      return row;
    },
    [requireRepo],
  );

  const remove = useCallback(
    async (id: string) => {
      await requireRepo().remove(id);
      setItems((current) => current.filter((i) => i.id !== id));
      notifyItemsChanged();
    },
    [requireRepo],
  );

  const value = useMemo(
    () => ({ status, items, error, refreshing, offline, refresh, add, addMany, update, remove }),
    [status, items, error, refreshing, offline, refresh, add, addMany, update, remove],
  );
  return <ItemsContext.Provider value={value}>{children}</ItemsContext.Provider>;
}

export function useItems(): ItemsContextValue {
  const value = useContext(ItemsContext);
  if (!value) throw new Error('useItems must be used inside <ItemsProvider>');
  return value;
}
