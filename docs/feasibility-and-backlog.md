# Commander Platform: feasibility study and backlog

Prepared 2026-12-14. Sources are linked inline. Anything marked **[Unconfirmed]** is something I could not verify from a primary source. Anything marked **[Estimate]** or **[Interpretation]** is my own reasoning, not a sourced fact.

---

## 1. Verdict

The project is **feasible for a private friend group at $0/month**, with one important caveat.

| Requirement | Feasible? | Notes |
|---|---|---|
| Free card data API | Yes | Scryfall, free, with usage rules (see 2.1) |
| Comprehensive Rules + Commander rules | Yes | Official TXT download + official Commander page (see 2.2) |
| Moxfield import | Partly | No public API. Paste-text import works; URL import is unreliable (see 2.3) |
| Google OAuth | Yes | Free; basic scopes don't need Google verification (see 2.4) |
| Up to 6 players, realtime, cheap | Yes | Cloudflare Durable Objects free tier has large headroom (see 2.5) |
| "Without lag" | Mostly | Network latency between continents is physics; we can hide most of it (see 2.5) |
| **Automatic trigger and replacement-effect detection** | **Hard** | Full automation needs a rules engine scripted per card. Plan it as assisted, not fully automatic (see 2.6) |

---

## 2. Findings

### 2.1 Card data: Scryfall

