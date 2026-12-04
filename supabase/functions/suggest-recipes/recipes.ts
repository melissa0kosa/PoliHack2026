// Zero-waste recipe suggestions (issue #9). Pure logic: prompt, validation and retry.
// The AI call is injected (`complete`, from ../_shared/ai.ts), so this file has no network
// or Supabase code and is tested with a mocked provider in recipes.test.ts.
import { type ChatMessage, type Complete, type CompleteOptions, extractJson } from "../_shared/ai.ts";

export type { ChatMessage, Complete };

export type Language = "ro" | "en";

export interface FridgeItem {
  name: string;
  category: string;
  quantity?: number | null;
  unit?: string | null;
  /** YYYY-MM-DD, or null when unknown. */
  expiryDate: string | null;
}

export interface Recipe {
  title: string;
  minutes: number;
  ingredientsOwned: string[];
  ingredientsMissing: string[];
  usesExpiring: string[];
  steps: string[];
}

/** Recipes with steps need room; a little creativity is fine. */
export const AI_OPTIONS: CompleteOptions = { maxTokens: 2500, temperature: 0.4 };

export interface SuggestOptions {
  items: FridgeItem[];
  /** YYYY-MM-DD in the user's time zone. */
  today: string;
  maxRecipes?: number;
  language?: Language;
  complete: Complete;
  /** Total attempts, including the first (default DEFAULT_ATTEMPTS). */
  attempts?: number;
}

export const EXPIRING_WITHIN_DAYS = 3;
export const DEFAULT_MAX_RECIPES = 3;
export const MAX_RECIPES_LIMIT = 5;
/** The free model sometimes gives unusable JSON twice in a row (seen in #9 testing). */
export const DEFAULT_ATTEMPTS = 3;
const DAY_MS = 86_400_000;

export class RecipeError extends Error {
  constructor(message: string, readonly lastReply?: string) {
    super(message);
    this.name = "RecipeError";
  }
}

/** Lower-cased, accent-stripped name; same rule as product_key in the database. */
export function productKey(name: string): string {
  return name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();
}

export function daysUntil(date: string, today: string): number {
  return Math.round((Date.parse(date + "T00:00:00Z") - Date.parse(today + "T00:00:00Z")) / DAY_MS);
}

export function clampMaxRecipes(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.floor(n) : DEFAULT_MAX_RECIPES;
  return Math.min(MAX_RECIPES_LIMIT, Math.max(1, v));
}

interface PromptItem {
  name: string;
  category: string;
  amount?: string;
  daysToExpiry: number | null;
}

function toPromptItems(items: FridgeItem[], today: string): PromptItem[] {
  return items
    .map((i) => ({
      name: i.name,
      category: i.category,
      amount: i.quantity != null ? `${i.quantity}${i.unit ? " " + i.unit : ""}` : undefined,
      daysToExpiry: i.expiryDate ? daysUntil(i.expiryDate, today) : null,
    }))
    .sort((a, b) => (a.daysToExpiry ?? Infinity) - (b.daysToExpiry ?? Infinity));
}

export function buildMessages(items: FridgeItem[], today: string, maxRecipes: number, language: Language): ChatMessage[] {
  const lang = language === "ro" ? "Romanian" : "English";
  const system = [
    "You are a zero-waste home cooking assistant.",
    `Suggest up to ${maxRecipes} recipes the user can cook with the food they already have.`,
    `Use items that expire within ${EXPIRING_WITHIN_DAYS} days (daysToExpiry <= ${EXPIRING_WITHIN_DAYS}) first; expired items (negative days) must not be used.`,
    "Keep missing ingredients to a minimum. Salt, pepper, oil and water are always available: do not list them.",
    `Write titles, ingredients and steps in ${lang}.`,
    ...(language === "ro"
      ? [
        "Use correct, simple Romanian with diacritics (ă, â, î, ș, ț) and common cooking words; do not invent words.",
        "Keep the user's product names exactly as given (e.g. Ouă means eggs) and never translate them into other foods.",
      ]
      : []),
    "Reply with ONLY a JSON object, no markdown, no comments, in exactly this shape:",
    '{"recipes":[{"title":"string","minutes":number,"ingredientsOwned":["item names from the list"],' +
    '"ingredientsMissing":["string"],"usesExpiring":["owned items that expire within 3 days"],"steps":["string"]}]}',
  ].join("\n");
  const user = "Food in my fridge (JSON):\n" + JSON.stringify(toPromptItems(items, today));
  return [
    { role: "system", content: system },
    { role: "user", content: user },
  ];
}

