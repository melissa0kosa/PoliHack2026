# PoliHack2026: Smart Fridge

A zero-waste mobile app: scan a store receipt, track expiry dates, get recipes for what is
about to expire, and a shopping list that learns from you. Built with Expo (React Native),
Supabase and a free AI model on OpenRouter.

- Design: [`docs/superpowers/specs/2026-12-04-smart-fridge-design.md`](docs/superpowers/specs/2026-12-04-smart-fridge-design.md)
- Rules for contributors and agents: [`CLAUDE.md`](CLAUDE.md)
- Task board: <https://github.com/users/melissa0kosa/projects/1>

## Mobile app (Expo)

The app lives in [`app/`](app/) (Expo SDK 58, TypeScript, Expo Router). Tabs: Fridge, Recipes,
Shopping list. On start it reuses the stored session or signs in anonymously to Supabase.

```sh
cd app
npm install
cp .env.example .env                   # then paste the anon key (Supabase: Project Settings → API)
npx expo start                         # scan the QR code with Expo Go on your phone
```

- Your phone and computer must be on the same Wi-Fi. If they can't see each other
  (for example on a campus network), use `npx expo start --tunnel`.
- Without `app/.env`, or if sign-in fails, the app still opens and shows an
  "Offline mode" banner with the reason. Anonymous sign-ins must be enabled in the hosted
  project (Authentication → Sign In / Providers).
- Receipt scans call the deployed `parse-receipt` function, which shares one ~50/day AI quota.
  While testing the app, set `EXPO_PUBLIC_DEMO_SCAN=true` in `app/.env` to get a saved sample
  receipt instead (offline mode does this automatically).
- Checks to run before committing: `npx tsc --noEmit`, `npx expo lint`, `npm test`.
- The Supabase client in `app/src/lib/supabase.ts` is typed with
  `supabase/types/database.types.ts`.

## Backend (Supabase)

Hosted project ref: `nxvknprhizpoajhnsicn`. On Windows use `npx.cmd` if PowerShell blocks `npx`.

```sh
npx supabase login                     # once, in a normal terminal window
npx supabase link --project-ref nxvknprhizpoajhnsicn
```

### Local database (needs Docker Desktop running)

```sh
# postgrest:v17.1 is currently missing from every registry, so skip the API containers
npx supabase start -x postgrest,studio,edge-runtime,imgproxy,realtime,logflare,vector,supavisor,mailpit
npx supabase db reset                  # re-applies supabase/migrations
npx supabase test db                   # pgTAP tests in supabase/tests
npx supabase db lint
npx supabase gen types typescript --local > supabase/types/database.types.ts
npx supabase stop
```

Schema changes go in a new file in `supabase/migrations/`, then `npx supabase db push --remote`.

### Edge functions and AI

Secrets live in `supabase/functions/.env` (gitignored; template in `.env.example`) and on the
hosted project. Each developer creates their **own free OpenRouter key** (no card) at
<https://openrouter.ai/settings/keys>. Never share or commit keys.
You can also call the deployed functions directly; they already have the project's key.
