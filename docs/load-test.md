# Load test (E6-7)

`npm run loadtest -- --url <app url> --players 6 --actions 120 --delay 500` signs in 6 guest
players, joins one game and plays random table actions (tap, play, move, life, counters, draw,
chat), then prints round trips and message sizes.

## Results, 2026-12-14 (local dev server, not Cloudflare)

Run against `vite` dev with local D1 and Durable Objects on one machine, so the numbers show the
server's own cost, **not** real network latency between continents (add your ping to the
Cloudflare data center).

| Run | Actions | Pace | p50 | p95 | max | Avg message | Errors |
|---|---|---|---|---|---|---|---|
| Before diffs (full state every update) | 1,200 | ~108/s | 53 ms | 150 ms | 279 ms | 56.8 KB | 0 server errors* |
| After diffs | 720 | ~102/s | 28 ms | 46 ms | 73 ms | 4.4 KB | 0 |
| After diffs + one write per action | 720 | ~12/s | 21 ms | 30 ms | 62 ms | 4.6 KB | 0 |

\* 42 "Card not found" answers in the first run came from bots acting on cards that another
update had just moved; they are expected at 100 actions a second and harmless.

Changes made because of this test:

- **Diffs instead of full state:** after the first full state on a connection, the server sends
  only changed players, new log lines and changed turn/stack fields (`ViewPatch`). Message size
  dropped from ~57 KB to ~4.5 KB with 6 players, about 92% less.
- **One storage write per action:** game state is saved into rotating keys; the previous saves
  double as undo snapshots instead of separate snapshot writes.

## Free plan budget

Durable Objects free plan ([pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)):
100,000 requests/day with incoming WebSocket messages billed 20:1, and 100,000 rows written/day
(each `put` is a row).

For a busy 2-hour, 6-player game with 5,000 actions [estimate]:

- Requests: 5,000 / 20 = 250 → about 400 such games/day.
- Rows written: about 5,000 (one per action, plus a few for joins) → about **20 such games/day**.
  This is the tighter limit, still far above what a friend group plays.
