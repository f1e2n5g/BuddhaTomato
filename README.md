# 佛系番茄鐘 · BuddhaTomato

> Q 版佛像 × 禪意番茄鐘 × Cloudflare Workers + D1 + R2 + lofi 佛經

> 一呼一吸 · 自在當下。

---

## 快速開始

```bash
# 1. 安裝
npm install

# 2. 建立 Cloudflare 資源（需先 wrangler login）
npx wrangler d1 create buddhatomato
#  ↑ 把回傳的 database_id 貼到 wrangler.jsonc 的 d1_databases[0].database_id
npx wrangler r2 bucket create buddhatomato-music
npx wrangler secret put SESSION_SECRET
#  ↑ 隨機 32+ 字元字串（例如 openssl rand -hex 32）
npx wrangler secret put MINIMAX_API_KEY   # 選填；用 admin 生成音樂與 AI 問神才需要

# 3. 套用 D1 migrations（本機 + 線上）
npm run db:migrate:local
npm run db:migrate

# 4. 啟動 Vite dev server（含 HMR + Worker in workerd）
npm run dev          # http://localhost:5173
```

> 第一次跑時可順手 `npm run icons:generate` 重生 PWA 圖示（已隨 repo commit）。

## 部署

```bash
npm run build        # tsc -b + vite build → dist/client/
npm run deploy       # wrangler deploy
# 或一行：
npm run build && npm run deploy
```

> 第一次 deploy 後，記得到 Cloudflare Dashboard 把 `MINIMAX_API_KEY` / `SESSION_SECRET` 設到 Worker 的 Secrets。
> AI 問神使用 `MINIMAX_CHAT_MODEL=MiniMax-M3`，音樂生成使用 `MINIMAX_MUSIC_MODEL=music-2.6`。

## Vite 開發

`@cloudflare/vite-plugin` 讓 Worker 跑在 `workerd`（與 production 同一 runtime），所以
`/api/*` 路由在 dev/preview 都跟線上一致；D1 與 R2 由 miniflare 提供 local stub。
要重置本機 D1：

```bash
rm -rf .wrangler
npm run db:migrate:local
```

`npm run preview` 會 build production 產物後再用 workerd 模擬上線行為，是改 PR 前最後驗證站。

---

## 架構

```
┌──────────── Cloudflare Worker (Hono) ────────────┐
│   src/server/index.ts                            │
│      ├── /api/auth/{register,login,logout}      │
│      ├── /api/me                                │
│      ├── /api/settings  (GET/PUT)               │
│      ├── /api/sessions  (POST/GET)              │
│      ├── /api/stats     (GET)                   │
│      ├── /api/tracks    (GET 列表)              │
│      ├── /api/tracks/:id/stream  (Range)        │
│      ├── /api/oracle    (神祇清單 + AI 解答)    │
│      └── /api/admin/tracks  (上傳/編輯/刪)      │
│   * 其餘路徑：env.ASSETS.fetch(req)              │
└────────┬─────────────┬──────────────────────────┘
         │             │
   ┌─────▼─────┐ ┌─────▼─────┐
   │    D1     │ │    R2     │
   │ buddhatom.│ │  music    │
   │ users     │ │  tracks/  │
   │ sessions  │ │   *.mp3   │
   │ settings  │ └───────────┘
   │ tracks    │
   │ tokens    │
   └───────────┘
         ▲
         │ fetch(credentials:include)  ← 也被 Service Worker 攔截
┌────────┴──────────────────────────────────────┐
│   Vite + TypeScript SPA (src/client/)         │
│      ├── audio.ts  Web Audio 合成 + R2 串流   │
│      ├── buddha.ts Q 版佛像 SVG（3 風格×4 態）│
│      ├── api.ts    fetch 包裝 → window.ZenAPI│
│      ├── app.ts    計時 + 認證 + 統計         │
│      ├── tweaks.ts 設定面板（diff 更新版）    │
│      ├── admin.ts  住持後台                   │
│      ├── shortcuts.ts   鍵盤快捷鍵            │
│      ├── notify.ts       Web Notifications    │
│      ├── wakelock.ts     Screen Wake Lock     │
│      ├── install-prompt.ts PWA 安裝提示      │
│      └── sw-register.ts  Workbox SW 註冊     │
│   Service Worker（workbox generateSW）        │
│      ├── app shell precache                   │
│      ├── /api/tracks  → StaleWhileRevalidate  │
│      └── /api/tracks/:id/stream → CacheFirst  │
└──────────────────────────────────────────────┘
```

