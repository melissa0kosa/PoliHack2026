import type { Category } from './categories';
import { addDays, today } from './expiry';
import { makeProductKey, type Item } from './items';

/** A few items with expiry dates relative to today, shown in offline mode. */
export function sampleItems(from: string = today()): Item[] {
  const rows: [string, Category, number, string | null, number | null, boolean][] = [
    ['Lapte Zuzu 1.5%', 'dairy', 1, 'l', 1, false],
    ['Iaurt grecesc', 'dairy', 2, 'pcs', -1, false],
    ['Piept de pui', 'meat', 0.5, 'kg', 2, false],
    ['Spanac', 'produce', 1, 'bag', 4, false],
    ['Paste bolognese', 'ready-meals', 1, null, 2, true],
    ['Pâine integrală', 'bakery', 1, null, 3, false],
    ['Orez', 'pantry', 1, 'kg', 200, false],
  ];
  return rows.map(([name, category, quantity, unit, days, isLeftover], i) => ({
    id: `sample-${i + 1}`,
    user_id: 'offline',
    receipt_id: null,
    name,
    raw_name: null,
    product_key: makeProductKey(name),
    category,
    quantity,
    unit,
    expiry_date: days === null ? null : addDays(from, days),
    expiry_source: 'suggested',
    status: 'active',
    status_changed_at: null,
    is_leftover: isLeftover,
    added_at: new Date().toISOString(),
  }));
}
