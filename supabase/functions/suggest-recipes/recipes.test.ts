// Run with: deno test supabase/functions/suggest-recipes/
import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import type { CompleteOptions } from "../_shared/ai.ts";
import demoRo from "./fixtures/recipes.ro.json" with { type: "json" };
import demoEn from "./fixtures/recipes.en.json" with { type: "json" };
import {
  AI_OPTIONS,
  buildMessages,
  type ChatMessage,
  clampMaxRecipes,
  daysUntil,
  type FridgeItem,
  parseRecipes,
  RecipeError,
  suggestRecipes,
} from "./recipes.ts";

const TODAY = "2026-12-04";
/** Text of a chat message (the shared adapter also allows image parts). */
const text = (m: ChatMessage | undefined): string => (typeof m?.content === "string" ? m.content : "");
const ITEMS: FridgeItem[] = [
  { name: "Lapte Zuzu 1.5%", category: "dairy", quantity: 1, unit: "l", expiryDate: "2026-12-05" },
  { name: "Ouă", category: "dairy", quantity: 6, unit: "buc", expiryDate: "2026-12-20" },
  { name: "Spanac", category: "produce", expiryDate: "2026-12-06" },
  { name: "Iaurt", category: "dairy", expiryDate: "2026-12-01" }, // expired
  { name: "Orez", category: "pantry", expiryDate: null },
];

const recipe = (over: Record<string, unknown> = {}) => ({
  title: "Omletă cu spanac",
  minutes: 15,
  ingredientsOwned: ["Ouă", "Spanac", "Lapte"],
  ingredientsMissing: [],
  usesExpiring: ["Spanac", "lapte"],
  steps: ["Bate ouăle cu laptele.", "Adaugă spanacul și gătește 5 minute."],
  ...over,
});

/** Mocked provider: returns the given replies in order and records what it was sent. */
function mockProvider(...replies: string[]) {
  const calls: ChatMessage[][] = [];
  const options: (CompleteOptions | undefined)[] = [];
  const complete = (messages: ChatMessage[], opts?: CompleteOptions) => {
    calls.push(structuredClone(messages));
    options.push(opts);
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    return Promise.resolve(reply);
  };
  return { complete, calls, options };
}

Deno.test("daysUntil counts calendar days", () => {
  assertEquals(daysUntil("2026-12-05", TODAY), 1);
  assertEquals(daysUntil("2026-12-01", TODAY), -3);
  assertEquals(daysUntil("2027-01-04", TODAY), 31);
});

Deno.test("clampMaxRecipes defaults to 3 and stays between 1 and 5", () => {
  assertEquals(clampMaxRecipes(undefined), 3);
  assertEquals(clampMaxRecipes(0), 1);
  assertEquals(clampMaxRecipes(99), 5);
  assertEquals(clampMaxRecipes(2.7), 2);
});

Deno.test("prompt lists items soonest-expiring first with daysToExpiry and asks for the language", () => {
  const [system, user] = buildMessages(ITEMS, TODAY, 3, "en");
  assert(text(system).includes("English"));
  assert(text(system).includes("up to 3 recipes"));
  const listed = JSON.parse(text(user).slice(text(user).indexOf("[")));
  assertEquals(listed.map((i: { name: string }) => i.name), ["Iaurt", "Lapte Zuzu 1.5%", "Spanac", "Ouă", "Orez"]);
  assertEquals(listed[1].daysToExpiry, 1);
  assertEquals(listed[1].amount, "1 l");
  assertEquals(listed[4].daysToExpiry, null);
  assert(text(buildMessages(ITEMS, TODAY, 3, "ro")[0]).includes("Romanian"));
});

Deno.test("replies wrapped in a fence or prose are accepted; non-JSON is a RecipeError", () => {
  const body = JSON.stringify({ recipes: [recipe()] });
  assertEquals(parseRecipes("```json\n" + body + "\n```")[0].title, "Omletă cu spanac");
  assertEquals(parseRecipes("Sure! Here you go: " + body + " Enjoy.")[0].title, "Omletă cu spanac");
  assertThrows(() => parseRecipes("no json here"), RecipeError);
  assertThrows(() => parseRecipes("{not: json}"), RecipeError);
});

Deno.test("parseRecipes validates the shape", () => {
  const ok = parseRecipes(JSON.stringify({ recipes: [recipe({ minutes: "20" })] }));
  assertEquals(ok[0].minutes, 20);
  assertThrows(() => parseRecipes('{"recipes": []}'), RecipeError, "no recipes");
  assertThrows(() => parseRecipes('{"meals": []}'), RecipeError, "recipes");
  assertThrows(() => parseRecipes(JSON.stringify({ recipes: [recipe({ title: "" })] })), RecipeError, "title");
  assertThrows(() => parseRecipes(JSON.stringify({ recipes: [recipe({ minutes: -5 })] })), RecipeError, "minutes");
  assertThrows(() => parseRecipes(JSON.stringify({ recipes: [recipe({ steps: [] })] })), RecipeError, "steps");
  assertThrows(() => parseRecipes(JSON.stringify({ recipes: [recipe({ ingredientsOwned: "eggs" })] })), RecipeError, "array");
});