### 認證
Email + 密碼，PBKDF2-SHA256 100k iter，session token sha256 雜湊存 D1
`user_tokens`，cookie `bt_session`（HttpOnly + SameSite=Lax，prod 加 Secure）。
**首位註冊者自動 is_admin=1。**

### 統計
- 未登入：localStorage（`bt_stats_v1`）—— 跟原本一樣可用。
- 登入後：`/api/stats?tz=<分鐘>` 由 Worker 從 `sessions` 表計算今日/累計/連續天數/週柱狀圖；失敗自動 fallback 到 localStorage。
- 離線完成的 session 會排進 `bt_pending_sessions_v1`，online 事件觸發時 flush。

### 梵音與問神
- 內建 Web Audio 背景音：山澗流水、暮鼓晨鐘、晨鐘清磬、梵唱低迴、松風古琴、雨打禪房、林間風鈴、修道院鐘影、愛琴海豎琴。
- 問神面板支援東方/西方神祇 persona，使用 Worker 後端代理 MiniMax `MiniMax-M3`，API key 不會進入前端 bundle。

### 設定（Tweaks 面板）
頂列「設定」按鈕 → 右側滑出面板。佛像畫風（墨筆／圓潤／剪紙）、配色（朱砂/抹茶/金）、字體、動效強度、禪語、墨夜、**完成時通知我**、**保持螢幕開啟**、**📲 安裝到主畫面**。
- 未登入：localStorage（`bt_tweaks_v1`）
- 登入後：每次改動 PUT `/api/settings`（只送被改的欄位）；登入後也會 GET 一次蓋掉本地

### 音樂
- 4 軌「synth-*」是內建 Web Audio 合成，永遠可用，做為離線/初始 fallback。
- R2 軌經 `/api/tracks/:id/stream` 由 Worker 代理，支援 HTTP Range（可拖曳進度），cache-control: 1h。
- Service Worker 對 `/api/tracks/:id/stream` 做 `CacheFirst`（含 `rangeRequests`），已聽過的曲子可離線重播。

### PWA / UX
- 安裝：瀏覽器網址列右側 / 設定面板「📲 安裝到主畫面」按鈕。
- 快捷鍵：`Space` / `R` / `1·2·3` / `S` / `T` / `M` / `?` / `Esc`（輸入框 focus 時自動暫停）。
- Wake Lock：focus 期間保持螢幕開啟（iOS 16.4+ / Chrome 84+）。
- 通知：focus / break 完成時彈出系統通知。

---

## 加新曲（Music 2.6 → R2 → D1）

提示詞放在 `prompts/`，4 首範本已準備好（與 Music 2.6 music-2.6 模型相容）：

| ID | 標題 | 類別 | BPM | Key |
|---|---|---|---|---|
| `lofi-heart-sutra-01` | 心經・雨夜 Lofi | focus | 72 | A minor |
| `lofi-amitabha-evening-02` | 南無阿彌陀佛・晚課 Lofi | focus | 68 | D minor |
| `lofi-zen-drone-03` | 禪定・無人聲 | focus | 60 | D minor |
| `lofi-woodfish-boombap-04` | 木魚 Boom Bap | break | 88 | F major |

### 方法 A：用腳本一次完成

```bash
export REPLICATE_API_TOKEN=r8_xxxxx
node scripts/upload-track.mjs prompts/lofi-heart-sutra-01.txt \
  lofi-heart-sutra-01 "心經・雨夜 Lofi" focus
# 腳本最後會印一段 wrangler d1 execute SQL — 複製貼上即可註冊
```

### 方法 B：用 admin 後台

1. 登入後到 `/admin.html`（住持專用）
2. 自己去 Replicate 跑 `minimax/music-2.6`，下載 mp3
3. 在後台填 ID／標題／類別／拖檔上傳（同一個請求會寫 R2 + D1）

---

## 開發小抄

