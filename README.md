# PoliHack2026: Smart Fridge

A zero-waste mobile app: scan a store receipt, track expiry dates, get recipes for what is
about to expire, and a shopping list that learns from you. Built with Expo (React Native),
Supabase and a free AI model on OpenRouter.

- Design: [`docs/superpowers/specs/2026-12-04-smart-fridge-design.md`](docs/superpowers/specs/2026-12-04-smart-fridge-design.md)
- Rules for contributors and agents: [`CLAUDE.md`](CLAUDE.md)
- Task board: <https://github.com/users/melissa0kosa/projects/1>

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
