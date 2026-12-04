// Edge function suggest-recipes (issue #9).
// POST { maxRecipes = 3, language = "ro" | "en" }
//   → { recipes: [{ title, minutes, ingredientsOwned[], ingredientsMissing[], usesExpiring[], steps[] }] }
// Reads the caller's active items (row-level security limits them to the caller's own rows).
// DEMO_MODE=true: answers with the saved replies in fixtures/ instead of calling the AI;
// they still go through the same validation and expiry checks.
import { createClient } from "jsr:@supabase/supabase-js@2";
import { AiProviderError, type Complete, completeFromEnv, isDemoMode } from "../_shared/ai.ts";
import { type FridgeItem, type Language, RecipeError, suggestRecipes } from "./recipes.ts";
import demoRo from "./fixtures/recipes.ro.json" with { type: "json" };
import demoEn from "./fixtures/recipes.en.json" with { type: "json" };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

/** Today's date (YYYY-MM-DD) in Romania, where the users are. */
function todayInRomania(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Bucharest" }).format(new Date());
}

/** The AI, or the saved demo reply. Created only when a request is actually sent. */
function completeFor(language: Language): Complete {
  if (isDemoMode()) {
    const reply = JSON.stringify(language === "en" ? demoEn : demoRo);
    return () => Promise.resolve(reply);
  }
  return (messages, options) => completeFromEnv()(messages, options);
}

async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "use POST" }, 405);

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "not signed in" }, 401);

  let body: { maxRecipes?: unknown; language?: unknown } = {};
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return json({ error: "body must be JSON" }, 400);
  }
  const language: Language = body.language === "en" ? "en" : "ro";

  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: authHeader } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (userError || !userData.user) return json({ error: "not signed in" }, 401);

  const { data: rows, error } = await supabase
    .from("items")
    .select("name, category, quantity, unit, expiry_date")
    .eq("status", "active");
  if (error) return json({ error: `could not read items: ${error.message}` }, 500);

  const items: FridgeItem[] = (rows ?? []).map((r) => ({
    name: r.name,
    category: r.category,
    quantity: r.quantity,
    unit: r.unit,
    expiryDate: r.expiry_date,
  }));

  try {
    const recipes = await suggestRecipes({
      items,
      today: todayInRomania(),
      maxRecipes: typeof body.maxRecipes === "number" ? body.maxRecipes : undefined,
      language,
      complete: completeFor(language),
    });
    return json({ recipes });
  } catch (e) {
    if (e instanceof RecipeError) return json({ error: "could not get recipes, try again" }, 502);
    if (e instanceof AiProviderError) {
      const busy = e.status === 429;
      return json({ error: busy ? "AI is busy, try again in a minute" : "AI provider failed" }, busy ? 503 : 502);
    }
    throw e;
  }
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    console.error("suggest-recipes failed", err);
    return json({ error: "internal error" }, 500);
  }
});
