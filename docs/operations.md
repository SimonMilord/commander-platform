# Operations (Milestone 5: E10-1, E10-2, E10-3)

Everything here is optional and free. Each GitHub workflow skips itself until its secrets exist.

> Scheduled GitHub workflows only run on the repository's **default branch**. Set it to `main`
> (GitHub → Settings → General → Default branch) or the daily and weekly jobs below never start.

## 1. Error logging (E10-1)

- `app/wrangler.jsonc` turns on **Workers Logs** (`"observability": { "enabled": true }`).
  After the next deploy, open Cloudflare dashboard → Workers & Pages → commander-platform → Logs.
- Server errors are logged as one JSON line with `kind: "server_error"` (path, method, message, stack).
- Browser errors (uncaught errors, rejected promises, React crashes) are sent to `POST /api/log`
  and logged with `kind: "client_error"`. At most 5 reports per page load, 4 KB each, and nothing
  is written to D1. Filter on `kind` in the Logs view.
- Free plan (from 1 December 2026): 0.5 GB of logs per day, kept 7 days. When the daily amount
  is used up Cloudflare stops ingesting until 00:00 UTC; it does not bill on the Free plan.
  Source: [Cloudflare observability pricing](https://developers.cloudflare.com/observability/pricing/).

## 2. Usage check against free-plan limits (E10-1)

`.github/workflows/ops.yml` runs `npm run usage -w @cp/ops` every day at 22:00 UTC. It reads the
day's totals from Cloudflare's GraphQL Analytics API and writes a table to the run's summary page:

| Resource | Free per day |
|---|---:|
| Worker requests | 100,000 |
| Durable Object requests (WebSocket messages count 1 per 20) | 100,000 |
| D1 rows read | 5,000,000 |
| D1 rows written | 100,000 |

When anything reaches 80% the run **fails**. GitHub sends failure notifications of a scheduled
workflow to the user who created the schedule, or who last re-enabled the workflow
([GitHub docs](https://docs.github.com/en/actions/concepts/workflows-and-actions/notifications-for-workflow-runs)).
To make sure that is you: Actions → Operations → "…" → Disable workflow, then Enable workflow. Change the threshold with a `WARN_AT`
environment variable (for example `0.6`).

Durable Object **storage rows written** (also 100,000/day free) is not in the table: Cloudflare's
GraphQL docs list no field for it. [docs/load-test.md](load-test.md) estimates it per game instead.

Setup:
1. Cloudflare dashboard → My Profile → API Tokens → Create Token → Custom token with
   **Account → Account Analytics → Read**.
2. GitHub → Settings → Secrets and variables → Actions → add `CLOUDFLARE_ANALYTICS_TOKEN` (the
   token) and `CLOUDFLARE_ACCOUNT_ID` (shown in the dashboard sidebar).
3. Actions → Operations → Run workflow → job `usage` to try it.

Not tested against a real Cloudflare account yet (none is connected). The query uses the dataset
and field names from Cloudflare's docs ([Workers](https://developers.cloudflare.com/analytics/graphql-api/tutorials/querying-workers-metrics/),
[Durable Objects](https://developers.cloudflare.com/durable-objects/observability/metrics-and-analytics/),
[D1](https://developers.cloudflare.com/d1/observability/metrics-analytics/)). If the first run
reports a GraphQL error, the message names the field to fix in `scripts/ops/src/usage.ts`.

## 3. Backups (E10-2)

Two layers:

1. **D1 Time Travel** is always on and free: restore the database to any minute of the last
   7 days (Free plan). Restoring overwrites the database in place.
   ```bash
   cd app
   npx wrangler d1 time-travel info commander-platform --timestamp="2026-12-14T20:00:00Z"
   npx wrangler d1 time-travel restore commander-platform --timestamp=UNIX_SECONDS
   ```
   Source: [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/).
2. **Weekly export** (Sundays 05:30 UTC, `backup` job in `ops.yml`): exports the player tables
   (`users`, `decks`, `deck_versions`, `games`, `game_players`) with `wrangler d1 export`, then
   encrypts them, because this repository is public and anyone could download a plain artifact.
   Kept 90 days as the `d1-backup` artifact of the run. Card and rules tables are skipped: the
   sync scripts rebuild them.
   - Secrets: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` (same as deploy) and
     `BACKUP_PASSPHRASE` (any long random string; keep a copy in your password manager).
   - Decrypt and restore one table:
     ```bash
     openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass pass:'YOUR_PASSPHRASE' \
       -in d1-backup-2026-12-20.tar.gz.enc | tar -xzf - -C restore/
     cd app && npx wrangler d1 execute commander-platform --remote --file=../restore/decks.sql
     ```
     The files hold data only (`INSERT` statements); run them on a database that already has the
     schema (`npm run db:migrate:remote -w @cp/app`) and no conflicting rows.

Durable Object game rooms are not exported: a finished game's result is already in D1 (`games`),
and an in-progress game is only useful while it runs.

Each player can also export any deck as text from the deck page.

## 4. Custom domain (E10-3, optional)

The app works on the free `commander-platform.<your-subdomain>.workers.dev` address. To use your
own domain (about $10 to $15 a year from a registrar **[estimate]**):

1. Add the domain to Cloudflare (it must be an active zone on your account).
2. Add to `app/wrangler.jsonc`:
   ```jsonc
   "routes": [{ "pattern": "play.example.com", "custom_domain": true }]
   ```
   or in the dashboard: Workers & Pages → commander-platform → Settings → Domains & Routes → Add →
   Custom Domain. Cloudflare creates the DNS record; the hostname must not already have a CNAME.
3. If Google sign-in is on, add `https://play.example.com/api/auth/google/callback` to the OAuth
   client's authorized redirect URIs (see [setup.md](setup.md)).

Source: [Workers Custom Domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/).