```bash
# 看本機 D1 table
npx wrangler d1 execute DB --local --command "SELECT id, email, is_admin FROM users"
npx wrangler d1 execute DB --local --command "SELECT id, type, duration_minutes FROM sessions ORDER BY started_at DESC LIMIT 10"

# 看本機 R2 物件
npx wrangler r2 object list buddhatomato-music

# 重設本機（小心：清空所有資料）
rm -rf .wrangler
npm run db:migrate:local

# 線上一鍵
npm run db:migrate && npm run deploy

# 重生 PWA icons（從 public/icon-source.svg）
npm run icons:generate

# TS 型別檢查（不 emit）
npm run typecheck
```

## 檔案結構

```
.
├── index.html                 (Vite entry)
├── admin.html                 (Vite entry)
├── vite.config.ts             (Cloudflare + PWA plugins)
├── tsconfig.json              (project references)
├── tsconfig.client.json
├── tsconfig.server.json
├── wrangler.jsonc
├── package.json
├── README.md
├── CHANGELOG.md
├── public/                    (Vite static assets)
│   ├── favicon.svg
│   ├── pwa-192x192.png
│   ├── pwa-512x512.png
│   ├── apple-touch-icon.png
│   └── icon-source.svg         (PWA icons master)
├── src/
│   ├── client/                 (Vite/TypeScript frontend)
│   │   ├── main.ts             (index.html entry, wires UX modules)
│   │   ├── admin.ts            (admin.html entry)
│   │   ├── app.ts              (timer + auth + stats + visibility)
│   │   ├── audio.ts            (Web Audio synth + R2 stream)
│   │   ├── api.ts              (fetch wrapper)
│   │   ├── buddha.ts           (SVG factory)
│   │   ├── tweaks.ts           (settings panel, diff updates)
│   │   ├── types.ts            (shared types)
│   │   ├── shortcuts.ts        (keyboard)
│   │   ├── notify.ts           (Web Notifications)
│   │   ├── wakelock.ts         (Screen Wake Lock)
│   │   ├── install-prompt.ts   (PWA beforeinstallprompt)
│   │   ├── sw-register.ts      (Workbox SW registration)
│   │   └── styles/zen.css
│   └── server/                 (Hono Worker)
│       ├── index.ts
│       ├── auth.ts             (PBKDF2 + cookie tools)
│       ├── bindings.ts
│       ├── db.ts               (row types + defaults)
│       ├── middleware.ts       (requireAuth/requireAdmin)
│       ├── minimax.ts          (Music 2.6 client)
│       └── routes/
│           ├── auth.ts
│           ├── me.ts
│           ├── settings.ts
│           ├── sessions.ts
│           ├── stats.ts
│           ├── tracks.ts
│           └── admin.ts
├── migrations/
│   ├── 0001_init.sql
│   └── 0002_seed_tracks.sql    (4 軌 synth fallback)
├── prompts/                    (Music 2.6 prompts)
├── scripts/
│   ├── upload-track.mjs        (Replicate → R2 → print SQL)
│   ├── generate-music.mjs      (batch generate 6 tracks)
│   └── generate-pwa-icons.mjs  (SVG master → PWA PNGs)
├── design/                     (設計探索，與 production 無關)
├── music/                      (Music 2.6 參考與生成結果)
├── screenshots/                (畫面截圖)
└── .dev.vars
```

---

## 驗證流程

1. `npm run dev` → `http://localhost:5173` → 原本 SPA 顯示無誤
2. `npm run typecheck` → TS 全部通過
3. 註冊第一位 → DevTools `Set-Cookie: bt_session=...; HttpOnly`；`SELECT is_admin FROM users` = 1 → 頂列「管理」連結出現
4. 跑完一輪 focus → `SELECT * FROM sessions` 多 1 列；功德簿與面板一致
5. 重複 POST 同個 id → 仍 1 列（INSERT OR IGNORE）
6. 進 `/admin`，上傳 mp3 → 主頁下拉看得到 → 播放，DevTools Network 應有 `206 Partial Content` + `Content-Range`
7. 開設定面板切換佛像畫風／配色 → 即時生效；登出登入後仍保留（D1 同步）
8. 登出 → 統計回到 localStorage，synth 音仍可用
9. 快捷鍵測試：Space 暫停、R 重置、1/2/3 切換、T 設定、Esc 關
10. DevTools → Application → Service Workers 有註冊的 `/sw.js`；Manifest 正確
11. DevTools → Network 對 `/api/tracks` 第二次請求 `from service worker`
12. `npm run build` → `dist/client/` 產出 + service worker bundled

---

`一花一世界，一葉一菩提。`