- Free for building Magic software. You may **not** paywall it, simply repackage/proxy it, use it to make a *different* game, or imply Scryfall endorsement. Card images must not be cropped (keep artist/copyright line), distorted or stretched. ([Scryfall API docs](https://scryfall.com/docs/api))
- Rate limits: 2 req/s for `/cards/search`, `/cards/named`, `/cards/random`, `/cards/collection`; 10 req/s for other endpoints; **no limit on files at `*.scryfall.io`** (images, bulk files). 429 errors block you for 30 s; ignoring them can get you banned. ([Rate limits](https://scryfall.com/docs/api/rate-limits))
- Requests must send a `User-Agent` naming the app (e.g. `CommanderPlatform/0.1`) and an `Accept` header. ([Scryfall API blog](https://scryfall.com/blog/category/api))
- Scryfall says to cache for at least 24 h, and to **use bulk data for rapid lookups** instead of the API. Bulk files: Oracle Cards, Unique Artwork, Default Cards, All Cards, and **Rulings** (keyed by `oracle_id`). Gameplay data changes rarely; weekly refresh or refresh after set releases is enough. ([Bulk data](https://www.scryfall.com/docs/api/bulk-data)) The file sizes on that page were dated 2024-05-01 (Oracle Cards ~138 MB), so current sizes **[Unconfirmed]**.
- **Plan:** a weekly cron job downloads the Oracle Cards + Rulings bulk files, stores a trimmed copy in our own database, and our app searches *our* copy. Browsers load card images straight from `cards.scryfall.io`.

### 2.2 Rules

- Wizards publishes the **Comprehensive Rules as TXT, PDF and DOCX** at [magic.wizards.com/rules](https://magic.wizards.com/rules). The current file is named `MagicCompRules 20261106` (the Nov 6, 2026 date is inferred from the file name). The TXT is easy to parse into searchable rule numbers (e.g. 903 = Commander).
- The official [Commander format page](https://magic.wizards.com/en/content/commander-format) gives: 100-card deck (99 + commander), 40 life, 21 combat damage from one commander, color identity, the [banned list](https://magic.wizards.com/en/banned-restricted-list#commander-banned), **Brackets** (still labelled beta), and the **Game Changers** list (Brackets 1–2: none; 3: up to three; 4–5: unlimited). Latest bracket update I found: [Feb 9, 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026).
- Per-card rulings come from Scryfall's Rulings bulk file.
- There is no official machine-readable API for the banned list or Game Changers list **[Unconfirmed that none exists]**: plan a small manually-updated JSON file, or derive legality from Scryfall's `legalities.commander` field (which Scryfall maintains).

### 2.3 Moxfield import

- Moxfield has **no public API**. A feature request for one on Moxfield's feedback board has no official response ([nolt #1431](https://moxfield.nolt.io/1431)). An existing private API sits behind Cloudflare protection; even a user whose User-Agent Moxfield support whitelisted reports being blocked ([moxfield-public #143](https://github.com/moxfield/moxfield-public/issues/143)).
- I could not read Moxfield's Terms of Service (the page needs JavaScript), so whether automated fetching is allowed is **[Unconfirmed]**.
- **Plan:** primary import is **paste the deck text** (Moxfield's export as plain text "1 Sol Ring" lines, with commander section). Optional later: "import by URL" only if Moxfield approves a User-Agent for us; treat as a stretch ticket and ask Moxfield support first.

### 2.4 Google OAuth

- Free. Apps that request only non-sensitive scopes (`openid email profile`) don't hit the "unverified app" screen or its 100-user cap, which apply to sensitive/restricted scopes. ([Google: Unverified apps](https://support.google.com/cloud/answer/7454865)) Whether Google will require brand verification to show our logo on the consent screen is **[Unconfirmed]**; we can skip a logo.

### 2.5 Hosting and realtime for 6 players

**Recommended: Cloudflare Workers + Durable Objects (one object per game).** A Durable Object is a single stateful server with WebSockets and built-in SQLite, ideal as the authoritative "table" for one game.

Free plan limits ([Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing)):
- 100,000 requests/day; incoming WebSocket messages count at **20:1** (20 messages = 1 request).
- 13,000 GB-s of duration/day; idle objects using WebSocket Hibernation are not billed for duration.
- 5 GB SQLite storage. Daily limits reset 00:00 UTC; past them, operations fail. Paid plan has a $5/month minimum.

D1 (main database for users/decks) free plan: 5 M rows read/day, 100 k rows written/day, 5 GB storage ([D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)).

**Capacity check [Estimate]:**
- A busy 2-hour, 6-player game: assume 5,000 incoming messages. 5,000 / 20 = **250 requests**. Free limit 100,000/day ≈ **400 such games per day**.
- Duration worst case: object awake the full 2 h. Assuming 128 MB billed per object (**[Unconfirmed]**, re-check on the pricing page): 7,200 s × 0.125 GB = 900 GB-s per game, so 13,000 / 900 ≈ **14 game-hours/day** even if never hibernating. Hibernation between actions makes this much higher.
- Conclusion: a friend group will not come close to the free limits.

**Latency:**
- A Durable Object runs in one data center, by default near whoever first opens it; location hints (e.g. `weur`, `enam`, `apac`) are supported, best effort. ([Data location](https://developers.cloudflare.com/durable-objects/reference/data-location/))
- **[Interpretation]** If friends are on different continents, someone will have a ~100–250 ms round trip. No host can remove that. We hide it with optimistic UI (your own actions show instantly, server confirms), small diffs instead of full state, and placing the game near the median player.

**Why not the alternatives:**
- Supabase Free: 200 concurrent realtime connections, 500 MB DB, but **free projects pause after 1 week of inactivity** ([Supabase pricing](https://supabase.com/pricing)), which is bad for an app used only on trips. Pro is from $25/month.

### 2.6 The hard part: automatic triggers and replacement effects

- **[Interpretation]** Detecting and resolving every triggered ability and replacement effect automatically requires a full rules engine where every card's text is turned into code. The two main open-source engines, [Forge](https://github.com/Card-Forge/forge) (GPL-3.0) and [XMage](https://github.com/magefree/mage) (MIT), are large Java projects actively maintained by volunteers over many years (both pushed commits in Oct 2026 per GitHub). Re-building that is not realistic for this project.
- **Recommended plan, in phases:**
  1. **Manual tabletop with strong helpers** (like playing on a real table): drag cards between zones, tap, counters, tokens, life, commander damage, a visible stack, turn/phase tracker. This is fast and has no rules bugs.
  2. **Trigger reminders**: parse each card's Oracle text for patterns like "At the beginning of your upkeep", "Whenever … enters", "When … dies", and pop a reminder to the controller at the right step/event. Catches the common "I forgot my trigger" cases. Players confirm.
  3. **Selected automation**: auto-handle the most common effects (e.g. "draw a card", "create a token", "+1/+1 counter") from templates.
  4. **Stretch / research spike**: evaluate embedding XMage (MIT) as a server-side engine. It needs a JVM server, which would **not** fit the free Cloudflare plan and would add cost.
- **Decided (2026-12-14):** Simon chose **assisted automation** (phases 1–3). Phase 4 stays an optional research spike.

### 2.7 Legal / policy

- Wizards' [Fan Content Policy](https://company.wizards.com/en/legal/fancontentpolicy) requires fan content to be free and to carry an "unofficial, not approved/endorsed by Wizards" notice. It says you can't require "email registration" to access fan content, and it excludes proxy cards. It does not specifically address software that replicates Magic gameplay.
- **[Unconfirmed]** How that policy applies to a private, invite-only app played among friends. To stay low-risk: keep it free, non-commercial, private (not publicly advertised), include the notice, and use Scryfall images unmodified.

---

## 3. Recommended tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite, Tailwind CSS, dnd-kit for drag-and-drop, Zustand for state | Mature, fast, responsive layouts are easy |
| Hosting (static) | Cloudflare Workers static assets | Free, global CDN |
| API | Cloudflare Workers + Hono (TypeScript) | Same platform as games, free tier |
| Realtime games | One Durable Object per game, WebSocket Hibernation API | Authoritative state, cheap, simple |
| Database | Cloudflare D1 (users, decks, deck versions, card cache) | Free 5 GB, SQL |
| Card data sync | Cron Trigger worker pulling Scryfall bulk weekly | Respects Scryfall rules |
| Auth | Google OpenID Connect (`openid email profile`), session cookie | Free |
| Shared code | One TypeScript monorepo; game-state types and action reducer shared by client and server | Same logic both sides enables optimistic UI |
| Expected cost | **$0/month**; $5/month if we ever exceed free limits; domain name optional (~$10–15/year **[Estimate]**) | |

Game model: server-authoritative event log. Each player receives only what they can see (own hand hidden from others; libraries shuffled on the server). Every game action is an event, which also gives undo and a replay log for free.

---

## 4. Backlog: epics and tickets

Each ticket has a short acceptance line. Sizes: S (<1 day), M (1–3 days), L (3–5 days), XL (>1 week). **[Estimate]** sizes are for one developer.

### Epic 0: Project setup and compliance
- **E0-1 (S)** Create monorepo (web, worker, shared), TypeScript, lint, formatter. *Done when* `npm run dev` serves the web app and worker locally.
- **E0-2 (S)** Cloudflare account, Wrangler config, D1 database, staging + production environments.
- **E0-3 (S)** CI: lint, type check, tests, deploy on merge to main (GitHub Actions).
- **E0-4 (S)** Footer with Wizards unofficial-content notice and Scryfall credit; no cropped card images (lint rule / review checklist).
- **E0-5 (S)** Design system basics: colors, typography, dark mode, mana symbol icons, spacing tokens.

### Epic 1: Authentication (Google)
- **E1-1 (S)** Google Cloud project + OAuth client (scopes `openid email profile`), redirect URIs for local, staging, prod.
- **E1-2 (M)** Login page with "Sign in with Google"; OIDC flow in Worker; secure HttpOnly session cookie.
- **E1-3 (S)** Users table (id, Google sub, name, avatar, created_at); create on first login.
- **E1-4 (S)** Logout, session expiry, protected routes.
- **E1-5 (S)** Optional allowlist of friend emails so only invited people can sign in.

### Epic 2: Card data
- **E2-1 (M)** Cron worker: download Scryfall Oracle Cards + Rulings bulk weekly with proper User-Agent/Accept; store trimmed fields (name, oracle_id, mana cost, MV, type line, oracle text, colors, color identity, legalities, image URIs, card faces) in D1.
- **E2-2 (M)** Card search API (name autocomplete, filters by type/color/MV) over our own D1 copy.
- **E2-3 (M)** Card detail view: full image (uncropped), Oracle text, all faces (flip/MDFC/split), legality, rulings, artist.
- **E2-4 (S)** Client cache: card data in IndexedDB, images via browser cache / service worker.
- **E2-5 (S)** Fallback lookup to Scryfall API for cards newer than the last sync, with 429 back-off.

### Epic 3: Rules reference
- **E3-1 (M)** Parser for the Comprehensive Rules TXT into numbered rules + glossary; store in D1.
- **E3-2 (S)** Admin step / script to re-import when Wizards publishes a new version.
- **E3-3 (M)** Rules page: search, jump to rule number, Commander section (903) highlighted.
- **E3-4 (S)** Commander quick reference: 40 life, 21 commander damage, color identity, command zone tax, brackets and Game Changers, link to official ban list.
- **E3-5 (S)** In-game "Rules" drawer: search CR and see rulings for any card on the battlefield.

### Epic 4: Decks
- **E4-1 (M)** Import from pasted text (Moxfield/MTGO/Arena formats, commander section, sideboard/maybeboard ignored), with match report for unknown cards.
- **E4-2 (S)** Decks list page: cards, commander art, color identity, bracket estimate, last edited.
- **E4-3 (L)** Deck editor: add/remove cards via search, quantities, set commander(s) incl. partner/background, save.
- **E4-4 (M)** Version history: every save creates a version; diff view (added/removed), restore old version.
- **E4-5 (M)** Stats: mana value curve chart, type breakdown, color pips, land count, like Moxfield's breakdown.
- **E4-6 (M)** Validation: 100 cards, singleton (with exceptions), color identity, banned list via Scryfall legalities, Game Changer count to suggest a bracket.
- **E4-7 (S)** Offline/fast loading: decks cached on the client, synced to D1.
- **E4-8 (S, stretch)** Import from Moxfield URL, only after Moxfield approves access.

### Epic 5: Game creation and lobby
- **E5-1 (M)** Create game page: players 2–6, bracket, starting life (default 40), commander damage on/off, mulligan rule, turn timer, server region.
- **E5-2 (S)** Invite link / short game code; join page; choose deck on join.
- **E5-3 (S)** Lobby: seats, ready state, deck validity badge, host starts game, random seating and first player.
- **E5-4 (S)** Rejoin a game in progress after refresh or disconnect.

### Epic 6: Realtime game server
- **E6-1 (L)** Game state model (shared TS): players, zones (library, hand, battlefield, graveyard, exile, command, stack), card instances, counters, life, commander damage, turn/phase.
- **E6-2 (L)** Durable Object per game: WebSocket hibernation, action validation, event log in SQLite, broadcast diffs.
- **E6-3 (M)** Hidden information: per-player views, server-side shuffling with secure randomness, reveal/look-at actions.
- **E6-4 (M)** Optimistic client: apply own actions instantly, reconcile with server; latency indicator.
- **E6-5 (M)** Reconnect and resync from event log; spectator mode.
- **E6-6 (S)** Undo (with consent from others) and game log.
- **E6-7 (M)** Load test: 6 simulated clients, measure message rate and round trip; confirm free-tier usage.

### Epic 7: In-game UI
- **E7-1 (L)** Table layout: "all players" grid view and "focus" view on a selected/current player, like Zoom's gallery vs speaker view.
- **E7-2 (L)** Own board: hand, battlefield lanes (lands/creatures/other), drag and drop between zones, tap/untap, flip, face-down.
- **E7-3 (M)** Card zoom on hover/long press with full details; responsive for laptop and tablet.
- **E7-4 (M)** Life, poison, commander damage matrix, counters, tokens creation from Scryfall token data.
- **E7-5 (M)** Turn and phase bar, priority passing, stack panel showing spells/abilities waiting to resolve.
- **E7-6 (S)** Library actions: draw, mill, scry, search, shuffle; mulligan flow.
- **E7-7 (S)** Keyboard shortcuts and sound/visual cues for "your turn" and "a trigger is waiting".

### Epic 8: Rules automation (assisted)
- **E8-1 (M)** Oracle text pattern tagger: tag cards with trigger types (upkeep, ETB, dies, attacks, cast, end step) during card sync.
- **E8-2 (L)** Trigger reminders: when an event happens (enters, dies, step change), show the controller a reminder for matching cards; one click puts it on the stack.
- **E8-3 (M)** Common effect templates: draw, create token, add counters, gain/lose life.
- **E8-4 (M)** Commander rules automation: command zone, commander tax, 21 damage loss, 40 life.
- **E8-5 (L, spike)** Research: replacement effects detection and/or embedding XMage server; report cost and effort before building.

### Epic 9: Polish and performance
- **E9-1 (M)** Responsive layouts (laptop, tablet), loading states, animations under 200 ms.
- **E9-2 (S)** Accessibility pass: contrast, focus states, keyboard play.
- **E9-3 (S)** Performance budget: initial load, image lazy loading, bundle size.

### Epic 10: Operations
- **E10-1 (S)** Error logging and simple usage dashboard (Cloudflare analytics) with alert near free-tier limits.
- **E10-2 (S)** D1 backups / export.
- **E10-3 (S)** Custom domain (optional).

### Suggested order (milestones)
1. **M1, foundations:** E0, E1, E2-1..E2-3.
2. **M2, decks:** E4-1..E4-7, E3.
3. **M3, playable game (manual):** E5, E6-1..E6-5, E7-1..E7-6. Play a real test game.
4. **M4, assisted rules:** E8-1..E8-4, E6-6, E7-7.
5. **M5, polish:** E9, E10, E8-5 spike.

---

## 5. Open questions for Simon
1. ~~Assisted vs full automation~~ Decided: assisted.
2. Where are you and your friends usually located (continents)? This decides the game server region default.
3. Should sign-in be limited to an allowlist of your friends' Google emails?

---

## 6. Implementation notes (Milestone 1, 2026-12-14)

Limits checked while building, which change parts of the plan above:

- **D1 free plan: 500 MB per database**, 100,000 rows written/day, 5 M rows read/day, 100 KB max
  SQL statement, 2 MB max row ([D1 limits](https://developers.cloudflare.com/d1/platform/limits/),
  [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/)). Index updates count as
  extra rows written, and imports count too.
- **Workers free plan: 10 ms CPU per request and per Cron Trigger, 128 MB memory, 50 subrequests**
  ([Workers limits](https://developers.cloudflare.com/workers/platform/limits/)). A Worker cron
  cannot process the ~150 MB Scryfall file, so E2-1 is a Node script run locally or weekly in
  GitHub Actions instead of a cron Worker.
- Card search (E2-2) runs in the browser over a compact index cached in IndexedDB, because a
  server-side substring search scans the whole cards table and would exhaust the daily read limit.
- `@cloudflare/vite-plugin` 2.x (released Dec 2026) no longer reads `wrangler.jsonc` and expects a
  new `cloudflare.config.ts` from Cloudflare's `cf` CLI. The project pins plugin 1.72.x for now;
  migrating is a small follow-up ticket.

## 7. Implementation notes (Milestone 5, 2026-12-14)

- **E9-3:** pages are lazy-loaded chunks. First load of the app shell went from one 359 KB script
  (110 KB gzipped) to 275 KB (88 KB gzipped) plus the opened page (1 to 13 KB gzipped). React and
  React DOM make up most of the shell. Table cards up to 146 device pixels wide load Scryfall's
  small image instead of the normal one.
- **E9-1:** the game's log/stack column is a drawer below 1280 px (with a badge counting waiting
  triggers and stack items); boards use 1 column on phones, 2 on tablets, 3 on wide screens.
- **E9-2:** `ink-400` grey raised to #8a93a5 (4.7:1 on the lightest panel, 6.3:1 on the page
  background); the darker grey is no longer used for text. Cards are focusable buttons; the card
  menu takes focus, moves with arrow keys and returns focus on Escape.
- **E10:** see [operations.md](operations.md). **E8-5:** see [replacement-effects.md](replacement-effects.md).
