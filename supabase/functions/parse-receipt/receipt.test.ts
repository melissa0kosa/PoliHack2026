// Run with: deno test supabase/functions/parse-receipt/  (never calls the real AI)
import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import type { ChatMessage, Complete } from "../_shared/ai.ts";
import { buildMessages, DEFAULT_SHELF_LIFE, type ParsedProduct, parseReceipt, readReceipt, ReceiptError, toStore } from "./receipt.ts";
import demo from "./fixtures/demo-receipt.json" with { type: "json" };

const IMG = "data:image/jpeg;base64,QUJD";

const reply = (products: unknown[], extra: Record<string, unknown> = {}) =>
  JSON.stringify({ store: "Lidl", purchaseDate: "2026-12-03", products, ...extra });

const milk: ParsedProduct = { rawName: "LAPTE ZUZU 1.5% 1L", name: "Lapte Zuzu 1.5%", category: "dairy", quantity: 1, unit: "l", shelfLifeDays: 7, uncertain: false };

Deno.test("buildMessages sends the image to the model", () => {
  const msgs = buildMessages(IMG);
  assertEquals(msgs[0].role, "system");
  const parts = msgs[1].content as { type: string }[];
  assertEquals(parts.map((p) => p.type), ["text", "image_url"]);
});

Deno.test("parseReceipt keeps a clean product as is", () => {
  const r = parseReceipt(reply([milk]));
  assertEquals(r, { store: "Lidl", purchaseDate: "2026-12-03", products: [milk] });
});

Deno.test("parseReceipt accepts fenced JSON with prose around it", () => {
  const r = parseReceipt("Here you go:\n```json\n" + reply([milk]) + "\n```");
  assertEquals(r.products.length, 1);
});

Deno.test("parseReceipt drops non-food lines the model let through", () => {
  const r = parseReceipt(reply([
    milk,
    { rawName: "PUNGA RAFIE", name: "Pungă", category: "other" },
    { rawName: "GARANTIE SGR", name: "Garanție SGR", category: "other" },
    { rawName: "TOTAL", name: "Total", category: "other" },
  ]));
  assertEquals(r.products.map((p) => p.name), ["Lapte Zuzu 1.5%"]);
});

Deno.test("parseReceipt repairs bad fields instead of failing", () => {
  const r = parseReceipt(reply([
    { rawName: "  CASCAVAL   RUCAR ", category: "Dairy", quantity: "0,412", unit: "KG", shelfLifeDays: -5 },
    { name: "Suc portocale", category: "beverages", quantity: 0, unit: "bottle", shelfLifeDays: "abc" },
    { name: "Mere", category: "fruit", unit: "bucati" },
    { name: "Ceva", category: "spaceship" },
  ]));
  assertEquals(r.products[0], {
    rawName: "CASCAVAL RUCAR", name: "CASCAVAL RUCAR", category: "dairy",
    quantity: 0.412, unit: "kg", shelfLifeDays: DEFAULT_SHELF_LIFE.dairy, uncertain: false,
  });
  assertEquals(r.products[1].category, "drinks");
  assertEquals(r.products[1].quantity, 1);
  assertEquals(r.products[1].unit, "buc");
  assertEquals(r.products[1].shelfLifeDays, DEFAULT_SHELF_LIFE.drinks);
  assertEquals(r.products[2].category, "produce");
  assertEquals(r.products[2].unit, "buc");
  assertEquals(r.products[3].category, "other");
});

Deno.test("parseReceipt skips entries with no name and non-objects", () => {
  const r = parseReceipt(reply([null, "x", { category: "dairy" }, milk]));
  assertEquals(r.products.length, 1);
});

Deno.test("parseReceipt normalises dates and store", () => {
  assertEquals(parseReceipt(reply([], { purchaseDate: "03.12.2026" })).purchaseDate, "2026-12-03");
  assertEquals(parseReceipt(reply([], { purchaseDate: "2026-02-31" })).purchaseDate, null);
  assertEquals(parseReceipt(reply([], { purchaseDate: "ieri" })).purchaseDate, null);
  assertEquals(parseReceipt(reply([], { store: "  " })).store, null);
});

Deno.test("parseReceipt returns no products for a non-receipt", () => {
  assertEquals(parseReceipt('{"store":null,"purchaseDate":null,"products":[]}').products, []);
});

Deno.test("parseReceipt rejects replies without a products array", () => {
  assertThrows(() => parseReceipt("I cannot read this image."), ReceiptError, "not valid JSON");
  assertThrows(() => parseReceipt('{"items":[]}'), ReceiptError, "products");
});

Deno.test("readReceipt retries once with the error, then succeeds", async () => {
  const seen: ChatMessage[][] = [];
  const replies = ["sorry, no json", reply([milk])];
  const complete: Complete = (messages) => {
    seen.push([...messages]);
    return Promise.resolve(replies.shift()!);
  };
  const r = await readReceipt({ imageUrl: IMG, complete });
  assertEquals(r.products, [milk]);
  assertEquals(seen.length, 2);
  assert(String(seen[1].at(-1)!.content).includes("not usable"));
});

