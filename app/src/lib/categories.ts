/** The fixed category list from the design (matches the `food_category` SQL domain). */
export const CATEGORIES = [
  'dairy',
  'meat',
  'fish',
  'produce',
  'bakery',
  'frozen',
  'pantry',
  'drinks',
  'ready-meals',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

type CategoryInfo = {
  label: string;
  emoji: string;
  /** Typical days a product of this category keeps after purchase; used as the suggested expiry. */
  shelfLifeDays: number;
};

export const CATEGORY_INFO: Record<Category, CategoryInfo> = {
  dairy: { label: 'Dairy', emoji: '🥛', shelfLifeDays: 7 },
  meat: { label: 'Meat', emoji: '🥩', shelfLifeDays: 3 },
  fish: { label: 'Fish', emoji: '🐟', shelfLifeDays: 2 },
  produce: { label: 'Fruit & veg', emoji: '🥕', shelfLifeDays: 5 },
  bakery: { label: 'Bakery', emoji: '🍞', shelfLifeDays: 4 },
  frozen: { label: 'Frozen', emoji: '🧊', shelfLifeDays: 90 },
  pantry: { label: 'Pantry', emoji: '🥫', shelfLifeDays: 180 },
  drinks: { label: 'Drinks', emoji: '🧃', shelfLifeDays: 30 },
  'ready-meals': { label: 'Ready meals', emoji: '🍱', shelfLifeDays: 3 },
  other: { label: 'Other', emoji: '🛒', shelfLifeDays: 7 },
};

/** Default expiry for a cooked leftover (design goal 5). */
export const LEFTOVER_SHELF_LIFE_DAYS = 3;

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** Category details; unknown values (e.g. from older rows) fall back to "other". */
export function categoryInfo(category: string): CategoryInfo {
  return CATEGORY_INFO[isCategory(category) ? category : 'other'];
}
