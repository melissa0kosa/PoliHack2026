// Edge function suggest-recipes (issue #9).
// POST { maxRecipes = 3, language = "ro" | "en" }
//   → { recipes: [{ title, minutes, ingredientsOwned[], ingredientsMissing[], usesExpiring[], steps[] }] }
// Reads the caller's active items (row-level security limits them to the caller's own rows).
import { createClient } from "jsr:@supabase/supabase-js@2";
import { type FridgeItem, RecipeError, suggestRecipes } from "./recipes.ts";
import { openRouterFromEnv } from "./openrouter.ts";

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
      language: body.language === "en" ? "en" : "ro",
      // created only when a request is actually sent (no usable items → no AI call)
      complete: (messages) => openRouterFromEnv()(messages),
    });
    return json({ recipes });
  } catch (e) {
    if (e instanceof RecipeError) return json({ error: `AI reply unusable: ${e.message}` }, 502);
    throw e;
  }
}

Deno.serve(async (req) => {
  try {
    return await handle(req);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return json({ error: message }, 500);
  }
});
