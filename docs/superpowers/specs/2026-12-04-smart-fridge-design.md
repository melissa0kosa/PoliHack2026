# Smart Fridge — Design

Date: 2026-12-04 · Status: stack changed to Expo + Supabase + free AI via OpenRouter (no paid services)

## Intent

A mobile app that cuts household food waste with as little typing as possible
(hackathon theme: *zero-friction living*). The user scans a store receipt, the app
builds a fridge inventory, tracks expiry dates, suggests meals that use what is about
to expire, and builds a shopping list that learns from what the user actually buys,
eats and throws away.

Why it matters: EU households waste about 69 kg of food per person per year (Eurostat,
2024 data). The pitch is "you never type a product name": the receipt does the data entry.

## Goals (MVP for the hackathon)

1. **Receipt scan → inventory.** Photograph a receipt; an AI vision model turns each line
   (e.g. `LAPTE ZUZU 1.5% 1L`) into a clean product with category and quantity.
   For each product the app asks for the expiry date, pre-filled with a suggested date
   from the category's typical shelf life, so most products take one tap.
   Products can also be added manually.
2. **Meal recommendations.** Recipes built from products the user owns, ranked so the
   ones about to expire are used first (zero-waste).
3. **Smart shopping list.** Suggestions learned from the user's history (how often a
   product is bought, whether it runs out or gets thrown away), plus **favourite
   products** that the user stars.
4. **Expiry reminders.** One daily local notification about items expiring soon.
5. **Leftovers.** A cooked dish can be added as a leftover with a short default expiry
   (3 days, editable).

## Non-goals (for the hackathon)

- Real supermarket integrations (Mega Image, Lidl, Kaufland…). None offers a public API.
  Discounted offers may be shown from a hand-made mock file as a stretch goal.
- Family / shared households, barcode databases, nutrition tracking.
- App store releases. We demo through Expo Go on our own phones.

## Anti-goals

- Anything that needs a credit card or a paid plan.
- Typing-heavy flows. If adding a receipt takes longer than ~1 minute, we failed.
- Notification spam.
- AI API keys inside the app bundle.

## Approaches considered

| Approach | Trade-off | Decision |
| --- | --- | --- |
| Flutter + Firebase + Claude in Cloud Functions | Needs the Blaze plan (card) and paid Claude credits | Dropped: requires payment |
| Flutter + Firebase free plan + Gemini via Firebase AI Logic | Free, but team does not want Gemini; logic all in app | Not chosen |
| **Expo (React Native, TypeScript) + Supabase free plan + free vision model via OpenRouter** | Free with no card; AI key stays in Edge Function secrets; Postgres suits expiry and history queries; Expo Go runs on phones without Android Studio | **Chosen** |

## Architecture

```
Expo app (React Native + TypeScript, tested on phones with Expo Go)
  ├─ Supabase Auth (anonymous sign-in)
  ├─ Supabase Postgres (items, receipts, favourites, shopping list) with row-level security
  ├─ Supabase Storage (receipt photos, private bucket)
  ├─ expo-notifications (daily local reminder, scheduled on the phone)
  └─ Supabase Edge Functions (Deno, TypeScript)
        ├─ parse-receipt   → AI provider → products JSON
        ├─ suggest-recipes → AI provider → recipes JSON
        └─ _shared/ai.ts   → one adapter: openrouter | github | groq | claude, chosen by AI_PROVIDER
```

**AI provider.** Default `openrouter`: a free vision-capable model on OpenRouter (model ids
end in `:free`; default `nvidia/nemotron-3.5-super-vl:free`, set by the `AI_MODEL` secret;
no card, about 50 requests/day). GitHub Models was tried first, but on 2026-12-04 its API
answered every request with a plain `OK` and no output. `github`, `groq` and `claude` stay
as adapter options in case the team gets other access; switching is one secret.
Free reasoning models need `reasoning: { enabled: false }` and a generous `max_tokens`
(e.g. 400+), otherwise they spend the budget thinking and return empty content
(see `supabase/functions/health/index.ts`). Keys live only in Edge Function secrets (`supabase/functions/.env` locally,
gitignored; template in `.env.example`). Model names are config, since free model lists
change often.

