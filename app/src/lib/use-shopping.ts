import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { useAuth } from './auth';
import { makeProductKey } from './items';
import type { Offer } from './offers';
import { onReminderInputsChanged } from './reminder-settings';
import { sampleShopping } from './sample-shopping';
import {
  memoryShoppingRepo,
  supabaseShoppingRepo,
  type Favorite,
  type ShoppingEntry,
  type ShoppingRepo,
  type Suggestion,
} from './shopping';
import { offlineShoppingRepo as withOfflineSupport } from './shopping-offline';
import { supabase } from './supabase';

type LoadStatus = 'loading' | 'ready' | 'error';

export type ShoppingState = {
  status: LoadStatus;
  error: string | null;
  refreshing: boolean;
  entries: ShoppingEntry[];
  suggestions: Suggestion[];
  favorites: Set<string>;
  offers: Map<string, Offer>;
  refresh: () => Promise<void>;
  addSuggestion: (s: Suggestion) => Promise<void>;
  addManual: (name: string) => Promise<void>;
  toggleChecked: (entry: ShoppingEntry) => Promise<void>;
  remove: (entry: ShoppingEntry) => Promise<void>;
  clearChecked: () => Promise<void>;
  toggleFavorite: (product: { name: string; category: string }) => Promise<void>;
};

/** Offline mode keeps one in-memory list, shared by the Shopping and Recipes tabs. */
let offlineRepo: ShoppingRepo | null = null;
function offlineShoppingRepo(): ShoppingRepo {
  offlineRepo ??= memoryShoppingRepo(sampleShopping());
  return offlineRepo;
}

/**
 * One repository per signed-in user, shared by every screen, so there is a single
 * offline queue (two queues flushing the same saved changes could send them twice).
 */
let signedInRepo: { userId: string; repo: ShoppingRepo } | null = null;
function savedShoppingRepo(userId: string): ShoppingRepo {
  if (signedInRepo?.userId !== userId && supabase) {
    signedInRepo = {
      userId,
      repo: withOfflineSupport({ remote: supabaseShoppingRepo(supabase), storage: AsyncStorage, userId }),
    };
  }
  return signedInRepo!.repo;
}

/**
 * Signed in: Supabase, with a copy saved on the phone and offline changes queued (#16).
 * Never signed in and no connection: sample data in memory. `override` is for tests.
 */
export function useShoppingRepo(override?: ShoppingRepo): ShoppingRepo | null {
  const auth = useAuth();
  const userId = auth.status === 'signedIn' ? auth.userId : null;
  return useMemo(() => {
    if (override) return override;
    if (userId && supabase) return savedShoppingRepo(userId);
    if (auth.status === 'offline') return offlineShoppingRepo();
    return null;
  }, [override, auth.status, userId]);
}

const listListeners = new Set<() => void>();

/** Call after changing the shopping list from another screen (e.g. Recipes), so the Shopping tab reloads. */
export function notifyShoppingListChanged(): void {
  listListeners.forEach((l) => l());
}

const errorMessage = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

/**
 * State and actions for the Shopping tab (issue #12). Reloads when the app returns to
 * the foreground and whenever fridge items change (they affect the suggestions).
 */
