// Health check for issue #1: proves the edge function runtime, secrets and the
// AI provider (OpenRouter free model) all work. Replace with real functions later.
const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl:free";

async function handle(): Promise<Response> {
  const provider = Deno.env.get("AI_PROVIDER") ?? "openrouter";
  const key = Deno.env.get("OPENROUTER_API_KEY");
  const model = Deno.env.get("AI_MODEL") ?? DEFAULT_MODEL;

  if (provider !== "openrouter" || !key) {
    return Response.json(
      { ok: false, error: "AI_PROVIDER must be 'openrouter' and OPENROUTER_API_KEY must be set" },
      { status: 500 },
    );
  }

  const res = await fetch(OPENROUTER_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "X-Title": "Smart Fridge",
    },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: "Reply with exactly: fridge ok" }],
      max_tokens: 400,
      // Free reasoning models otherwise spend the token budget thinking and return no content.
      reasoning: { enabled: false },
    }),
  });

  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    return Response.json({ ok: false, provider, model, status: res.status, detail }, { status: 502 });
  }

  const data = await res.json();
  const reply: string = data?.choices?.[0]?.message?.content ?? "";
  return Response.json({ ok: true, provider, model, reply });
}

Deno.serve(async () => {
  try {
    return await handle();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ ok: false, error: message }, { status: 500 });
  }
});
