import type { Tables } from '../../../supabase/types/database.types';

import type { Category } from './categories';
import { makeProductKey } from './items';
import { fetchBestOffers, type Offer } from './offers';
import type { TypedSupabaseClient } from './supabase';

/**
 * Shopping list data (issue #12): the user's list, learned suggestions
 * (`suggest_shopping_list`, issue #11), favourites and store offers (#14).
 */

export type ShoppingEntry = Tables<'shopping_list'>;
export type Favorite = Tables<'favorites'>;
export type ShoppingReason = ShoppingEntry['reason'];

export type Suggestion = {
  name: string;
  product_key: string;
  category: string;
  reason: 'favorite' | 'runningOut';
  /** 'buy less' when the product is often thrown away. */
  hint: string | null;
};

export type NewEntry = { name: string; category: Category | string; reason: ShoppingReason };

/** Data access for the shopping list, so the screen works the same online and offline. */
export interface ShoppingRepo {
  listEntries(): Promise<ShoppingEntry[]>;
  suggestions(): Promise<Suggestion[]>;
  listFavorites(): Promise<Favorite[]>;
  addEntry(entry: NewEntry): Promise<ShoppingEntry>;
  setChecked(id: string, checked: boolean): Promise<ShoppingEntry>;
  removeEntry(id: string): Promise<void>;
  addFavorite(favorite: { name: string; category: string }): Promise<Favorite>;
  removeFavorite(productKey: string): Promise<void>;
  /** Best store offer per product key; empty when offers are unavailable. */
  offers(productKeys: string[]): Promise<Map<string, Offer>>;
}

function asSuggestion(row: { name: string; product_key: string; category: string; reason: string; hint: string | null }): Suggestion | null {
  if (row.reason !== 'favorite' && row.reason !== 'runningOut') return null;
  return { name: row.name, product_key: row.product_key, category: row.category, reason: row.reason, hint: row.hint ?? null };
}

export function supabaseShoppingRepo(client: TypedSupabaseClient): ShoppingRepo {
  const list = () => client.from('shopping_list');
  const favorites = () => client.from('favorites');
  const fail = (error: { message: string } | null) => {
    if (error) throw new Error(error.message);
  };
  return {
    async listEntries() {
      const { data, error } = await list().select('*').order('created_at', { ascending: true });
      fail(error);
      return data ?? [];
    },
    async suggestions() {
      const { data, error } = await client.rpc('suggest_shopping_list');
      fail(error);
      return (data ?? []).map(asSuggestion).filter((s): s is Suggestion => s !== null);
    },
    async listFavorites() {
      const { data, error } = await favorites().select('*').order('name');
      fail(error);
      return data ?? [];
    },
    async addEntry(entry) {
      const { data, error } = await list()
        .insert({ ...entry, product_key: makeProductKey(entry.name) })
        .select()
        .single();
      fail(error);
      return data!;
    },
    async setChecked(id, checked) {
      const { data, error } = await list().update({ checked }).eq('id', id).select().single();
      fail(error);
      return data!;
    },
    async removeEntry(id) {
      const { error } = await list().delete().eq('id', id);
      fail(error);
    },
    async addFavorite(favorite) {
      const { data, error } = await favorites()
        .upsert({ ...favorite, product_key: makeProductKey(favorite.name) }, { onConflict: 'user_id,product_key' })
        .select()
        .single();
      fail(error);
      return data!;
    },
    async removeFavorite(productKey) {
      const { error } = await favorites().delete().eq('product_key', productKey);
      fail(error);
    },
    offers(productKeys) {
      return fetchBestOffers(client, productKeys);
    },
  };
}

export type MemoryShoppingSeed = {
  entries?: ShoppingEntry[];
  favorites?: Favorite[];
  /** Learned suggestions as the database would compute them (offline mode has no history). */
  learned?: Suggestion[];
  /** Product keys currently in the fridge (favourites already at home are not suggested). */
  inFridge?: string[];
  offers?: Offer[];
};

/**
 * In-memory repository, used in offline mode and in tests. Suggestions follow the same
 * visible rules as the SQL function: nothing already on the list, favourites only when
 * not in the fridge, and a product appears once.
 */
export function memoryShoppingRepo(seed: MemoryShoppingSeed = {}): ShoppingRepo {
  let entries = (seed.entries ?? []).map((e) => ({ ...e }));
  let favorites = (seed.favorites ?? []).map((f) => ({ ...f }));
  const learned = seed.learned ?? [];
  const inFridge = new Set(seed.inFridge ?? []);
  const offers = seed.offers ?? [];
  let nextId = 1;
  const find = (id: string) => {
    const row = entries.find((e) => e.id === id);
    if (!row) throw new Error('Item not found');
    return row;
  };
  return {
    async listEntries() {
      return entries.map((e) => ({ ...e }));
    },
    async suggestions() {
      const onList = new Set(entries.filter((e) => !e.checked).map((e) => e.product_key));
      const out: Suggestion[] = [];
      const seen = new Set<string>();
      for (const s of learned) {
        if (onList.has(s.product_key) || seen.has(s.product_key)) continue;
        seen.add(s.product_key);
        out.push({ ...s });
      }
      for (const f of [...favorites].sort((a, b) => a.name.localeCompare(b.name))) {
        if (onList.has(f.product_key) || seen.has(f.product_key) || inFridge.has(f.product_key)) continue;
        seen.add(f.product_key);
        out.push({ name: f.name, product_key: f.product_key, category: f.category, reason: 'favorite', hint: null });
      }
      return out;
    },
    async listFavorites() {
      return favorites.map((f) => ({ ...f }));
    },
    async addEntry(entry) {
      const row: ShoppingEntry = {
        ...entry,
        category: entry.category,
        id: `local-${nextId++}`,
        user_id: 'offline',
        product_key: makeProductKey(entry.name),
        checked: false,
        created_at: new Date(Date.now() + nextId).toISOString(),
      };
      entries.push(row);
      return { ...row };
    },
    async setChecked(id, checked) {
      const row = find(id);
      row.checked = checked;
      return { ...row };
    },
    async removeEntry(id) {
      find(id);
      entries = entries.filter((e) => e.id !== id);
    },
    async addFavorite(favorite) {
      const product_key = makeProductKey(favorite.name);
      favorites = favorites.filter((f) => f.product_key !== product_key);
      const row: Favorite = { ...favorite, product_key, user_id: 'offline', created_at: new Date().toISOString() };
      favorites.push(row);
      return { ...row };
    },
    async removeFavorite(productKey) {
      favorites = favorites.filter((f) => f.product_key !== productKey);
    },
    async offers(productKeys) {
      const keys = new Set(productKeys);
      const best = new Map<string, Offer>();
      for (const o of offers) if (keys.has(o.productKey) && !best.has(o.productKey)) best.set(o.productKey, o);
      return best;
    },
  };
}
