-- 0001_init.sql · BuddhaTomato schema
PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id            TEXT PRIMARY KEY,                  -- UUID
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,                     -- "pbkdf2$sha256$<iter>$<salt_b64>$<hash_b64>"
  is_admin      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE sessions (
  id               TEXT PRIMARY KEY,               -- client UUID (idempotent inserts via INSERT OR IGNORE)
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       INTEGER NOT NULL,
  completed_at     INTEGER,
  duration_minutes INTEGER NOT NULL,
  type             TEXT NOT NULL CHECK (type IN ('focus','short_break','long_break')),
  task_label       TEXT
);
CREATE INDEX idx_sessions_user_started ON sessions(user_id, started_at DESC);

CREATE TABLE user_settings (
  user_id              TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  work_minutes         INTEGER NOT NULL DEFAULT 25,
  short_break_minutes  INTEGER NOT NULL DEFAULT 5,
  long_break_minutes   INTEGER NOT NULL DEFAULT 15,
  long_break_interval  INTEGER NOT NULL DEFAULT 4,
  sound_on             INTEGER NOT NULL DEFAULT 1,
  dark                 INTEGER NOT NULL DEFAULT 0,
  buddha_style         TEXT    NOT NULL DEFAULT 'ink',       -- 'ink' | 'sticker' | 'papercut'
  cinnabar             TEXT    NOT NULL DEFAULT '#B3402A',
  matcha               TEXT    NOT NULL DEFAULT '#7A8B6F',
  gold                 TEXT    NOT NULL DEFAULT '#C9A227',
  font                 TEXT    NOT NULL DEFAULT 'Noto Serif TC',
  anim_intensity       INTEGER NOT NULL DEFAULT 100,
  quotes_on            INTEGER NOT NULL DEFAULT 1,
  updated_at           INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE TABLE tracks (
  id               TEXT PRIMARY KEY,               -- e.g. 'lofi-heart-sutra-01'
  title            TEXT NOT NULL,
  category         TEXT NOT NULL CHECK (category IN ('focus','break')),
  duration_seconds INTEGER,
  r2_key           TEXT UNIQUE NOT NULL,           -- 'tracks/xxx.mp3' or 'synth://<id>' for built-in
  content_type     TEXT NOT NULL DEFAULT 'audio/mpeg',
  uploaded_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  is_published     INTEGER NOT NULL DEFAULT 1,
  source_prompt    TEXT,                            -- optional: the Replicate prompt used
  created_at       INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX idx_tracks_category_pub ON tracks(category, is_published);

CREATE TABLE user_tokens (
  token_hash    TEXT PRIMARY KEY,                   -- sha256 hex of (raw_token + SESSION_SECRET)
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  expires_at    INTEGER NOT NULL,
  last_used_at  INTEGER
);
CREATE INDEX idx_user_tokens_user ON user_tokens(user_id);
