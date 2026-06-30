-- 0002_seed_tracks.sql · 種入 4 軌內建合成音作為 fallback
-- r2_key 以 'synth://' 開頭，前端見到此前綴改走 Web Audio 程序合成。
INSERT INTO tracks (id, title, category, duration_seconds, r2_key, content_type, is_published) VALUES
  ('synth-stream', '山澗流水', 'focus', 0, 'synth://stream', 'audio/synth', 1),
  ('synth-bell',   '暮鼓晨鐘', 'focus', 0, 'synth://bell',   'audio/synth', 1),
  ('synth-rain',   '雨打禪房', 'break', 0, 'synth://rain',   'audio/synth', 1),
  ('synth-wind',   '林間風鈴', 'break', 0, 'synth://wind',   'audio/synth', 1);
