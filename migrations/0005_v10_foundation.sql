PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS daily_stats (
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  day           TEXT NOT NULL,
  focus_minutes INTEGER NOT NULL DEFAULT 0,
  merit         INTEGER NOT NULL DEFAULT 0,
  updated_at    INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY (user_id, day)
);

INSERT INTO daily_stats (user_id, day, focus_minutes, merit, updated_at)
SELECT
  user_id,
  strftime('%Y-%m-%d', datetime(CASE WHEN started_at > 1000000000000 THEN CAST(started_at / 1000 AS INTEGER) ELSE started_at END, 'unixepoch')),
  COALESCE(SUM(CASE WHEN type = 'focus' THEN duration_minutes ELSE 0 END), 0),
  COALESCE(SUM(CASE WHEN type = 'focus' THEN 1 ELSE 0 END), 0),
  unixepoch()
FROM sessions
WHERE type = 'focus'
GROUP BY user_id, strftime('%Y-%m-%d', datetime(CASE WHEN started_at > 1000000000000 THEN CAST(started_at / 1000 AS INTEGER) ELSE started_at END, 'unixepoch'))
ON CONFLICT(user_id, day) DO UPDATE SET
  focus_minutes = excluded.focus_minutes,
  merit = excluded.merit,
  updated_at = unixepoch();

CREATE TABLE IF NOT EXISTS focus_intentions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT UNIQUE,
  text       TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_focus_intentions_user_created ON focus_intentions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS focus_reflections (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id TEXT UNIQUE REFERENCES sessions(id) ON DELETE SET NULL,
  mood       TEXT,
  obstacle   TEXT,
  next_step  TEXT,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_focus_reflections_user_created ON focus_reflections(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS oracle_threads (
  id         TEXT PRIMARY KEY,
  user_id    TEXT REFERENCES users(id) ON DELETE CASCADE,
  deity_id   TEXT NOT NULL,
  title      TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_oracle_threads_user_updated ON oracle_threads(user_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS oracle_messages (
  id         TEXT PRIMARY KEY,
  thread_id  TEXT NOT NULL REFERENCES oracle_threads(id) ON DELETE CASCADE,
  role       TEXT NOT NULL CHECK (role IN ('user','assistant')),
  content    TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_oracle_messages_thread_created ON oracle_messages(thread_id, created_at ASC);

CREATE TABLE IF NOT EXISTS ritual_presets (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  pantheon    TEXT NOT NULL CHECK (pantheon IN ('east','west','neutral')),
  purpose     TEXT NOT NULL,
  deity_id    TEXT,
  track_id    TEXT,
  accent      TEXT,
  prompt      TEXT,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

INSERT OR IGNORE INTO ritual_presets (id, title, pantheon, purpose, deity_id, track_id, accent, prompt) VALUES
('morning-bell', '晨間啟動', 'east', '開始一天前安定心緒，立下今日一念。', 'wenchang', 'synth-morning-bell', '#B3402A', '以清晨鐘聲提醒使用者寫下今日最重要的一件事。'),
('deep-work', '深度工作', 'neutral', '給創作者與自學者使用的長專注儀式。', 'athena', 'synth-stream', '#7A8B6F', '用簡短策略語氣協助拆出下一步，避免分心。'),
('night-return', '夜間收束', 'west', '睡前整理今日完成與未竟之事。', 'apollo', 'synth-aegean-harp', '#C9A227', '用柔和語氣協助回顧今日，將未完成交還明日。');

CREATE TABLE IF NOT EXISTS soundscape_presets (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  purpose     TEXT NOT NULL,
  layers_json TEXT NOT NULL,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  updated_at  INTEGER NOT NULL DEFAULT (unixepoch())
);

INSERT OR IGNORE INTO soundscape_presets (id, title, purpose, layers_json) VALUES
('forest-bell', '林間晨鐘', '清晨、閱讀、寫作前使用', '{"stream":0.58,"bell":0.32,"wind":0.25,"woodfish":0.12}'),
('rain-temple', '雨夜禪房', '夜間收束、情緒安定', '{"rain":0.62,"drone":0.35,"bell":0.18,"chant":0.16}'),
('clear-focus', '清明深工', '深度工作、考前整理', '{"stream":0.34,"qin":0.28,"bell":0.22,"noise":0.14}');

CREATE TABLE IF NOT EXISTS public_prayers (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  display_name TEXT,
  content     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','rejected','reported')),
  report_count INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch()),
  reviewed_at INTEGER,
  reviewed_by TEXT REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_public_prayers_status_created ON public_prayers(status, created_at DESC);

CREATE TABLE IF NOT EXISTS share_cards (
  id          TEXT PRIMARY KEY,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  card_type   TEXT NOT NULL DEFAULT 'merit',
  payload_json TEXT NOT NULL,
  is_public   INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_share_cards_user_created ON share_cards(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id          TEXT PRIMARY KEY,
  actor_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id   TEXT,
  detail_json TEXT,
  created_at  INTEGER NOT NULL DEFAULT (unixepoch())
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS rate_limits (
  key          TEXT PRIMARY KEY,
  window_start INTEGER NOT NULL,
  count        INTEGER NOT NULL
);
