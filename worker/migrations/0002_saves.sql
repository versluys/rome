-- The players' saves (#250). A save is found only by its player and its id together, so a query that takes
-- the player from the sign-in can never reach somebody else's.

CREATE TABLE saves (
  -- RESTRICT: a player with saves cannot be deleted by accident.
  player_id TEXT NOT NULL REFERENCES players (id) ON DELETE RESTRICT,
  -- Made by the browser. Two players could have the same one without harm.
  id TEXT NOT NULL,
  campaign TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('auto', 'battle', 'named')),
  -- Typed by the player. Never shown to the admin.
  name TEXT,
  format INTEGER NOT NULL,
  -- Goes up by one at every write. A write names the number it was based on.
  rev INTEGER NOT NULL CHECK (rev > 0),
  -- The browser's clock, for show.
  saved_at TEXT NOT NULL,
  -- The server's clock, milliseconds since 1970.
  stored_at INTEGER NOT NULL,
  -- JSON of CampaignSummary, checked field by field. All the admin sees.
  summary TEXT NOT NULL,
  -- Random, from the browser: the same write arriving twice is stored once.
  stamp TEXT,
  -- JSON of CampaignState. Last, so that a list never reads it.
  state TEXT NOT NULL,
  PRIMARY KEY (player_id, id)
) STRICT;

CREATE INDEX saves_newest ON saves (player_id, stored_at);