The shopping list suggestions are plain SQL (a Postgres function) — no AI needed.

## Data model (Postgres, schema `public`, all tables have `user_id uuid` = `auth.uid()` with RLS "owner only")

- `items`: `id`, `user_id`, `name`, `raw_name`, `product_key`, `category`, `quantity`,
  `unit`, `expiry_date`, `expiry_source` (`manual` | `suggested`), `status`
  (`active` | `consumed` | `wasted`), `status_changed_at`, `is_leftover`, `added_at`, `receipt_id`
- `receipts`: `id`, `user_id`, `image_path`, `store`, `purchase_date`, `status`
  (`uploaded` | `parsed` | `failed`), `lines` (jsonb)
- `favorites`: `user_id`, `product_key`, `name`, `category` (primary key user_id + product_key)
- `shopping_list`: `id`, `user_id`, `name`, `product_key`, `category`,
  `reason` (`favorite` | `runningOut` | `frequent` | `manual`), `checked`, `created_at`

`product_key` = lower-cased, accent-stripped clean name, used to group history.
Categories (fixed list): dairy, meat, fish, produce, bakery, frozen, pantry, drinks,
ready-meals, other.

## Function contracts

**parse-receipt** `POST { receiptId } → { store, purchaseDate, products: [{ rawName, name, category, quantity, unit, shelfLifeDays }] }`
Downloads the photo from Storage, sends it to the AI provider with a prompt that returns
strict JSON (validated; retried once). Non-food lines (bags, discounts, totals) dropped.

**suggest-recipes** `POST { maxRecipes = 3, language = "ro" | "en" } → { recipes: [{ title, minutes, ingredientsOwned[], ingredientsMissing[], usesExpiring[], steps[] }] }`
Sends active items with days-to-expiry; prioritise items expiring within 3 days and
minimise missing ingredients.

**suggest_shopping_list()** (Postgres function, called with `supabase.rpc`) → rows of
`{ name, product_key, category, reason, hint }`:
- favourites not currently active in the fridge → `favorite`
- products bought ≥ 2 times whose predicted run-out (last purchase + average interval)
  is within 3 days → `runningOut`
- products wasted ≥ 50% of the time → `hint = 'buy less'`

## Screens

1. **Fridge**: home, items sorted by expiry, colour states (expired / ≤ 2 days / OK),
   swipe to mark consumed or wasted, + button (scan receipt, add manually, add leftover).
2. **Scan receipt**: camera or gallery → upload → loading → Review.
3. **Review products**: one row per parsed product with a suggested expiry chip; tap to
   change the date, delete wrong lines, then "Add to fridge".
4. **Recipes**: cards with "uses: milk (expires tomorrow)", missing ingredients, steps.
5. **Shopping list**: suggestions with a reason tag, manual add, check off, star = favourite.
6. **Item detail / edit**, **Settings** (reminder time).

Suggested libraries: Expo Router (navigation), `@supabase/supabase-js`,
`expo-image-picker`, `expo-notifications`, TanStack Query (data fetching).

## Repo layout

```
app/        Expo app (TypeScript)
supabase/   config, migrations/ (SQL schema + RLS), functions/ (edge functions), seed.sql
docs/       design and plans
```

## Demo plan

`supabase/seed.sql` (or a script) creates a demo user with ~3 weeks of purchase history.
On stage: photograph a real Romanian receipt → review → fridge → "use these 3 today"
recipe → shopping list with reasons.

## Verification (per CLAUDE.md)

- App: `npx tsc --noEmit`, `npx expo lint` and `npm test` must pass.
- Edge functions: `deno check`, `deno lint` and `deno test` (or the Supabase CLI equivalents).
- Database: migrations apply cleanly on a fresh local Supabase (`npx supabase db reset`).

## Left to the builder

Exact prompts and model names, UI styling, state management details, and the shelf-life
table per category.
