// Minimal OpenRouter call for suggest-recipes, same settings as functions/health.
// TEMPORARY: replace with the shared adapter `../_shared/ai.ts` once #4 adds it.
import type { ChatMessage, Complete } from "./recipes.ts";

const OPENROUTER_URL = "https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_MODEL = "nvidia/nemotron-3.5-super-vl:free";

export function openRouterFromEnv(): Complete {
  const provider = Deno.env.get("AI_PROVIDER") ?? "openrouter";
  const key = Deno.env.get("OPENROUTER_API_KEY");
  const model = Deno.env.get("AI_MODEL") ?? DEFAULT_MODEL;
  if (provider !== "openrouter" || !key) {
    throw new Error("AI_PROVIDER must be 'openrouter' and OPENROUTER_API_KEY must be set");
  }

  return async (messages: ChatMessage[]) => {
    const res = await fetch(OPENROUTER_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "X-Title": "Smart Fridge",
      },
      body: JSON.stringify({
        model,
        messages,
        // Recipes with steps need room; free reasoning models also need reasoning off
        // or they spend the budget thinking and return no content.
        max_tokens: 2500,
        temperature: 0.4,
        reasoning: { enabled: false },
      }),
    });
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300);
      throw new Error(`AI provider error ${res.status}: ${detail}`);
    }
    const data = await res.json();
    return data?.choices?.[0]?.message?.content ?? "";
  };
}