Deno.test("readReceipt gives up after the allowed attempts", async () => {
  let calls = 0;
  const complete: Complete = () => {
    calls++;
    return Promise.resolve("still no json");
  };
  await assertRejects(() => readReceipt({ imageUrl: IMG, complete, attempts: 2 }), ReceiptError);
  assertEquals(calls, 2);
});

Deno.test("demo fixture passes validation unchanged", () => {
  assertEquals(parseReceipt(JSON.stringify(demo)) as unknown, demo as unknown);
});

Deno.test("parseReceipt drops lines the model marks as not food", () => {
  const r = parseReceipt(reply([
    milk,
    { rawName: "GEL DUS PAMPER720", isFood: false, name: "Gel de duș", category: "other" },
    { rawName: "MARLBORO TUNE XL", isFood: false, name: "Marlboro", category: "other" },
    { rawName: "ECO TAXA", name: "Eco taxă", category: "other" },
  ]));
  assertEquals(r.products.map((p) => p.name), ["Lapte Zuzu 1.5%"]);
});

Deno.test("parseReceipt drops barcode and price-only lines", () => {
  const r = parseReceipt(reply([milk, { rawName: "594906501819", name: "594906501819" }, { name: "2 X 33,99" }]));
  assertEquals(r.products.length, 1);
});

Deno.test("parseReceipt treats a copied pack-size unit as one piece", () => {
  const r = parseReceipt(reply([{ rawName: "CROCHETE PESTE450G", name: "Crochete de pește 450g", category: "fish", quantity: 1, unit: "g" }]));
  assertEquals([r.products[0].quantity, r.products[0].unit], [1, "buc"]);
});

Deno.test("parseReceipt merges the same product on several lines", () => {
  const nestea = { rawName: "NESTEA PRUNE 1,5L", name: "Nestea Prune 1,5L", category: "drinks", quantity: 1, unit: "buc" };
  const meat = { rawName: "TBONE MANZAT BLACK", name: "T-bone de vită", category: "meat", unit: "kg" };
  const r = parseReceipt(reply([nestea, nestea, nestea, nestea, { ...meat, quantity: 0.402 }, { ...meat, quantity: 0.428 }]));
  assertEquals(r.products.map((p) => [p.name, p.quantity]), [["Nestea Prune 1,5L", 4], ["T-bone de vită", 0.83]]);
});

Deno.test("toStore maps receipt headers to chain names", () => {
  assertEquals(toStore("COMERCIANT MEGA1069"), "Mega Image");
  assertEquals(toStore("S.C. LIDL DISCOUNT S.R.L."), "Lidl");
  assertEquals(toStore("HYPERMARCHE AUCHAN"), "Auchan");
  assertEquals(toStore("Magazin Local"), "Magazin Local");
  assertEquals(toStore("  "), null);
});

Deno.test("parseReceipt keeps the uncertain flag, also when merging lines", () => {
  const blurry = { rawName: "SN?TEL PUI", name: "Șnițel din piept de pui", category: "meat", quantity: 1, unit: "buc", uncertain: true };
  const clear = { ...blurry, rawName: "SNITEL PUI", uncertain: false };
  const r = parseReceipt(reply([milk, clear, blurry, { ...milk, name: "Iaurt", uncertain: "yes" }]));
  assertEquals(r.products.map((p) => [p.name, p.uncertain]), [
    ["Lapte Zuzu 1.5%", false], ["Șnițel din piept de pui", true], ["Iaurt", false],
  ]);
});

Deno.test("a product listed under its quantity line and its name is counted once", () => {
  const onion = { name: "Ceapă galbenă", category: "produce", quantity: 0.616, unit: "kg" };
  const grapes = { name: "Struguri negri", category: "produce", quantity: 0.878, unit: "kg" };
  const r = parseReceipt(reply([
    { ...onion, rawName: "0.616 KG x 2.79" },
    { ...onion, rawName: "Ceapa galbena" },
    { ...grapes, rawName: "Struguri negri" },
    { ...grapes, rawName: "0.878 KG x 4.99" },
    { ...milk, rawName: "1,000 BUC x 6,99" },
  ]));
  assertEquals(r.products.map((p) => [p.rawName, p.quantity]), [
    ["Ceapa galbena", 0.616],
    ["Struguri negri", 0.878],
    ["Lapte Zuzu 1.5%", 1],
  ]);
});

Deno.test("real repeated lines are still added up", () => {
  const r = parseReceipt(reply([{ ...milk, rawName: "ZUZU 1L" }, { ...milk, rawName: "ZUZU 1L" }]));
  assertEquals(r.products[0].quantity, 2);
});

Deno.test("products in category other are flagged for the user to check", () => {
  const r = parseReceipt(reply([{ rawName: "OALA PT UNTURA 30L", name: "Oală pentru untură 30L", category: "other" }]));
  assertEquals(r.products[0].uncertain, true);
});

Deno.test("a bare weight as rawName also counts as a quantity line", () => {
  const olives = { name: "Mix măsline", category: "pantry", quantity: 0.321, unit: "kg" };
  const r = parseReceipt(reply([{ ...olives, rawName: "0.321" }, { ...olives, rawName: "MIX MASLINE" }]));
  assertEquals(r.products.map((p) => [p.rawName, p.quantity]), [["MIX MASLINE", 0.321]]);
});