export function useShopping(override?: ShoppingRepo): ShoppingState {
  const repo = useShoppingRepo(override);
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [entries, setEntries] = useState<ShoppingEntry[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [favoriteRows, setFavoriteRows] = useState<Favorite[]>([]);
  const [offers, setOffers] = useState<Map<string, Offer>>(new Map());
  const requestId = useRef(0);

  const load = useCallback((): Promise<void> => {
    if (!repo) return Promise.resolve();
    const id = ++requestId.current;
    return Promise.all([repo.listEntries(), repo.suggestions(), repo.listFavorites()]).then(
      async ([e, s, f]) => {
        if (id !== requestId.current) return;
        setEntries(e);
        setSuggestions(s);
        setFavoriteRows(f);
        setStatus('ready');
        setError(null);
        const keys = [...e.filter((x) => !x.checked).map((x) => x.product_key), ...s.map((x) => x.product_key)];
        const o = await repo.offers(keys);
        if (id === requestId.current) setOffers(o);
      },
      (err: unknown) => {
        if (id !== requestId.current) return;
        setError(errorMessage(err, 'Could not load your shopping list'));
        setStatus((s) => (s === 'ready' ? s : 'error'));
      },
    );
  }, [repo]);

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
    const appState = AppState.addEventListener('change', (s) => {
      if (s === 'active') load();
    });
    const unsubscribe = onReminderInputsChanged(() => {
      load();
    });
    const reload = () => {
      load();
    };
    listListeners.add(reload);
    return () => {
      appState.remove();
      unsubscribe();
      listListeners.delete(reload);
    };
  }, [load]);

  /** Runs a change, then reloads; on failure keeps the list and shows the error. */
  const change = useCallback(
    async (action: (r: ShoppingRepo) => Promise<unknown>) => {
      if (!repo) throw new Error('Still connecting, try again in a moment');
      let failure: string | null = null;
      try {
        await action(repo);
      } catch (e) {
        failure = errorMessage(e, 'Could not save the change');
      }
      // Reload either way (a failed change is rolled back on screen), then show the failure.
      await load();
      if (failure) setError(failure);
    },
    [repo, load],
  );

  const favorites = useMemo(() => new Set(favoriteRows.map((f) => f.product_key)), [favoriteRows]);

  /** A manually typed product takes the category of anything we already know with that name. */
  const categoryFor = useCallback(
    (name: string) => {
      const key = makeProductKey(name);
      const known = [...suggestions, ...favoriteRows, ...entries].find((x) => x.product_key === key);
      return known?.category ?? 'other';
    },
    [suggestions, favoriteRows, entries],
  );

  const addSuggestion = useCallback(
    (s: Suggestion) => {
      setSuggestions((current) => current.filter((x) => x.product_key !== s.product_key));
      return change((r) => r.addEntry({ name: s.name, category: s.category, reason: s.reason }));
    },
    [change],
  );

  const addManual = useCallback(
    async (raw: string) => {
      const name = raw.trim().replace(/\s+/g, ' ');
      if (!name) return;
      const key = makeProductKey(name);
      if (entries.some((e) => !e.checked && e.product_key === key)) return; // already on the list
      await change((r) => r.addEntry({ name, category: categoryFor(name), reason: 'manual' }));
    },
    [change, categoryFor, entries],
  );

  const toggleChecked = useCallback(
    (entry: ShoppingEntry) => {
      setEntries((current) => current.map((e) => (e.id === entry.id ? { ...e, checked: !e.checked } : e)));
      return change((r) => r.setChecked(entry.id, !entry.checked));
    },
    [change],
  );

  const remove = useCallback(
    (entry: ShoppingEntry) => {
      setEntries((current) => current.filter((e) => e.id !== entry.id));
      return change((r) => r.removeEntry(entry.id));
    },
    [change],
  );

  const clearChecked = useCallback(() => {
    const done = entries.filter((e) => e.checked);
    setEntries((current) => current.filter((e) => !e.checked));
    return change(async (r) => {
      for (const e of done) await r.removeEntry(e.id);
    });
  }, [change, entries]);

  const toggleFavorite = useCallback(
    (product: { name: string; category: string }) => {
      const key = makeProductKey(product.name);
      const isFavorite = favorites.has(key);
      setFavoriteRows((current) =>
        isFavorite
          ? current.filter((f) => f.product_key !== key)
          : [...current, { ...product, product_key: key, user_id: '', created_at: '' }],
      );
      return change((r) => (isFavorite ? r.removeFavorite(key) : r.addFavorite(product)));
    },
    [change, favorites],
  );

  return {
    status,
    error,
    refreshing,
    entries,
    suggestions,
    favorites,
    offers,
    refresh,
    addSuggestion,
    addManual,
    toggleChecked,
    remove,
    clearChecked,
    toggleFavorite,
  };
}
