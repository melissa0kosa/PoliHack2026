import type { TypedSupabaseClient } from './supabase';

/**
 * Store offers for shopping list items (issue #14).
 * Offers come from the `offers` table (a hand-made weekly list for the hackathon)
 * through the `find_offers` database function.
 */

export type Offer = {
  productKey: string;
  store: string;
  title: string;
  price: number;
  oldPrice: number | null;
  discountPct: number | null;
  validTo: string;
};

type OffersClient = Pick<TypedSupabaseClient, 'rpc'>;

/**
 * The best current offer for each product key (biggest discount first, as returned
 * by find_offers). Products without an offer are missing from the map.
 * Offers are a nice-to-have: on any error this returns an empty map.
 */
export async function fetchBestOffers(
  client: OffersClient | null,
  productKeys: string[],
): Promise<Map<string, Offer>> {
  const best = new Map<string, Offer>();
  const keys = [...new Set(productKeys.filter(Boolean))];
  if (!client || keys.length === 0) return best;

  try {
    const { data, error } = await client.rpc('find_offers', { p_product_keys: keys });
    if (error || !data) return best;
    for (const row of data) {
      if (best.has(row.product_key)) continue;
      best.set(row.product_key, {
        productKey: row.product_key,
        store: row.store,
        title: row.title,
        price: Number(row.price),
        oldPrice: row.old_price === null ? null : Number(row.old_price),
        discountPct: row.discount_pct,
        validTo: row.valid_to,
      });
    }
  } catch {
    // Offers are optional; the shopping list still works without them.
  }
  return best;
}

/** "5,49 lei" (Romanian decimal comma). */
export function formatLei(amount: number): string {
  return `${amount.toFixed(2).replace('.', ',')} lei`;
}

/** Short label for a shopping list row, e.g. "Reducere la Lidl: 5,49 lei (−21%)". */
export function offerLabel(offer: Offer): string {
  const discount = offer.discountPct ? ` (−${offer.discountPct}%)` : '';
  return `Reducere la ${offer.store}: ${formatLei(offer.price)}${discount}`;
}
