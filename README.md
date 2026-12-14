# Commander Platform

A private web app for playing Magic: The Gathering Commander online with friends (2 to 6 players).

- **Plan and backlog:** [docs/feasibility-and-backlog.md](docs/feasibility-and-backlog.md)
- **Setup (Google sign-in, Cloudflare, card data):** [docs/setup.md](docs/setup.md)

## Status

Milestone 1 (foundations) in progress:

| Ticket | What | State |
|---|---|---|
| E0-1 | Monorepo, TypeScript, tests | Done |
| E0-3 | CI (type check, tests, build) | Done; deploy job waits for Cloudflare secrets |
| E0-4 | Wizards Fan Content notice, Scryfall credit, uncropped images | Done |
| E0-5 | Design tokens, dark theme, mana symbols | Basics done |
| E1-2..E1-5 | Google sign-in, users, sessions, logout, protected routes, email allowlist | Done, untested against real Google until an OAuth client exists |
| E2-1 | Scryfall bulk sync into D1 | Done (script; see below) |
| E2-2 | Card search | Done (in-browser search over a cached index) |
| E2-3 | Card detail page with faces and rulings | Done |
| E2-4 | Client cache of card data (IndexedDB) | Search index done |

## Stack

| Part | Tech |
|---|---|
| Web app | React 19, TypeScript, Vite, Tailwind CSS 4, React Router |
| API | Cloudflare Worker with Hono, served from the same origin as the app |
| Database | Cloudflare D1 (SQLite) |
| Card data | Scryfall bulk files, synced by `scripts/sync-cards` |
| Realtime games (Milestone 3) | Durable Objects, one per game |

```
app/                 web app (src/client) and Worker API (src/worker), D1 migrations
packages/shared/     types and logic used by both sides (card shape, search index)
scripts/sync-cards/  Scryfall bulk data → D1
docs/                plan, backlog, setup
```

## Quick start

```bash
npm install
npm run db:migrate:local     # create the local D1 database
npm run cards:sync:local     # download Scryfall data (~150 MB) into it
                             # or: npm run cards:seed:local  (tiny offline test fixture)
cp app/.dev.vars.example app/.dev.vars   # then fill in your Google OAuth client
npm run dev                  # http://localhost:5173
```

`npm test` runs unit tests, `npm run typecheck` checks types, `npm run build` builds everything.

## Design notes

**Why card search runs in the browser.** On D1's free plan a `LIKE '%sol%'` query scans every card row,
and every row scanned counts toward 5 million rows read per day: a few hundred searches would use
it up. Instead the sync builds a compact name index (oracle id, name, cost, type, colors, flags,
EDHREC rank), the browser downloads it once per card-data version, keeps it in IndexedDB and
searches locally. Typing gives results instantly with no network round trip. Full card data is
read by primary key only.

**Why the sync is a script, not a Worker cron.** Scryfall's Oracle Cards file is about 150 MB; a
free-plan Worker gets 10 ms of CPU and 128 MB of memory per invocation
([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)). The script runs on a
laptop or in GitHub Actions, writes only cards whose content hash changed, and stays under D1's
100,000 rows written per day ([D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)).

## Legal

Commander Platform is unofficial Fan Content permitted under the Fan Content Policy. Not
approved/endorsed by Wizards. Portions of the materials used are property of Wizards of the Coast.
©Wizards of the Coast LLC. Card data and images come from [Scryfall](https://scryfall.com) under
its [API terms](https://scryfall.com/docs/api); card images are shown uncropped.
