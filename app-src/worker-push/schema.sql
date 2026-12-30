-- Jotty Analytics — Cloudflare D1 (SQLite) schema
-- Anonymous, aggregate-only usage analytics. No note text, titles, task text or audio
-- is ever uploaded. Run against the `jotty-analytics` database:
--   npx wrangler d1 execute jotty-analytics --remote --file=app-src/worker-push/schema.sql
-- (or through the D1 REST API: POST /accounts/{account_id}/d1/database/{db_id}/query)

CREATE TABLE IF NOT EXISTS devices (
  client_id TEXT PRIMARY KEY,
  platform TEXT NOT NULL DEFAULT 'other',      -- ios | android | desktop | other
  installed INTEGER NOT NULL DEFAULT 0,        -- 1 when opened as standalone (PWA)
  lang TEXT NOT NULL DEFAULT 'fa',             -- fa | en
  app_version TEXT NOT NULL DEFAULT '',
  push_enabled INTEGER NOT NULL DEFAULT 0,     -- 1 when push notifications are enabled
  models_downloaded TEXT NOT NULL DEFAULT '[]',-- JSON array of model pack ids, e.g. ["en-fa"]
  notes_count INTEGER NOT NULL DEFAULT 0,
  tasks_open INTEGER NOT NULL DEFAULT 0,
  tasks_done INTEGER NOT NULL DEFAULT 0,
  reminders_active INTEGER NOT NULL DEFAULT 0,
  first_seen_at INTEGER NOT NULL,              -- ms since epoch (UTC)
  last_seen_at INTEGER NOT NULL                -- ms since epoch (UTC)
);

CREATE INDEX IF NOT EXISTS idx_devices_last_seen ON devices(last_seen_at);

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client_id TEXT NOT NULL,
  day TEXT NOT NULL,                           -- YYYY-MM-DD (UTC)
  event_name TEXT NOT NULL,
  meta TEXT,                                   -- tiny JSON of fixed values only, e.g. {"model":"en-fa"}
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_day_event ON events(day, event_name);
CREATE INDEX IF NOT EXISTS idx_events_client_day ON events(client_id, day);

CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  url TEXT NOT NULL DEFAULT './',
  filter_lang TEXT NOT NULL DEFAULT 'all',      -- all | fa | en
  filter_platform TEXT NOT NULL DEFAULT 'all',  -- all | ios | android | desktop
  total_targeted INTEGER NOT NULL DEFAULT 0,
  sent_ok INTEGER NOT NULL DEFAULT 0,
  sent_failed INTEGER NOT NULL DEFAULT 0,
  expired_removed INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
