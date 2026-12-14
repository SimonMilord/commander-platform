-- Decks (Epic 4). Every save that changes the list adds a version (history, diff, restore).
CREATE TABLE decks (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  commander_ids TEXT NOT NULL,      -- JSON array of oracle ids
  commander_names TEXT NOT NULL,    -- JSON array
  color_identity TEXT NOT NULL,     -- e.g. "WUB"
  card_count INTEGER NOT NULL,
  version INTEGER NOT NULL,         -- current version number
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX decks_owner ON decks(owner_id, updated_at);

CREATE TABLE deck_versions (
  deck_id TEXT NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
  version INTEGER NOT NULL,
  content TEXT NOT NULL,            -- JSON DeckContent
  note TEXT NOT NULL,
  card_count INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (deck_id, version)
) WITHOUT ROWID;