function parseJson(text: string): unknown {
  try {
    return extractJson(text);
  } catch (e) {
    throw new RecipeError(`reply is not valid JSON: ${(e as Error).message}`);
  }
}

function stringList(v: unknown, field: string): string[] {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) throw new RecipeError(`${field} must be an array`);
  return v.filter((s) => typeof s === "string").map((s) => s.trim()).filter(Boolean);
}

/** Validates the model's reply and returns clean recipes. Throws RecipeError when unusable. */
export function parseRecipes(text: string): Recipe[] {
  const data = parseJson(text) as { recipes?: unknown };
  if (!data || !Array.isArray(data.recipes)) throw new RecipeError('missing "recipes" array');
  const recipes: Recipe[] = [];
  data.recipes.forEach((raw: unknown, i: number) => {
    const r = raw as Record<string, unknown>;
    if (!r || typeof r !== "object") throw new RecipeError(`recipes[${i}] is not an object`);
    const title = typeof r.title === "string" ? r.title.trim() : "";
    if (!title) throw new RecipeError(`recipes[${i}].title is missing`);
    const minutes = typeof r.minutes === "string" ? parseInt(r.minutes, 10) : r.minutes;
    if (typeof minutes !== "number" || !Number.isFinite(minutes) || minutes <= 0) {
      throw new RecipeError(`recipes[${i}].minutes must be a positive number`);
    }
    const steps = stringList(r.steps, `recipes[${i}].steps`);
    if (steps.length === 0) throw new RecipeError(`recipes[${i}].steps is empty`);
    recipes.push({
      title,
      minutes: Math.round(minutes),
      ingredientsOwned: stringList(r.ingredientsOwned, `recipes[${i}].ingredientsOwned`),
      ingredientsMissing: stringList(r.ingredientsMissing, `recipes[${i}].ingredientsMissing`),
      usesExpiring: stringList(r.usesExpiring, `recipes[${i}].usesExpiring`),
      steps,
    });
  });
  if (recipes.length === 0) throw new RecipeError("no recipes in reply");
  return recipes;
}

/**
 * Keeps in usesExpiring only names that really are expiring items (the model sometimes
 * lists items that are fine). A name matches when one product key contains the other,
 * so "lapte" matches "Lapte Zuzu 1.5%".
 */
export function checkUsesExpiring(recipe: Recipe, items: FridgeItem[], today: string): Recipe {
  const expiring = items
    .filter((i) => i.expiryDate && (() => {
      const d = daysUntil(i.expiryDate!, today);
      return d >= 0 && d <= EXPIRING_WITHIN_DAYS;
    })())
    .map((i) => productKey(i.name));
  const matches = (name: string) => {
    const k = productKey(name);
    return k !== "" && expiring.some((e) => e.includes(k) || k.includes(e));
  };
  return { ...recipe, usesExpiring: recipe.usesExpiring.filter(matches) };
}

/** Recipes that use the most expiring items come first. */
function rank(recipes: Recipe[]): Recipe[] {
  return [...recipes].sort((a, b) => b.usesExpiring.length - a.usesExpiring.length || a.minutes - b.minutes);
}

export async function suggestRecipes(opts: SuggestOptions): Promise<Recipe[]> {
  const usable = opts.items.filter((i) => !i.expiryDate || daysUntil(i.expiryDate, opts.today) >= 0);
  if (usable.length === 0) return []; // nothing to cook with: do not spend an AI request
  const maxRecipes = clampMaxRecipes(opts.maxRecipes);
  const language: Language = opts.language === "en" ? "en" : "ro";
  const attempts = Math.max(1, opts.attempts ?? DEFAULT_ATTEMPTS);

  const messages = buildMessages(usable, opts.today, maxRecipes, language);
  let lastError: RecipeError | undefined;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const reply = await opts.complete(messages, AI_OPTIONS);
    try {
      const recipes = parseRecipes(reply).map((r) => checkUsesExpiring(r, usable, opts.today));
      return rank(recipes).slice(0, maxRecipes);
    } catch (e) {
      if (!(e instanceof RecipeError)) throw e;
      lastError = new RecipeError(e.message, reply);
      // Ask again, telling the model what was wrong.
      messages.push(
        { role: "assistant", content: reply.slice(0, 4000) },
        { role: "user", content: `That reply was not usable (${e.message}). Reply again with ONLY the JSON object in the required shape.` },
      );
    }
  }
  throw lastError ?? new RecipeError("no reply");
}
