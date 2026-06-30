# Changelog

All notable changes to BuddhaTomato are documented in this file.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
Versioning: [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Planned
- 修 first-user-is-admin race（用 DB-level `INSERT WHERE NOT EXISTS`）
- `user_tokens.last_used_at` 改採樣（每 60s 才寫一次）
- 修 stats 60 天 total 漏算（用 daily aggregate table）
- Rate limit / CSRF token
- `Math.max(25, ...)` 柱狀圖最小高度（依實際資料縮放）
- 移除 `crypto.randomUUID()` 死碼
- localStorage key 命名統一（移除 `bt_pending_sessions` 舊名）
- `minimax.ts` 與 `scripts/generate-music.mjs` 共用
- `task_label` UI
- 歷史熱力圖（365 天）
- i18n（中／英切換）
- 匯出 / 匯入設定
- `migrations/0003_indexes.sql`：`CREATE INDEX idx_sessions_user_type_started ON sessions(user_id, type, started_at DESC)`

## [0.2.0] - 2026-06-20

### Changed — 重大架構升級
- **前端改寫為 Vite + TypeScript**：vanilla JS 全部轉成 TS modules；`@cloudflare/vite-plugin` 讓 Worker 在 `workerd` 跑（dev/preview 與 production 100% 一致）。
- **Tweaks 面板 diff 更新**：每個 widget 持有自己的 DOM 參考，`setKey` 只更新對應節點，不再 `innerHTML = ""` 整塊重繪。
- **檔案結構重整**：
  - `public/index.html` / `public/admin.html` → 根目錄 `index.html` / `admin.html`（Vite entries）
  - `public/js/*.js` (6 個) → `src/client/*.ts`
  - `public/css/zen.css` → `src/client/styles/zen.css`
  - `src/*` (Worker 9 個檔) → `src/server/*`（含 `routes/`）
  - `public/` 現在只放 Vite 靜態資產（favicon、PWA icons）
- **wrangler.jsonc 去重**：移除重複的 D1 binding（`DB` / `buddhatomato`）與 R2 binding（`MUSIC` / `buddhatomato_music`），保留唯一。
- **localStorage key 統一**：`bt_pending_sessions` → `bt_pending_sessions_v1`。
- **修 `app.ts` auth render 順序**：先全部隱藏再依 serverUser 顯示，避免 `/me` 失敗時的 stale state。

### Added — 前端 UX 升級
- **PWA**：`vite-plugin-pwa` + `generateSW`，`registerType: "prompt"`（不打斷番茄鐘）。
  - App shell 預快取
  - `/api/tracks` → `StaleWhileRevalidate`（1 day, 50 entries）
  - `/api/tracks/:id/stream` → `CacheFirst` + `rangeRequests: true`（1h, 200 entries，可離線播放）
  - Manifest：name / theme `#B3402A` / background `#F6F1E7` / `display: standalone` / icons 192+512（含 maskable）
  - 「有新版本」與「已可離線」toast 提示
- **鍵盤快捷鍵**（`src/client/shortcuts.ts`）：
  - `Space` 開始／暫停、`R` 重置、`1/2/3` 切換 mode、`S` 功德簿、`T` 設定、`M` 音樂、`?` 說明、`Esc` 關閉
  - 輸入框 focus 時自動暫停
- **Web Notifications**（`src/client/notify.ts`）：Tweaks 面板加「完成時通知我」開關，soft-prompt → user gesture 觸發 `requestPermission()`。
- **Screen Wake Lock**（`src/client/wakelock.ts`）：Tweaks 面板加「保持螢幕開啟」開關，focus 開始時 acquire，pause/break 時 release；OS 在背景 tab 撤銷時自動 re-acquire。
- **頁面可見性感知**：`visibilitychange` 時暫停 tick，恢復可見時用 `endTime` 重算 `remaining` 重啟 `setInterval`，省電且精準。
- **PWA 安裝提示**：Tweaks 面板出現「📲 安裝到主畫面」按鈕（`beforeinstallprompt` 攔截）。
- **PWA icons**：Q 版佛 + 番茄 + 印章 SVG master → `favicon.svg` / `pwa-192x192.png` / `pwa-512x512.png` / `apple-touch-icon.png`（用 `@resvg/resvg-js` 生成）。
- **音訊程式碼分割**：`manualChunks` 把 `audio.ts` 切出去，使用者首次播放音樂才下載。

### Fixed
- Tweaks 面板不再 `rerender()` 整塊 DOM，UX 滑順無閃爍。
- Admin 後台 PATCH 不再混用 raw fetch，全部走 `ZenAPI`。
- 從 `music.ts` 移除 `try { … } catch (e) {}` 的無訊息吞錯。
- `loadRemoteSettingsAndTracks()` 內 `await` chain 不再 fire-and-forget 導致 race。

### Developer
- 新增 `tsconfig.client.json` / `tsconfig.server.json` 雙 tsconfig（project references）。
- 新增 `vite.config.ts`（含 `cloudflare()` 與 `VitePWA()` plugins）。
- 新增 `scripts/generate-pwa-icons.mjs`（從 SVG master 生成 PNG）。
- `package.json` scripts 改用 Vite：`dev` / `build` / `preview` / `deploy` / `typecheck`。
- 型別：新增 `src/client/types.ts`（User / Session / Settings / Track / Mode 等）。
- 刪除殘檔：根目錄 `BuddhaTomato.html` / `Design Explorations.html` / `schema.sql`（已過時；migrations 是 source of truth）。

## [0.1.0] - 2025-06-10

### Added
- 初始版本：Cloudflare Workers + D1 + R2 + Hono + vanilla JS SPA。
- Q 版佛像 × 禪意番茄鐘（3 種畫風 × 4 態）。
- 認證：Email + 密碼，PBKDF2-SHA256 100k iter，session token sha256 + secret。
- 設定：佛像畫風、配色、字體、動效強度、禪語、墨夜。
- 音樂：4 軌內建 Web Audio 合成 + R2 串流（HTTP Range），admin 可上傳新曲。
- 統計：未登入用 localStorage，登入後用 `/api/stats?tz=`。
- 離線排隊：`bt_pending_sessions` + `online` 事件 flush。
- Admin 後台：`/admin.html` 上傳／編輯／刪除曲目，首位註冊者為 admin。
