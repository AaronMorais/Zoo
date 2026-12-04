-- Where the counter keeps what it is told. See worker.js.
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts INTEGER NOT NULL,   -- when the counter heard about it, milliseconds since 1970
  day TEXT NOT NULL,     -- the same as a UTC date, 2026-12-04
  event TEXT NOT NULL,   -- open, run_start, run_end, run_quit, rank_up, screen, error, view, cta
  platform TEXT NOT NULL, -- site (the front page), web (the game in a browser), ios, android
  build TEXT,
  visitor TEXT,          -- the same for one visitor for one day, then different. Cannot be turned back into an address.
  session TEXT,          -- one opening of the game or page
  country TEXT,
  region TEXT,
  city TEXT,
  network TEXT,          -- the internet provider or company the request came through
  ua TEXT,               -- what the browser or app says it is
  lang TEXT,
  screen TEXT,           -- 1800x1043@2
  input TEXT,            -- mouse, touch or pen
  ref TEXT,              -- the site that linked here, if any
  props TEXT             -- the rest, as JSON
);
CREATE INDEX IF NOT EXISTS events_day ON events (day, event);
CREATE INDEX IF NOT EXISTS events_session ON events (session);
CREATE TABLE IF NOT EXISTS salts (day TEXT PRIMARY KEY, salt TEXT NOT NULL);
