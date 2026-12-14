-- Games (Epic 5). Live game state lives in the game's Durable Object; D1 keeps a list for "my games".
CREATE TABLE games (
  code TEXT PRIMARY KEY,
  host_id TEXT NOT NULL,
  name TEXT NOT NULL,
  status TEXT NOT NULL,             -- lobby | playing | ended
  created_at TEXT NOT NULL
) WITHOUT ROWID;

CREATE TABLE game_players (
  user_id TEXT NOT NULL,
  code TEXT NOT NULL,
  joined_at TEXT NOT NULL,
  PRIMARY KEY (user_id, code)
) WITHOUT ROWID;
