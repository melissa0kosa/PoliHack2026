// Receipt photo -> clean products (issue #4). Pure logic: prompt, validation, retry.
import { type ChatMessage, type Complete, extractJson } from "../_shared/ai.ts";

export const CATEGORIES = [
  "dairy", "meat", "fish", "produce", "bakery", "frozen",
  "pantry", "drinks", "ready-meals", "other",
] as const;
export type Category = typeof CATEGORIES[number];

/** Typical shelf life (days) per category, used when the model gives none or nonsense. */
export const DEFAULT_SHELF_LIFE: Record<Category, number> = {
  dairy: 7,
  meat: 3,
  fish: 2,
  produce: 5,
  bakery: 4,
  frozen: 90,
  pantry: 180,
  drinks: 180,
  "ready-meals": 3,
  other: 30,
};

const MAX_SHELF_LIFE_DAYS = 730;
const MAX_PRODUCTS = 100;

export interface ParsedProduct {
  rawName: string;
  name: string;
  category: Category;
  quantity: number;
  unit: string | null;
  shelfLifeDays: number;
}

export interface ParsedReceipt {
  store: string | null;
  /** YYYY-MM-DD or null when not readable. */
  purchaseDate: string | null;
  products: ParsedProduct[];
}

/** The model's reply could not be turned into a valid receipt. */
export class ReceiptError extends Error {
  constructor(message: string, readonly reply?: string) {
    super(message);
    this.name = "ReceiptError";
  }
}

const SYSTEM_PROMPT = [
  "You read photos of Romanian supermarket receipts (Lidl, Kaufland, Mega Image, Carrefour, Auchan, Profi, Penny...).",
  "Return one entry for EVERY purchased line (food or not), in receipt order:",
  '- "rawName": the product text exactly as printed, e.g. "LAPTE ZUZU 1.5% 1L".',
  '- "isFood": true for food and drinks people eat or drink; false for everything else (cosmetics, hygiene, cleaning, paper, bags, tobacco, deposits, eco tax, household goods).',
  '- "name": a short clean product name in Romanian with diacritics and normal capitalisation, brand and pack size kept, e.g. "Lapte Zuzu 1.5% 1L", "Crochete de pește 450g".',
  `- "category": one of ${CATEGORIES.join(", ")}.`,
  '- "quantity" and "unit": how much was BOUGHT. Weighed items: the weight with unit "kg" (e.g. 0.402). Counted items: the number of pieces with unit "buc" ("2 X 33,99" means 2). Never use the pack size (450G, 1L) as the quantity.',
  '- "shelfLifeDays": typical days the product keeps after purchase at home (milk 7, fresh meat 3, bread 4, yogurt 14, pasta 365).',
  'Receipt layout: on Lidl, Carrefour and Kaufland the line "1,164 KG x 6,99" or "2.000 BUC x 6,09" is printed ABOVE the product it belongs to; on Auchan and Mega Image it is printed BELOW. Attach each quantity to the right product.',
  "Ignore lines that are only a barcode or number, discounts (REDUCERE), totals, VAT (TVA), payment, card, loyalty points, cashier names and the store header.",
  'Also return "store" (chain name from the header, or "COMERCIANT MEGA..." means Mega Image; null if unknown) and "purchaseDate" as YYYY-MM-DD. Romanian receipts print the DAY first: "02.09.26" and "02/09/2026" are 2 September 2026. Use null if no date is visible.',
  "Only include lines you can actually read. Do not guess products from blurry text.",
  "Reply with ONLY a JSON object, no markdown, in exactly this shape:",
  '{"store":"Lidl","purchaseDate":"2026-09-24","products":[{"rawName":"LAPTE ZUZU 1.5% 1L","isFood":true,"name":"Lapte Zuzu 1.5% 1L","category":"dairy","quantity":1,"unit":"buc","shelfLifeDays":7}]}',
  'If the image is not a receipt, reply {"store":null,"purchaseDate":null,"products":[]}.',
].join("\n");

/** Builds the chat messages for one receipt image (https or data URL). */
export function buildMessages(imageUrl: string): ChatMessage[] {
  return [
    { role: "system", content: SYSTEM_PROMPT },
    {
      role: "user",
      content: [
        { type: "text", text: "Read this receipt and return the JSON." },
        { type: "image_url", image_url: { url: imageUrl } },
      ],
    },
  ];
}

function str(v: unknown): string {
  return typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
}

function toCategory(v: unknown): Category {
  const s = str(v).toLowerCase().replace(/[\s_]+/g, "-");
  if ((CATEGORIES as readonly string[]).includes(s)) return s as Category;
  if (s === "ready-meal" || s === "readymeals") return "ready-meals";
  if (s === "drink" || s === "beverages") return "drinks";
  if (s === "vegetables" || s === "fruit" || s === "fruits") return "produce";
  return "other";
}

