-- 0003_more_synth_tracks.sql · 追加內建合成禪音
-- 既有資料庫套用時用 INSERT OR IGNORE，避免重複種入。
INSERT OR IGNORE INTO tracks (id, title, category, duration_seconds, r2_key, content_type, is_published) VALUES
  ('synth-dawn-chime',  '晨鐘清磬',   'focus', 0, 'synth://dawn-chime',  'audio/synth', 1),
  ('synth-sutra-drone', '梵唱低迴',   'focus', 0, 'synth://sutra-drone', 'audio/synth', 1),
  ('synth-pine-guqin',  '松風古琴',   'focus', 0, 'synth://pine-guqin',  'audio/synth', 1),
  ('synth-monastery',   '修道院鐘影', 'break', 0, 'synth://monastery',   'audio/synth', 1),
  ('synth-aegean-lyre', '愛琴海豎琴', 'break', 0, 'synth://aegean-lyre', 'audio/synth', 1);
