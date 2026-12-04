import { makeProductKey } from './items';
import type { Offer } from './offers';
import type { MemoryShoppingSeed } from './shopping';

/**
 * Shopping list shown in offline mode. Matches the offline fridge in sample-items.ts
 * (Iaurt grecesc is a favourite but is in the fridge, so it is not suggested).
 */
export function sampleShopping(now: Date = new Date()): MemoryShoppingSeed {
  const at = (minutesAgo: number) => new Date(now.getTime() - minutesAgo * 60_000).toISOString();
  const favorite = (name: string, category: string) => ({
    user_id: 'offline',
    name,
    category,
    product_key: makeProductKey(name),
    created_at: at(10_000),
  });
  const offer = (name: string, store: string, title: string, price: number, oldPrice: number): Offer => ({
    productKey: makeProductKey(name),
    store,
    title,
    price,
    oldPrice,
    discountPct: Math.round((1 - price / oldPrice) * 100),
    validTo: now.toISOString().slice(0, 10),
  });
  return {
    entries: [
      {
        id: 'sample-list-1',
        user_id: 'offline',
        name: 'Ulei de măsline',
        product_key: makeProductKey('Ulei de măsline'),
        category: 'pantry',
        reason: 'manual',
        checked: false,
        created_at: at(120),
      },
      {
        id: 'sample-list-2',
        user_id: 'offline',
        name: 'Mere',
        product_key: makeProductKey('Mere'),
        category: 'produce',
        reason: 'manual',
        checked: true,
        created_at: at(600),
      },
    ],
    favorites: [
      favorite('Cafea', 'pantry'),
      favorite('Iaurt grecesc', 'dairy'),
      favorite('Ciocolată neagră', 'pantry'),
    ],
    learned: [
      { name: 'Ouă', product_key: makeProductKey('Ouă'), category: 'dairy', reason: 'runningOut', hint: null },
      {
        name: 'Salată verde',
        product_key: makeProductKey('Salată verde'),
        category: 'produce',
        reason: 'runningOut',
        hint: 'buy less',
      },
    ],
    inFridge: ['Lapte Zuzu 1.5%', 'Iaurt grecesc', 'Piept de pui', 'Spanac', 'Pâine integrală', 'Orez'].map(
      makeProductKey,
    ),
    offers: [
      offer('Cafea', 'Lidl', 'Cafea boabe 500 g', 24.99, 31.99),
      offer('Ulei de măsline', 'Kaufland', 'Ulei de măsline extravirgin 750 ml', 32.9, 41.5),
    ],
  };
}
