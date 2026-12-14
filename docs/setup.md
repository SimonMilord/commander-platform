# Setup

Everything here is free. You need: a Google account, a Cloudflare account, Node.js 22+.

## 1. Google sign-in (OAuth client, optional for now)

Until this is set up, the app runs with `AUTH_MODE: "guest"` in `app/wrangler.jsonc`: players type a
display name and get a session cookie, no password. Anyone with the link can join, so only share the
link with your friends. When the OAuth client is ready, set `AUTH_MODE` to `"google"`.

Google's guide: <https://developers.google.com/identity/openid-connect/openid-connect>

1. In the [Google Cloud console](https://console.cloud.google.com/), create a project (e.g. "Commander Platform").
2. Configure the OAuth consent screen: user type **External**, app name, your email as support
   contact. Scopes: only `openid`, `email`, `profile` (these are non-sensitive, so the app does not
   need Google's verification review).
3. While the app is in **Testing** mode, only Google accounts listed as test users can sign in.
   Add your friends there, or publish the app.
4. Create an **OAuth client ID** of type **Web application** with these authorized redirect URIs:
   - `http://localhost:5173/api/auth/google/callback` (local development)
   - `https://<your-worker>.workers.dev/api/auth/google/callback` (after the first deploy; or your custom domain)
5. Copy the client ID and client secret.

Local: put them in `app/.dev.vars` (copy `app/.dev.vars.example`). Never commit that file.

## 2. Cloudflare

```bash
cd app
npx wrangler login
npx wrangler d1 create commander-platform     # copy the database_id it prints
```

1. Paste the `database_id` into `app/wrangler.jsonc`.
2. Put the Google client ID in `vars.GOOGLE_CLIENT_ID` in `app/wrangler.jsonc` (it is not a secret).
3. Optional: list allowed emails in `vars.ALLOWED_EMAILS` (comma-separated). Empty lets any Google
   account that can pass the consent screen sign in.
4. Store the secret: `npx wrangler secret put GOOGLE_CLIENT_SECRET`
5. Create the tables: `npm run db:migrate:remote`
6. Deploy: `npm run deploy`

## 3. Card data

```bash
npm run sync -w @cp/sync-cards -- --remote     # needs wrangler login, or CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
```

The first run writes every card (roughly the number of Oracle cards, well under the 100,000
rows-written daily limit). Later runs write only changed cards. Options:

- `--dry-run` writes the SQL to `scripts/sync-cards/.cache/sync.sql` without running it.
- `--max-writes N` caps rows written per run (default 80,000). Anything left over is written on
  the next run, and the search index switches over only once every card is in.

The **Sync cards** GitHub workflow runs this weekly once the repository has the secrets
`CLOUDFLARE_API_TOKEN` (permission: D1 edit) and `CLOUDFLARE_ACCOUNT_ID`.

## 4. Comprehensive Rules

Download the TXT version from <https://magic.wizards.com/rules>, then:

```bash
npm run rules -w @cp/sync-cards -- --file ~/Downloads/MagicCompRules.txt --remote   # or --local
```

The parser was tested on a sample in the official layout, not on the real file (it can't be
downloaded from the build sandbox). If the import reports too few rules, open an issue with the file.

## 5. Continuous deployment

The **CI** workflow type-checks, tests and builds every push and pull request. Its deploy job runs
on pushes to `main` only when the two Cloudflare secrets above exist (the token then also needs
Workers Scripts edit permission).
