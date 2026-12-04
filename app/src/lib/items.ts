import type { Tables } from '../../../supabase/types/database.types';

import type { Category } from './categories';
import type { TypedSupabaseClient } from './supabase';

export type Item = Tables<'items'>;
export type ItemStatus = Item['status'];

/** What the app supplies when adding an item; the database fills in the rest. */
export type NewItem = {
  name: string;
  category: Category;
  quantity: number;
  unit: string | null;
  expiry_date: string | null;
  expiry_source: Item['expiry_source'];
  is_leftover: boolean;
  /** The receipt line as printed, when the item came from a scan. */
  raw_name?: string | null;
  receipt_id?: string | null;
};

export type ItemPatch = Partial<
  Pick<Item, 'name' | 'category' | 'quantity' | 'unit' | 'expiry_date' | 'expiry_source' | 'status'>
>;

/** Data access for fridge items, so screens work the same online and offline. */
export interface ItemsRepo {
  /** Items still in the fridge (status `active`). */
  listActive(): Promise<Item[]>;
  add(item: NewItem): Promise<Item>;
  /** Adds several items in one request (all or nothing). */
  addMany(items: NewItem[]): Promise<Item[]>;
  update(id: string, patch: ItemPatch): Promise<Item>;
  remove(id: string): Promise<void>;
}

/**
 * Same rule as the SQL `make_product_key`: lower-cased, accents stripped,
 * whitespace collapsed. The database trigger recomputes it anyway; the
 * generated insert type just requires a value.
 */
export function makeProductKey(name: string): string {
  return name
    .trim()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

export function supabaseItemsRepo(client: TypedSupabaseClient): ItemsRepo {
  const items = () => client.from('items');
  return {
    async listActive() {
      const { data, error } = await items()
        .select('*')
        .eq('status', 'active')
        .order('expiry_date', { ascending: true, nullsFirst: false });
      if (error) throw new Error(error.message);
      return data;
    },
    async add(item) {
      const { data, error } = await items()
        .insert({ ...item, product_key: makeProductKey(item.name) })
        .select()
        .single();
      if (error) throw new Error(error.message);
      return data;
    },
    async addMany(list) {
      if (list.length === 0) return [];
      const { data, error } = await items()
        .insert(list.map((item) => ({ ...item, product_key: makeProductKey(item.name) })))
        .select();
      if (error) throw new Error(error.message);
      return data;
    },
    async update(id, patch) {
      const { data, error } = await items().update(patch).eq('id', id).select().single();
      if (error) throw new Error(error.message);
      return data;
    },
    async remove(id) {
      const { error } = await items().delete().eq('id', id);
      if (error) throw new Error(error.message);
    },
  };
}

/** In-memory repository, used in offline mode and in tests. */
export function memoryItemsRepo(seed: Item[] = []): ItemsRepo {
  let rows = seed.map((row) => ({ ...row }));
  let nextId = 1;
  const find = (id: string) => {
    const row = rows.find((r) => r.id === id);
    if (!row) throw new Error('Item not found');
    return row;
  };
  return {
    async listActive() {
      return rows.filter((r) => r.status === 'active').map((r) => ({ ...r }));
    },
    async add(item) {
      const row: Item = {
        ...item,
        id: `local-${nextId++}`,
        user_id: 'offline',
        product_key: makeProductKey(item.name),
        raw_name: item.raw_name ?? null,
        receipt_id: item.receipt_id ?? null,
        status: 'active',
        status_changed_at: null,
        added_at: new Date().toISOString(),
      };
      rows.push(row);
      return { ...row };
    },
    async addMany(list) {
      const added: Item[] = [];
      for (const item of list) added.push(await this.add(item));
      return added;
    },
    async update(id, patch) {
      const row = find(id);
      const statusChanged = patch.status !== undefined && patch.status !== row.status;
      Object.assign(row, patch);
      if (patch.name !== undefined) row.product_key = makeProductKey(patch.name);
      if (statusChanged) row.status_changed_at = new Date().toISOString();
      return { ...row };
    },
    async remove(id) {
      find(id);
      rows = rows.filter((r) => r.id !== id);
    },
  };
}
