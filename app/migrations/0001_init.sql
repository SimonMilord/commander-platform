-- Users and sessions (Epic 1)
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar_url TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  last_login_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Only a SHA-256 hash of the session token is stored.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  expires_at TEXT NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);

-- Card data synced from Scryfall bulk files (Epic 2). One row per Oracle ID.
-- Kept lean on purpose: D1's free plan allows 100,000 rows written per day and every
-- secondary index adds writes, so cards are fetched by primary key only, and the sync
-- script rewrites only rows whose hash changed. Search runs in the browser over a
-- compact name index (search_index) instead of scanning this table.
CREATE TABLE cards (
  oracle_id TEXT PRIMARY KEY,
  hash TEXT NOT NULL,               -- content hash, used by the sync to skip unchanged cards
  data TEXT NOT NULL                -- trimmed card + rulings as JSON (shared CardRecord type)
) WITHOUT ROWID;

-- Compact search index split into chunks (each row must stay under D1's 2 MB row limit).
CREATE TABLE search_index (
  chunk INTEGER PRIMARY KEY,
  data TEXT NOT NULL
);

CREATE TABLE meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
) WITHOUT ROWID;