function toQuantity(v: unknown): number {
  const n = typeof v === "number" ? v : Number(str(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 && n < 1000 ? Math.round(n * 1000) / 1000 : 1;
}

function toUnit(v: unknown): string | null {
  const s = str(v).toLowerCase();
  if (!s || s === "null") return null;
  if (["buc", "bucata", "bucati", "pcs", "pc"].includes(s)) return "buc";
  return ["kg", "g", "l", "ml"].includes(s) ? s : null;
}

function toShelfLife(v: unknown, category: Category): number {
  const n = typeof v === "number" ? v : Number(str(v));
  return Number.isFinite(n) && n >= 1 && n <= MAX_SHELF_LIFE_DAYS ? Math.round(n) : DEFAULT_SHELF_LIFE[category];
}

function toDate(v: unknown): string | null {
  const s = str(v);
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) {
    // Romanian receipts print DD.MM.YYYY or DD/MM/YYYY.
    const ro = s.match(/^(\d{2})[./-](\d{2})[./-](\d{4})$/);
    if (ro) m = [s, ro[3], ro[2], ro[1]];
  }
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}`;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(iso) ? iso : null;
}

const NON_FOOD = /\b(punga|pungă|sacosa|sacoșă|garantie|garanție|sgr|eco ?taxa|eco ?taxă|reducere|discount|total|subtotal|tva|rest|card|numerar)\b/i;
const STORES: [RegExp, string][] = [
  [/mega/i, "Mega Image"],
  [/lidl/i, "Lidl"],
  [/kaufland/i, "Kaufland"],
  [/carrefour/i, "Carrefour"],
  [/auchan/i, "Auchan"],
  [/profi/i, "Profi"],
  [/penny/i, "Penny"],
  [/selgros/i, "Selgros"],
  [/metro/i, "Metro"],
];

/** Maps "COMERCIANT MEGA1069" or "S.C. LIDL DISCOUNT S.R.L." to the chain name. */
export function toStore(v: unknown): string | null {
  const s = str(v);
  if (!s) return null;
  return STORES.find(([re]) => re.test(s))?.[1] ?? s;
}

/** A line that is only a barcode, price or quantity, not a product name. */
const NOT_A_NAME = /^[\d\s.,x*/-]*$/i;

/** Validates and normalises the model's reply. Throws ReceiptError when unusable. */
export function parseReceipt(text: string): ParsedReceipt {
  let data: unknown;
  try {
    data = extractJson(text);
  } catch (e) {
    throw new ReceiptError(`reply is not valid JSON: ${(e as Error).message}`);
  }
  if (!data || typeof data !== "object" || !Array.isArray((data as { products?: unknown }).products)) {
    throw new ReceiptError('missing "products" array');
  }
  const d = data as { store?: unknown; purchaseDate?: unknown; products: unknown[] };

  const products: ParsedProduct[] = [];
  for (const p of d.products.slice(0, MAX_PRODUCTS)) {
    if (!p || typeof p !== "object") continue;
    const o = p as Record<string, unknown>;
    const rawName = str(o.rawName);
    const name = str(o.name) || rawName;
    if (!name || NOT_A_NAME.test(name) || o.isFood === false) continue;
    if (NON_FOOD.test(name) || NON_FOOD.test(rawName)) continue;
    const category = toCategory(o.category);
    const quantity = toQuantity(o.quantity);
    let unit = toUnit(o.unit) ?? "buc";
    // "1 g" or "1 ml" means the model copied the pack size's unit: it is one piece.
    if ((unit === "g" || unit === "ml") && quantity < 50) unit = "buc";

    // The same product on several lines (4 x Nestea) becomes one product.
    const same = products.find((x) => x.name.toLowerCase() === name.toLowerCase() && x.unit === unit);
    if (same) {
      same.quantity = Math.round((same.quantity + quantity) * 1000) / 1000;
      continue;
    }
    products.push({
      rawName: rawName || name,
      name,
      category,
      quantity,
      unit,
      shelfLifeDays: toShelfLife(o.shelfLifeDays, category),
    });
  }

  return { store: toStore(d.store), purchaseDate: toDate(d.purchaseDate), products };
}

export interface ReadReceiptOptions {
  imageUrl: string;
  complete: Complete;
  /** Total attempts, including the first. */
  attempts?: number;
}

/** Sends the receipt to the AI and returns validated products; asks again once on a bad reply. */
export async function readReceipt(opts: ReadReceiptOptions): Promise<ParsedReceipt> {
  const attempts = Math.max(1, opts.attempts ?? 2);
  const messages = buildMessages(opts.imageUrl);
  let lastError: ReceiptError | undefined;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const reply = await opts.complete(messages, { maxTokens: 4000, temperature: 0 });
    try {
      return parseReceipt(reply);
    } catch (e) {
      if (!(e instanceof ReceiptError)) throw e;
      lastError = new ReceiptError(e.message, reply);
      messages.push(
        { role: "assistant", content: reply.slice(0, 4000) },
        { role: "user", content: `That reply was not usable (${e.message}). Reply again with ONLY the JSON object in the required shape.` },
      );
    }
  }
  throw lastError ?? new ReceiptError("no reply");
}
