// Run with: deno test supabase/functions/_shared/
import { assert, assertEquals, assertRejects, assertThrows } from "jsr:@std/assert@1";
import { AiProviderError, configFromEnv, createComplete, extractJson, isDemoMode, type ProviderConfig } from "./ai.ts";

const envOf = (vars: Record<string, string>) => (name: string) => vars[name];

interface Captured {
  url: string;
  headers: Record<string, string>;
  // deno-lint-ignore no-explicit-any
  body: any;
}

/** A fake fetch that records the request and answers with `reply`. */
function fakeFetch(reply: unknown, status = 200): { fetchFn: typeof fetch; calls: Captured[] } {
  const calls: Captured[] = [];
  const fetchFn = ((url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return Promise.resolve(new Response(typeof reply === "string" ? reply : JSON.stringify(reply), { status }));
  }) as unknown as typeof fetch;
  return { fetchFn, calls };
}

const IMAGE = { type: "image_url" as const, image_url: { url: "data:image/jpeg;base64,QUJD" } };

Deno.test("configFromEnv defaults to openrouter with its free vision model", () => {
  const cfg = configFromEnv(envOf({ OPENROUTER_API_KEY: "k" }));
  assertEquals(cfg, { provider: "openrouter", apiKey: "k", model: "nvidia/nemotron-3.5-super-vl:free" });
});

Deno.test("configFromEnv uses AI_MODEL when set", () => {
  const cfg = configFromEnv(envOf({ AI_PROVIDER: "openrouter", OPENROUTER_API_KEY: "k", AI_MODEL: "x/y:free" }));
  assertEquals(cfg.model, "x/y:free");
});

Deno.test("configFromEnv rejects unknown providers and missing keys", () => {
  assertThrows(() => configFromEnv(envOf({ AI_PROVIDER: "gemini" })), AiProviderError, "unknown AI_PROVIDER");
  assertThrows(() => configFromEnv(envOf({ AI_PROVIDER: "claude" })), AiProviderError, "ANTHROPIC_API_KEY");
});

Deno.test("isDemoMode is only true for DEMO_MODE=true", () => {
  assert(isDemoMode(envOf({ DEMO_MODE: "true" })));
  assert(isDemoMode(envOf({ DEMO_MODE: " TRUE " })));
  assert(!isDemoMode(envOf({ DEMO_MODE: "false" })));
  assert(!isDemoMode(envOf({})));
});

Deno.test("openrouter: sends OpenAI-style request with reasoning off and returns the text", async () => {
  const cfg: ProviderConfig = { provider: "openrouter", apiKey: "secret", model: "m:free" };
  const { fetchFn, calls } = fakeFetch({ choices: [{ message: { content: "hello" } }] });
  const reply = await createComplete(cfg, fetchFn)(
    [{ role: "system", content: "sys" }, { role: "user", content: [{ type: "text", text: "hi" }, IMAGE] }],
    { maxTokens: 123 },
  );
  assertEquals(reply, "hello");
  assertEquals(calls[0].url, "https://openrouter.ai/api/v1/chat/completions");
  assertEquals(calls[0].headers.Authorization, "Bearer secret");
  assertEquals(calls[0].body.model, "m:free");
  assertEquals(calls[0].body.max_tokens, 123);
  assertEquals(calls[0].body.reasoning, { enabled: false });
  assertEquals(calls[0].body.messages[1].content[1], IMAGE);
});

Deno.test("github: no OpenRouter-only fields", async () => {
  const cfg: ProviderConfig = { provider: "github", apiKey: "t", model: "openai/gpt-4.1-mini" };
  const { fetchFn, calls } = fakeFetch({ choices: [{ message: { content: "ok" } }] });
  await createComplete(cfg, fetchFn)([{ role: "user", content: "hi" }]);
  assertEquals(calls[0].url, "https://models.github.ai/inference/chat/completions");
  assertEquals(calls[0].body.reasoning, undefined);
});

Deno.test("claude: moves system prompt out and converts data-URL images", async () => {
  const cfg: ProviderConfig = { provider: "claude", apiKey: "ak", model: "claude-haiku-5-5" };
  const { fetchFn, calls } = fakeFetch({ content: [{ type: "text", text: "{\"a\":1}" }] });
  const reply = await createComplete(cfg, fetchFn)([
    { role: "system", content: "be precise" },
    { role: "user", content: [{ type: "text", text: "read" }, IMAGE] },
  ]);
  assertEquals(reply, "{\"a\":1}");
  assertEquals(calls[0].url, "https://api.anthropic.com/v1/messages");
  assertEquals(calls[0].headers["x-api-key"], "ak");
  assertEquals(calls[0].body.system, "be precise");
  assertEquals(calls[0].body.messages.length, 1);
  assertEquals(calls[0].body.messages[0].content[1], {
    type: "image",
    source: { type: "base64", media_type: "image/jpeg", data: "QUJD" },
  });
});

Deno.test("HTTP errors and empty replies become AiProviderError", async () => {
  const cfg: ProviderConfig = { provider: "openrouter", apiKey: "k", model: "m" };
  const err = await assertRejects(
    () => createComplete(cfg, fakeFetch({ error: "rate limited" }, 429).fetchFn)([{ role: "user", content: "x" }]),
    AiProviderError,
  );
  assertEquals((err as AiProviderError).status, 429);
  await assertRejects(
    () => createComplete(cfg, fakeFetch({ choices: [{ message: { content: null } }] }).fetchFn)([{ role: "user", content: "x" }]),
    AiProviderError,
    "empty reply",
  );
  await assertRejects(
    () => createComplete(cfg, fakeFetch("OK\r\n").fetchFn)([{ role: "user", content: "x" }]),
    AiProviderError,
    "non-JSON",
  );
});

Deno.test("extractJson handles fences and surrounding prose", () => {
  assertEquals(extractJson("```json\n{\"a\":1}\n```"), { a: 1 });
  assertEquals(extractJson("Sure! {\"a\":{\"b\":2}} hope that helps"), { a: { b: 2 } });
  assertThrows(() => extractJson("no json here"), SyntaxError);
});
