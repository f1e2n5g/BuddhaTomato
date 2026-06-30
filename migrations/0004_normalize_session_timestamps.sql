-- 0004_normalize_session_timestamps.sql · 將誤存為毫秒的 session 時間修回 Unix seconds
UPDATE sessions
   SET started_at = CAST(started_at / 1000 AS INTEGER)
 WHERE started_at > 1000000000000;

UPDATE sessions
   SET completed_at = CAST(completed_at / 1000 AS INTEGER)
 WHERE completed_at IS NOT NULL
   AND completed_at > 1000000000000;
