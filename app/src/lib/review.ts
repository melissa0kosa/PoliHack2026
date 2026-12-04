import { categoryInfo, isCategory, type Category } from './categories';
import { addDays, daysUntil } from './expiry';
import type { NewItem } from './items';
import type { ParsedReceipt } from './receipt-scan';

/** One receipt line on the Review screen, before it goes into the fridge. */
export type DraftItem = {
  key: string;
  name: string;
  rawName: string;
  category: Category;
  quantity: number;
  unit: string | null;
  expiry: string;
  /** The AI was unsure about this line; highlighted until the user edits it. */
  uncertain: boolean;
  /** `manual` once the user changes the suggested date. */
  expirySource: 'suggested' | 'manual';
};

/** Receipts older than this are probably a misread date; suggestions then count from today. */
export const MAX_RECEIPT_AGE_DAYS = 30;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The date expiry suggestions count from: the purchase date when it is
 * plausible (not in the future, not older than a month), otherwise today.
 */
export function suggestionBaseDate(purchaseDate: string | null, today: string): string {
  if (!purchaseDate || !ISO_DATE.test(purchaseDate)) return today;
  const age = -(daysUntil(purchaseDate, today) ?? 0);
  return age >= 0 && age <= MAX_RECEIPT_AGE_DAYS ? purchaseDate : today;
}

/** Turns the parsed receipt into editable rows with suggested expiry dates. */
export function draftsFromReceipt(receipt: ParsedReceipt, today: string): DraftItem[] {
  const base = suggestionBaseDate(receipt.purchaseDate, today);
  return receipt.products.map((p, i) => {
    const category: Category = isCategory(p.category) ? p.category : 'other';
    const shelfLife =
      Number.isFinite(p.shelfLifeDays) && p.shelfLifeDays >= 0
        ? Math.round(p.shelfLifeDays)
        : categoryInfo(category).shelfLifeDays;
    return {
      key: `line-${i}`,
      name: (p.name || p.rawName || '').trim(),
      rawName: p.rawName ?? '',
      category,
      quantity: Number.isFinite(p.quantity) && p.quantity > 0 ? p.quantity : 1,
      unit: p.unit?.trim() || null,
      expiry: addDays(base, shelfLife),
      expirySource: 'suggested',
      uncertain: p.uncertain === true,
    };
  });
}

/** Rows ready to insert into `items`. Demo receipts (not a real uuid) are not linked. */
export function toNewItems(drafts: DraftItem[], receiptId: string | null): NewItem[] {
  const linked = receiptId && UUID.test(receiptId) ? receiptId : null;
  return drafts.map((d) => ({
    name: d.name.trim(),
    raw_name: d.rawName || null,
    receipt_id: linked,
    category: d.category,
    quantity: d.quantity,
    unit: d.unit,
    expiry_date: d.expiry,
    expiry_source: d.expirySource,
    is_leftover: false,
  }));
}
