-- Players and their sign-ins (#249). The saves table is added by #250 and points at players(id).
-- Kept about a person: name, email and Google's own number for the account, which is how Google says
-- to recognise a returning user (an email address can change hands, that number cannot).

CREATE TABLE players (
  id TEXT PRIMARY KEY,
  -- Empty while an admin has let an email in and its owner has not signed in yet (an invitation).
  google_sub TEXT UNIQUE,
  email TEXT NOT NULL,
  name TEXT,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'player', 'admin', 'removed')),
  -- Seconds since 1970. Used to drop people who have waited over 30 days.
  created_at INTEGER NOT NULL,
  CHECK (google_sub IS NOT NULL OR status = 'player')
) STRICT;

CREATE UNIQUE INDEX players_one_invitation ON players (email) WHERE google_sub IS NULL;
CREATE INDEX players_by_email ON players (email);
CREATE INDEX players_by_status ON players (status);

-- One row per signed-in browser. Only the SHA-256 hash of the cookie is kept, so a copy of this table
-- signs nobody in.
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;

CREATE INDEX sessions_by_player ON sessions (player_id);
CREATE INDEX sessions_by_expiry ON sessions (expires_at);