Deno.test("valid reply on first try: one AI call, expired items not sent", async () => {
  const ai = mockProvider(JSON.stringify({ recipes: [recipe()] }));
  const out = await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assertEquals(ai.calls.length, 1);
  assertEquals(ai.options[0], AI_OPTIONS);
  assertEquals(out.length, 1);
  assertEquals(out[0].title, "Omletă cu spanac");
  assert(!text(ai.calls[0][1]).includes("Iaurt"), "expired item must not be offered");
});

Deno.test("invalid JSON is retried once, with the error explained to the model", async () => {
  const ai = mockProvider("Here are some ideas: omelette, soup.", JSON.stringify({ recipes: [recipe()] }));
  const out = await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assertEquals(ai.calls.length, 2);
  assertEquals(out.length, 1);
  const retry = ai.calls[1];
  assertEquals(retry.at(-2)?.role, "assistant");
  assert(text(retry.at(-1)).includes("ONLY the JSON"));
});

Deno.test("two unusable replies are retried; the third try can still succeed", async () => {
  const ai = mockProvider("nope", '{"recipes": []}', JSON.stringify({ recipes: [recipe()] }));
  const out = await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assertEquals(ai.calls.length, 3);
  assertEquals(out.length, 1);
});

Deno.test("three unusable replies give a RecipeError", async () => {
  const ai = mockProvider("nope", '{"recipes": []}', "still nope");
  await assertRejects(() => suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete }), RecipeError);
  assertEquals(ai.calls.length, 3);
});

Deno.test("Romanian prompt asks for correct Romanian and keeps product names", () => {
  const [ro] = buildMessages(ITEMS, TODAY, 3, "ro");
  assert(text(ro).includes("do not invent words"));
  assert(text(ro).includes("Ouă means eggs"));
  const [en] = buildMessages(ITEMS, TODAY, 3, "en");
  assert(!text(en).includes("do not invent words"));
});

Deno.test("provider failures are not retried as bad JSON", async () => {
  const complete = () => Promise.reject(new Error("AI provider error 429"));
  await assertRejects(() => suggestRecipes({ items: ITEMS, today: TODAY, complete }), Error, "429");
});

Deno.test("no usable items: no AI call and no recipes", async () => {
  const ai = mockProvider("should not be called");
  const out = await suggestRecipes({
    items: [{ name: "Iaurt", category: "dairy", expiryDate: "2026-12-01" }],
    today: TODAY,
    complete: ai.complete,
  });
  assertEquals(out, []);
  assertEquals(ai.calls.length, 0);
});

Deno.test("usesExpiring keeps only items that really expire within 3 days", async () => {
  const ai = mockProvider(JSON.stringify({ recipes: [recipe({ usesExpiring: ["Spanac", "lapte", "Ouă", "Orez", "Iaurt"] })] }));
  const [r] = await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assertEquals(r.usesExpiring, ["Spanac", "lapte"]);
});

Deno.test("results are capped at maxRecipes and ranked by expiring items used", async () => {
  const ai = mockProvider(JSON.stringify({
    recipes: [
      recipe({ title: "Orez simplu", usesExpiring: [], minutes: 20 }),
      recipe({ title: "Supă de spanac", usesExpiring: ["Spanac"], minutes: 30 }),
      recipe({ title: "Omletă", usesExpiring: ["Spanac", "Lapte"], minutes: 15 }),
    ],
  }));
  const out = await suggestRecipes({ items: ITEMS, today: TODAY, maxRecipes: 2, complete: ai.complete });
  assertEquals(out.map((r) => r.title), ["Omletă", "Supă de spanac"]);
  assert(text(ai.calls[0][0]).includes("up to 2 recipes"));
});

Deno.test("language defaults to Romanian", async () => {
  const ai = mockProvider(JSON.stringify({ recipes: [recipe()] }));
  await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assert(text(ai.calls[0][0]).includes("Romanian"));
});

// The demo fridge from supabase/seed.sql, as it looks on any day.
const DEMO_FRIDGE: FridgeItem[] = [
  ["Lapte Zuzu 1.5%", "dairy", 1], ["Pâine albă", "bakery", 1], ["Piept de pui", "meat", 1],
  ["Iaurt grecesc", "dairy", 1], ["Spanac", "produce", 1], ["Roșii cherry", "produce", 2],
  ["Ciorbă de legume", "ready-meals", 2], ["Smântână", "dairy", 3], ["Ouă", "dairy", 11],
  ["Cașcaval", "dairy", 12], ["Orez", "pantry", 300], ["Paste penne", "pantry", 400],
].map(([name, category, days]) => ({
  name: name as string,
  category: category as string,
  expiryDate: new Date(Date.parse(TODAY) + (days as number) * 86_400_000).toISOString().slice(0, 10),
}));

for (const [lang, fixture] of [["ro", demoRo], ["en", demoEn]] as const) {
  Deno.test(`DEMO_MODE fixture (${lang}) is valid and its expiring items match the demo fridge`, async () => {
    const ai = mockProvider(JSON.stringify(fixture));
    const out = await suggestRecipes({ items: DEMO_FRIDGE, today: TODAY, language: lang, complete: ai.complete });
    assertEquals(out.length, 3);
    for (const [i, r] of out.entries()) {
      const saved = fixture.recipes.find((f) => f.title === r.title)!;
      assertEquals(r.usesExpiring, saved.usesExpiring, `recipe ${i}: every usesExpiring item expires within 3 days`);
    }
  });
}
