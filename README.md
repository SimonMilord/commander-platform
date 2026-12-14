# Commander Platform

A private web app for playing Magic: The Gathering Commander online with friends (2 to 6 players).

- **Plan and backlog:** [docs/feasibility-and-backlog.md](docs/feasibility-and-backlog.md)
- **Setup (Google sign-in, Cloudflare, card data):** [docs/setup.md](docs/setup.md)

## Status

| Area | Tickets | State |
|---|---|---|
| Setup and compliance | E0-1, E0-3, E0-4, E0-5 | Done (CI deploy waits for Cloudflare secrets) |
| Sign-in | E1-2..E1-5 | Guest mode (pick a name) is on. Google sign-in is built but off until an OAuth client exists (`AUTH_MODE`) |
| Card data | E2-1..E2-4 | Done: Scryfall sync script, in-browser search, card pages, IndexedDB cache |
| Rules reference | E3-1..E3-5 | Done: TXT import script, rules search page, Commander quick reference, in-game lookup |
| Decks | E4-1..E4-7 | Done: paste import, decks page, editor, history with diff and restore, curve and type stats, validation, bracket hint, device cache with offline drafts. E4-8 (Moxfield URL import) waits for Moxfield's approval |
| Game creation and lobby | E5-1..E5-4 | Done: settings, invite code and link, deck choice, rejoin from home |
| Game server | E6-1..E6-7 | Done: one Durable Object per game, hidden hands and libraries, secure shuffles, reconnect, small diffs per update, undo with consent, load test ([results](docs/load-test.md)) |
| In-game UI | E7-1..E7-7 | Done: all-players and focus views, drag and drop, menus, life, poison, commander damage matrix, tokens, stack, library actions, shortcuts. Library search with filters (fetch lands, tutors, "enters tapped"), sacrifice, graveyard recursion including opponents' graveyards, exile from the top |
| Assisted rules | E8-1..E8-5 | Trigger reminders (upkeep, draw, combat, end step, enters, dies, attacks, cast), commander tax and 21-damage checks. Replacement effects: ↻ badge on the table; automation options and costs in [docs/replacement-effects.md](docs/replacement-effects.md) |
| Polish | E9-1..E9-3 | Pages load as separate chunks, small card images on the table, tablet and phone layouts (log becomes a drawer below 1280 px), loading skeletons, WCAG AA text contrast, keyboard play on cards, reduced-motion support |
| Operations | E10-1..E10-3 | Workers Logs and browser error reports, daily free-tier usage check, Time Travel plus weekly encrypted backups, custom domain guide: [docs/operations.md](docs/operations.md) |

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
scripts/loadtest/    6-player WebSocket load test
scripts/ops/         daily usage check against Cloudflare free-plan limits
docs/                plan, backlog, setup
```

## Quick start

```bash
npm install
npm run db:migrate:local     # create the local D1 database
npm run cards:sync:local     # download Scryfall data (~150 MB) into it
                             # or: npm run cards:seed:local  (tiny offline test fixture)
npm run dev                  # http://localhost:5173 (guest sign-in: just pick a name)
```

Keyboard in a game: `d` draw, `u` untap all, `n` next step, `t` pass turn, `g` switch view, `Esc` close
the log drawer or a menu. Tab to a card, `Enter` opens its menu (arrow keys move), `Space` taps it. Double-click a
permanent to tap it, or a card in hand to cast it (lands go straight to the battlefield).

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
