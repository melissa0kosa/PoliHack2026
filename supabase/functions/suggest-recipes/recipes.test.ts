// Run with: deno test supabase/functions/suggest-recipes/
import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import {
  buildMessages,
  type ChatMessage,
  clampMaxRecipes,
  daysUntil,
  extractJson,
  type FridgeItem,
  parseRecipes,
  RecipeError,
  suggestRecipes,
} from "./recipes.ts";

const TODAY = "2026-12-04";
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
  const complete = (messages: ChatMessage[]) => {
    calls.push(structuredClone(messages));
    const reply = replies[Math.min(calls.length - 1, replies.length - 1)];
    return Promise.resolve(reply);
  };
  return { complete, calls };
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
  assert(system.content.includes("English"));
  assert(system.content.includes("up to 3 recipes"));
  const listed = JSON.parse(user.content.slice(user.content.indexOf("[")));
  assertEquals(listed.map((i: { name: string }) => i.name), ["Iaurt", "Lapte Zuzu 1.5%", "Spanac", "Ouă", "Orez"]);
  assertEquals(listed[1].daysToExpiry, 1);
  assertEquals(listed[1].amount, "1 l");
  assertEquals(listed[4].daysToExpiry, null);
  assert(buildMessages(ITEMS, TODAY, 3, "ro")[0].content.includes("Romanian"));
});

Deno.test("extractJson accepts fenced replies and text around the object", () => {
  assertEquals(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assertEquals(extractJson('Sure! Here you go: {"a":1} Enjoy.'), { a: 1 });
  assertThrows(() => extractJson("no json here"), RecipeError);
  assertThrows(() => extractJson("{not: json}"), RecipeError);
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
  assertEquals(out.length, 1);
  assertEquals(out[0].title, "Omletă cu spanac");
  assert(!ai.calls[0][1].content.includes("Iaurt"), "expired item must not be offered");
});

Deno.test("invalid JSON is retried once, with the error explained to the model", async () => {
  const ai = mockProvider("Here are some ideas: omelette, soup.", JSON.stringify({ recipes: [recipe()] }));
  const out = await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assertEquals(ai.calls.length, 2);
  assertEquals(out.length, 1);
  const retry = ai.calls[1];
  assertEquals(retry.at(-2)?.role, "assistant");
  assert(retry.at(-1)!.content.includes("ONLY the JSON"));
});

Deno.test("two unusable replies give a RecipeError", async () => {
  const ai = mockProvider("nope", '{"recipes": []}');
  await assertRejects(() => suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete }), RecipeError);
  assertEquals(ai.calls.length, 2);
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
  assert(ai.calls[0][0].content.includes("up to 2 recipes"));
});

Deno.test("language defaults to Romanian", async () => {
  const ai = mockProvider(JSON.stringify({ recipes: [recipe()] }));
  await suggestRecipes({ items: ITEMS, today: TODAY, complete: ai.complete });
  assert(ai.calls[0][0].content.includes("Romanian"));
});
