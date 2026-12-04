# Smart Fridge — Design

Date: 2026-12-04 · Status: approach approved (Flutter + Firebase), design awaiting team review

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
4. **Expiry reminders.** One daily notification about items expiring soon, not one per item.
5. **Leftovers.** A cooked dish can be added as a leftover with a short default expiry
   (3 days, editable).

## Non-goals (for the hackathon)

- Real supermarket integrations (Mega Image, Lidl, Kaufland…). None offers a public API.
  Discounted offers may be shown from a hand-made mock file as a stretch goal and
  presented as roadmap.
- Family / shared households, barcode databases, nutrition tracking.
- App store releases. We demo on Android (iOS only if it works for free).

## Anti-goals

- Typing-heavy flows. If adding a receipt takes longer than ~1 minute, we failed.
- Notification spam.
- AI API keys inside the app binary.

## Approaches considered

| Approach | Trade-off | Decision |
| --- | --- | --- |
| Flutter + Firebase + vision LLM in a Cloud Function | Least server code; official Flutter–Firebase packages; key stays server-side | **Chosen** (mentors' recommendation, confirmed by team) |
| React Native (Expo) + Supabase | Faster if the team knows JS; SQL is nice for expiry queries | Not chosen: team goes with Flutter |
| Flutter + own FastAPI server | Full control, but more to build and host in 48 h | Not chosen |
| On-device OCR (ML Kit) only | Free, private, but cannot decode cryptic receipt names | Not chosen; could be a later cost optimisation |

## Architecture

```
Flutter app (Android/iOS)
  ├─ Firebase Auth (anonymous sign-in; Google sign-in optional)
  ├─ Cloud Firestore (inventory, receipts, favourites, shopping list)
  ├─ Cloud Storage (receipt photos)
  ├─ Firebase Cloud Messaging (daily expiry notification)
  └─ Callable Cloud Functions (TypeScript, Node)
        ├─ parseReceipt   → Claude vision model → products JSON
        ├─ suggestRecipes → Claude → recipes JSON
        ├─ suggestShoppingList → rules over purchase history (no LLM needed)
        └─ dailyExpiryDigest (scheduled) → FCM
```

The Anthropic API key is stored as a Firebase Functions secret. Model: `claude-sonnet-5-5`
(builder may switch to `claude-haiku-5-5` if latency or cost is a problem).

## Data model (Firestore)

Everything lives under `users/{uid}` so security rules are simply "only the owner".

- `users/{uid}`: `createdAt`, `fcmToken`, `notifyHour` (default 18)
- `users/{uid}/items/{itemId}`
  - `name` (clean), `rawName` (receipt line), `category`
  - `quantity`, `unit`
  - `expiryDate`, `expirySource` (`manual` | `suggested`)
  - `status` (`active` | `consumed` | `wasted`), `statusChangedAt`
  - `isLeftover` (bool), `addedAt`, `receiptId` (nullable)
- `users/{uid}/receipts/{receiptId}`: `imagePath`, `store`, `purchaseDate`,
  `status` (`uploaded` | `parsed` | `failed`), `lines` (parsed result)
- `users/{uid}/favorites/{productKey}`: `name`, `category`
- `users/{uid}/shoppingList/{entryId}`: `name`, `category`,
  `reason` (`favorite` | `runningOut` | `frequent` | `manual`), `checked`

`productKey` = lower-cased, accent-stripped clean name, used to group history.

## Functions — contracts

**parseReceipt** `({ receiptId }) → { store, purchaseDate, products: [{ rawName, name, category, quantity, unit, shelfLifeDays }] }`
Reads the image from Storage, sends it to Claude with a prompt that returns strict JSON.
Non-food lines (bags, discounts, totals) are dropped. Categories come from a fixed list
(dairy, meat, fish, produce, bakery, frozen, pantry, drinks, ready-meals, other).

**suggestRecipes** `({ maxRecipes = 3 }) → { recipes: [{ title, minutes, ingredientsOwned[], ingredientsMissing[], usesExpiring[], steps[] }] }`
Sends active items with days-to-expiry; prompt prioritises items expiring within 3 days
and keeps missing ingredients to a minimum.

**suggestShoppingList** `() → { suggestions: [{ name, category, reason }] }`
Rules, not ML:
- favourites not currently in the fridge → `favorite`
- products bought ≥ 2 times whose predicted run-out date (last purchase + average
  interval) is within 3 days → `runningOut`
- products the user often throws away (`wasted` ≥ 50% of the time) are suggested less
  often or in smaller quantity (shown as a hint)

**dailyExpiryDigest** (scheduled hourly, sends to users whose `notifyHour` matches):
one notification such as "3 items expire in the next 2 days — tap for a recipe".

## Screens

1. **Fridge**: home screen, items sorted by expiry, colour states (expired / ≤ 2 days /
   OK), swipe to mark consumed or wasted, + button (scan receipt, add manually, add leftover).
2. **Scan receipt**: camera or gallery → upload → loading state → Review.
3. **Review products**: one row per parsed product with a suggested expiry chip; tap to
   change the date, delete wrong lines, then "Add to fridge".
4. **Recipes**: cards with "uses: milk (expires tomorrow)", missing ingredients, steps.
5. **Shopping list**: suggestions with a reason tag, manual add, check off, star = favourite.
6. **Item detail / edit**.

## Demo plan

Seed script creates a user with ~3 weeks of purchase history so the shopping list has
something to learn from. On stage: photograph a real Romanian receipt → review → fridge →
"use these 3 today" recipe → shopping list with reasons.

## Verification (per CLAUDE.md)

- App: `flutter analyze` and `flutter test` must pass.
- Functions: `npm run lint`, `npm run build` and `npm test` in `functions/` must pass.
- Firestore rules tested against the emulator where practical.

## Left to the builder

Folder structure, state management (suggested: Riverpod), exact prompts, UI styling,
and the shelf-life table per category.
