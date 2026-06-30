// src/client/app.ts — 計時狀態機 / 功德 / 統計 / 禪語 / UI 接線
// Exposes window.ZenApp.{applyTweaks, pushSettings, user} for the Tweaks panel.
// v0.2.0: 頁面可見性感知（背景 tab 暫停 tick）、修 auth render 順序、修 LS key 命名、
//         pending_sessions 統一為 bt_pending_sessions_v1。
import type { Mode, PendingSession, ServerStats, ServerUser, UserSettings } from "./types";
import { CHILLBUDDHA_TRACKS, type ChillBuddhaTrack } from "./chillbuddha";

const MODES: Record<Mode, { label: string; min: number; accentVar: string }> = {
  focus: { label: "專注", min: 25, accentVar: "--cinnabar" },
  short_break: { label: "小憩", min: 5, accentVar: "--matcha" },
  long_break: { label: "長憩", min: 15, accentVar: "--matcha" },
};

const QUOTES: readonly string[] = [
  "一花一世界，一葉一菩提",
  "應無所住，而生其心",
  "菩提本無樹，明鏡亦非臺",
  "本來無一物，何處惹塵埃",
  "平常心是道",
  "吃茶去",
  "行亦禪，坐亦禪",
  "心若無事，便是晴天",
  "念起即覺，覺之即無",
  "雲在青天，水在瓶",
  "春有百花秋有月，夏有涼風冬有雪",
  "萬法歸一，一歸何處",
];

const LS_STATE = "bt_timer_v1";
const LS_STATS = "bt_stats_v1";
const LS_PENDING = "bt_pending_sessions_v1";
const LS_AUDIO_SOURCE = "bt_audio_source_v1";
const LS_CHILLBUDDHA_TRACK = "bt_chillbuddha_track_v1";
const LS_BILI_VIEW = "bt_bilibili_view_v1";

/* ---------------- state ---------------- */
let mode: Mode = "focus";
let running = false;
let endTime: number | null = null;
let remaining = MODES.focus.min * 60;
let cycleDone = 0;
let tickId: ReturnType<typeof setInterval> | null = null;
let quoteId: ReturnType<typeof setInterval> | null = null;
let quoteIdx = Math.floor(Math.random() * QUOTES.length);
let tweaks: UserSettings = {
  workMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  longBreakInterval: 4,
  soundOn: true,
  dark: false,
  buddhaStyle: "ink",
  cinnabar: "#B3402A",
  matcha: "#7A8B6F",
  gold: "#C9A227",
  font: "Noto Serif TC",
  animIntensity: 100,
  quotesOn: true,
  notifyOnComplete: false,
  keepAwake: false,
};
let sessionStartedAt: number | null = null;
let sessionId: string | null = null;
let serverUser: ServerUser | null = null;
let serverStatsAvailable = false;

function currentTaskLabel(): string | null {
  const el = document.getElementById("taskLabel") as HTMLInputElement | null;
  const text = el?.value.trim() ?? "";
  return text ? text.slice(0, 180) : null;
}

/* ---------------- els ---------------- */
interface Els {
  timeText: HTMLElement;
  ringProgress: SVGCircleElement;
  startBtn: HTMLButtonElement;
  beads: HTMLElement;
  quote: HTMLElement;
  buddhaStage: HTMLElement;
  buddhaHolder: HTMLElement;
  petals: HTMLElement;
  woodfish: HTMLElement;
  audioSourceSelect: HTMLSelectElement;
  musicInner: HTMLElement;
  trackSelect: HTMLSelectElement;
  ambientChips: HTMLElement;
  modeStatus: HTMLElement;
  ambientStatus: HTMLElement;
  playBtn: HTMLButtonElement;
  playIcon: HTMLElement;
  pauseIcon: HTMLElement;
  volWrap: HTMLElement;
  vol: HTMLInputElement;
  biliViewBtn: HTMLButtonElement;
  biliPlayerShell: HTMLElement;
  biliPlayer: HTMLIFrameElement;
  toast: HTMLElement;
  darkLabel: HTMLElement;
}
const $ = (id: string): HTMLElement | null => document.getElementById(id);
let els!: Els; // assigned in init() after we know DOM is ready
let woodfishPageHits = 0;

/* ---------------- stats (localStorage fallback) ---------------- */
function todayKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
type LocalStats = { days: Record<string, { merit: number; focusMin: number }> };
function loadStats(): LocalStats {
  try {
    const raw = localStorage.getItem(LS_STATS);
    if (!raw) return { days: {} };
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { days: {} };
    if (!parsed.days) parsed.days = {};
    return parsed as LocalStats;
  } catch {
    return { days: {} };
  }
}
function saveStats(s: LocalStats): void {
  localStorage.setItem(LS_STATS, JSON.stringify(s));
}
function recordFocus(minutes: number): void {
  const s = loadStats();
  const k = todayKey();
  if (!s.days[k]) s.days[k] = { merit: 0, focusMin: 0 };
  s.days[k].merit += 1;
  s.days[k].focusMin += minutes;
  saveStats(s);
}
function recordWoodfish(): void {
  const s = loadStats();
  const k = todayKey();
  if (!s.days[k]) s.days[k] = { merit: 0, focusMin: 0 };
  s.days[k].merit += 1;
  saveStats(s);
  refreshStatsLocal();
}
function statsSummary(): { today: { merit: number; focusMin: number }; total: number; streak: number; week: { key: string; dow: string; min: number }[] } {
  const s = loadStats();
  const today = s.days[todayKey()] || { merit: 0, focusMin: 0 };
  let total = 0;
  Object.values(s.days).forEach((d) => { total += d.merit; });
  let streak = 0;
  const d = new Date();
  while (true) {
    const k = todayKey(d);
    if (s.days[k] && s.days[k].merit > 0) { streak++; d.setDate(d.getDate() - 1); }
    else break;
  }
  const week: { key: string; dow: string; min: number }[] = [];
  const w = new Date();
  w.setDate(w.getDate() - 6);
  for (let i = 0; i < 7; i++) {
    const k = todayKey(w);
    week.push({ key: k, dow: "日一二三四五六"[w.getDay()], min: (s.days[k] || {}).focusMin || 0 });
    w.setDate(w.getDate() + 1);
  }
  return { today, total, streak, week };
}

/* ---------------- ring ---------------- */
const RING_C = 2 * Math.PI * 122;
function setProgress(frac: number): void {
  const rp = els.ringProgress;
  if (!rp) return;
  rp.style.strokeDasharray = String(RING_C);
  rp.style.strokeDashoffset = String(RING_C * frac);
}

/* ---------------- rendering ---------------- */
function fmt(sec: number): string {
  sec = Math.max(0, Math.round(sec));
  return `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
}
function currentRemaining(): number {
  return running && endTime ? (endTime - Date.now()) / 1000 : remaining;
}
function renderTime(): void {
  const total = MODES[mode].min * 60;
  const rem = currentRemaining();
  if (els.timeText) els.timeText.textContent = fmt(rem);
  const woodfishPageTime = $("woodfishPageTime");
  if (woodfishPageTime) woodfishPageTime.textContent = fmt(rem);
  setProgress(1 - rem / total);
  document.title = running ? `${fmt(rem)} · ${MODES[mode].label} — 佛系番茄鐘` : "佛系番茄鐘 BuddhaTomato";
}
function renderBeads(): void {
  if (!els.beads) return;
  [...els.beads.children].forEach((b, i) => (b as HTMLElement).classList.toggle("done", i < cycleDone));
}
function renderModeUI(): void {
  document.querySelectorAll<HTMLElement>(".mode-tab").forEach((b) =>
    b.classList.toggle("active", b.dataset.mode === mode));
  document.documentElement.style.setProperty("--accent", `var(${MODES[mode].accentVar})`);
  if (els.startBtn) {
    els.startBtn.textContent = running ? "暫停" : (currentRemaining() < MODES[mode].min * 60 - 0.5 ? "繼續" : "開始");
  }
  setBuddhaState(running ? (mode === "focus" ? "focus" : "break") : "idle");
  renderSessionStatus();
}
function setBuddhaState(st: string): void {
  const stage = els.buddhaStage;
  if (!stage) return;
  stage.classList.remove("state-idle", "state-focus", "state-break", "state-complete");
  stage.classList.add(`state-${st}`);
}
function mountBuddha(styleId: string): void {
  const holder = els.buddhaHolder;
  if (holder) holder.innerHTML = window.Buddha.svg(styleId);
}
function spawnPetals(): void {
  const wrap = els.petals;
  if (!wrap) return;
  wrap.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const p = document.createElement("span");
    p.className = "petal";
    p.style.left = `${6 + Math.random() * 88}%`;
    p.style.animationDelay = `${(Math.random() * 7).toFixed(2)}s`;
    p.style.setProperty("--fall", `${170 + Math.random() * 95}px`);
    p.style.setProperty("--sway", `${Math.round(-28 + Math.random() * 56)}px`);
    p.style.setProperty("--rot", `${Math.floor(180 + Math.random() * 360)}deg`);
    p.style.setProperty("--dur", `${(6.5 + Math.random() * 3.5).toFixed(2)}s`);
    p.style.setProperty("--start-rot", `${Math.floor(Math.random() * 360)}deg`);
    wrap.appendChild(p);
  }
}
function meritFloat(x: number, y: number, text: string, size = 18): void {
  const el = document.createElement("div");
  el.className = "merit-float";
  el.textContent = text;
  el.style.left = `${x}px`;
  el.style.top = `${y}px`;
  el.style.fontSize = `${size}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1500);
}
function updateWoodfishPageCount(): void {
  const count = $("woodfishPageCount");
  if (count) count.textContent = `本頁 ${woodfishPageHits} 響`;
}

function knockWoodfish(countText: string, target?: HTMLElement, size = 17): void {
  const wf = target ?? els.woodfish;
  if (!wf) return;
  wf.classList.add("knock");
  setTimeout(() => wf.classList.remove("knock"), 130);
  window.ZenAudio.sfx.woodfish();
  const r = wf.getBoundingClientRect();
  meritFloat(r.left + r.width / 2 - 14, r.top - 8, countText, size);
}
function rotateQuote(): void {
  const q = els.quote;
  if (!q) return;
  q.classList.add("fading");
  setTimeout(() => {
    quoteIdx = (quoteIdx + 1) % QUOTES.length;
    q.textContent = QUOTES[quoteIdx];
    q.classList.remove("fading");
  }, 1200);
}
function startQuotes(): void {
  stopQuotes();
  if (!tweaks.quotesOn) return;
  quoteId = setInterval(rotateQuote, 14000);
}
function stopQuotes(): void {
  if (quoteId) { clearInterval(quoteId); quoteId = null; }
}

/* ---------------- timer core ---------------- */
interface TimerState {
  mode: Mode;
  running: boolean;
  endTime: number | null;
  remaining: number;
  cycleDone: number;
}
function persist(): void {
  const s: TimerState = { mode, running, endTime, remaining, cycleDone };
  localStorage.setItem(LS_STATE, JSON.stringify(s));
}

function startTick(): void {
  if (tickId !== null) return;
  // Single setInterval — we derive remaining from endTime/Date.now() each tick
  // so a longer interval (1s) gives correct timing and saves CPU.
  tickId = setInterval(tick, 1000);
}
function stopTick(): void {
  if (tickId !== null) { clearInterval(tickId); tickId = null; }
}
function tick(): void {
  const rem = currentRemaining();
  if (rem <= 0) { complete(); return; }
  renderTime();
}

function start(): void {
  window.ZenAudio.sfx.bowl();
  running = true;
  endTime = Date.now() + remaining * 1000;
  if (!sessionStartedAt) {
    sessionStartedAt = Date.now();
    sessionId = crypto.randomUUID();
    const taskLabel = currentTaskLabel();
    if (mode === "focus" && taskLabel && window.ZenAPI) {
      void window.ZenAPI.post("/api/focus/start", { sessionId, taskLabel }).catch(() => { /* optional */ });
    }
  }
  startTick();
  renderModeUI();
  renderTime();
  if (mode === "focus") startQuotes();
  // UX features side effects
  window.dispatchEvent(new CustomEvent("bt:timerStart", { detail: { mode } }));
  persist();
}

function pause(): void {
  running = false;
  remaining = Math.max(0, ((endTime ?? Date.now()) - Date.now()) / 1000);
  stopTick();
  renderModeUI();
  renderTime();
  window.dispatchEvent(new CustomEvent("bt:timerPause", { detail: { mode } }));
  persist();
}

function reset(): void {
  running = false;
  stopTick();
  remaining = MODES[mode].min * 60;
  endTime = null;
  renderModeUI();
  renderTime();
  window.dispatchEvent(new CustomEvent("bt:timerReset", { detail: { mode } }));
  persist();
}

function switchMode(m: Mode, opts?: { autostart?: boolean }): void {
  mode = m;
  running = false;
  stopTick();
  remaining = MODES[m].min * 60;
  renderModeUI();
  renderTime();
  syncTrackList();
  window.dispatchEvent(new CustomEvent("bt:timerReset", { detail: { mode: m } }));
  persist();
  if (opts?.autostart) start();
}

function complete(): void {
  stopTick();
  running = false;
  const finished = mode;
  let completedSessionId: string | null = sessionId;
  let completedTaskLabel: string | null = null;
  remaining = 0;
  renderTime();

  if (finished === "focus") {
    cycleDone = Math.min(4, cycleDone + 1);
    recordFocus(MODES.focus.min);
    renderBeads();
    setBuddhaState("complete");
    knockWoodfish("功德 +1");
    window.ZenAudio.sfx.bowl();
    if (els.buddhaStage) {
      const r = els.buddhaStage.getBoundingClientRect();
      meritFloat(r.left + r.width / 2 - 30, r.top + 10, "功德 +1", 24);
    }
    toast("一念專注，功德圓滿 · 功德 +1");
    const syncStartedAt = sessionStartedAt;
    const syncCompletedAt = Date.now();
    refreshStatsLocal();
    completedSessionId = sessionId;
    completedTaskLabel = currentTaskLabel();
    void syncSession(finished, syncStartedAt, syncCompletedAt, MODES.focus.min, completedTaskLabel)
      .then((synced) => {
        if (synced) refreshStats();
      });
    sessionStartedAt = null; sessionId = null;
    const next: Mode = cycleDone >= 4 ? "long_break" : "short_break";
    setTimeout(() => {
      if (cycleDone >= 4) cycleDone = 0;
      renderBeads();
      switchMode(next);
    }, 2200);
  } else {
    window.ZenAudio.sfx.bowl();
    toast("休息圓滿，回到當下");
    void syncSession(finished, sessionStartedAt, Date.now(), MODES[finished].min, null);
    sessionStartedAt = null; sessionId = null;
    setTimeout(() => switchMode("focus"), 1200);
  }
  window.dispatchEvent(new CustomEvent("bt:timerComplete", {
    detail: {
      mode: finished,
      sessionId: finished === "focus" ? completedSessionId : sessionId,
      taskLabel: finished === "focus" ? completedTaskLabel : null,
    },
  }));
  persist();
}

function queuePendingSession(payload: PendingSession): void {
  try {
    const q = JSON.parse(localStorage.getItem(LS_PENDING) ?? "[]") as PendingSession[];
    q.push(payload);
    localStorage.setItem(LS_PENDING, JSON.stringify(q));
  } catch { /* */ }
}

function syncSession(type: Mode, startedAt: number | null, completedAt: number, durationMinutes: number, taskLabel: string | null): Promise<boolean> {
  if (!window.ZenAPI || !startedAt || !sessionId) return Promise.resolve(false);
  const payload: PendingSession = {
    id: sessionId,
    startedAt: Math.floor(startedAt / 1000),
    completedAt: Math.floor(completedAt / 1000),
    durationMinutes,
    type,
    taskLabel,
    tzOffsetMinutes: -new Date().getTimezoneOffset(),
  };
  if (!navigator.onLine) {
    queuePendingSession(payload);
    return Promise.resolve(false);
  }
  const path = type === "focus" ? "/api/focus/complete" : "/api/sessions";
  return window.ZenAPI.post(path, payload)
    .then(() => true)
    .catch(() => {
      queuePendingSession(payload);
      return false;
    });
}

function flushPendingSessions(): void {
  if (!window.ZenAPI) return;
  let q: PendingSession[] = [];
  try { q = JSON.parse(localStorage.getItem(LS_PENDING) ?? "[]") as PendingSession[]; } catch { q = []; }
  if (!q.length) return;
  const remain: PendingSession[] = [];
  Promise.all(q.map((s) => window.ZenAPI.post(s.type === "focus" ? "/api/focus/complete" : "/api/sessions", s).catch(() => { remain.push(s); })))
    .then(() => localStorage.setItem(LS_PENDING, JSON.stringify(remain)));
}

function toast(msg: string): void {
  if (!els.toast) return;
  els.toast.textContent = msg;
  els.toast.classList.add("show");
  setTimeout(() => els.toast.classList.remove("show"), 3200);
}

/* ---------------- Bilibili external source ---------------- */
type AudioSource = "builtin" | "chillbuddha";
type BiliViewMode = "inline" | "compact";

let audioSource: AudioSource = "builtin";
let biliSource: ChillBuddhaTrack | null = null;
let biliPlaying = false;
let biliViewMode: BiliViewMode = "inline";

function titleLead(title: string): string {
  return title.split("~")[0]?.trim() || title;
}

function selectedChillBuddhaTrack(): ChillBuddhaTrack {
  return CHILLBUDDHA_TRACKS.find((track) => track.id === els.trackSelect.value) || CHILLBUDDHA_TRACKS[0];
}

function biliEmbedUrl(source: ChillBuddhaTrack, autoplay: boolean): string {
  const params = new URLSearchParams({
    bvid: source.bvid,
    p: "1",
    danmaku: "0",
    autoplay: autoplay ? "1" : "0",
    muted: "0",
  });
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}

function updateBiliViewButton(): void {
  if (!els.biliViewBtn) return;
  const available = audioSource === "chillbuddha" || !!biliSource;
  els.biliViewBtn.hidden = !available;
  els.biliViewBtn.textContent = biliViewMode === "inline" ? "隱藏" : "顯示";
  els.biliViewBtn.title = biliViewMode === "inline" ? "縮小 Bilibili 視窗" : "顯示 Bilibili 視窗";
}

function applyBiliViewMode(): void {
  if (!els.biliPlayerShell) return;
  els.biliPlayerShell.classList.toggle("is-compact", biliViewMode === "compact");
  updateBiliViewButton();
}

function setBiliPlayer(source: ChillBuddhaTrack | null, autoplay = false): void {
  biliSource = source;
  biliPlaying = !!source && autoplay;
  if (!els.biliPlayerShell || !els.biliPlayer) return;
  if (!source) {
    els.biliPlayer.src = "about:blank";
    els.biliPlayerShell.hidden = true;
    updateBiliViewButton();
    return;
  }
  window.ZenAudio.stop();
  els.biliPlayerShell.hidden = false;
  els.biliPlayer.src = biliEmbedUrl(source, autoplay);
  applyBiliViewMode();
}

function playChillBuddhaTrack(track = selectedChillBuddhaTrack()): void {
  audioSource = "chillbuddha";
  localStorage.setItem(LS_AUDIO_SOURCE, audioSource);
  localStorage.setItem(LS_CHILLBUDDHA_TRACK, track.id);
  setBiliPlayer(track, false);
  renderPlayBtn();
  renderSessionStatus();
  toast(`ChillBuddha · ${titleLead(track.title)}`);
}

function stopBili(): void {
  if (!biliSource) return;
  setBiliPlayer(biliSource, false);
  renderPlayBtn();
  renderSessionStatus();
}

function switchBiliViewMode(): void {
  biliViewMode = biliViewMode === "inline" ? "compact" : "inline";
  localStorage.setItem(LS_BILI_VIEW, biliViewMode);
  applyBiliViewMode();
}

function useBuiltinAudio(): void {
  audioSource = "builtin";
  localStorage.setItem(LS_AUDIO_SOURCE, audioSource);
  biliSource = null;
  biliPlaying = false;
  if (els.biliPlayer) els.biliPlayer.src = "about:blank";
  if (els.biliPlayerShell) els.biliPlayerShell.hidden = true;
  updateBiliViewButton();
  renderPlayBtn();
  renderSessionStatus();
}

function selectedTrackName(): string {
  if (audioSource === "chillbuddha") {
    const track = biliSource || selectedChillBuddhaTrack();
    return `ChillBuddha · ${titleLead(track.title)}`;
  }
  const selected = els.trackSelect?.selectedOptions?.[0]?.textContent?.trim();
  return selected || window.ZenAudio.tracks.find((t) => t.id === els.trackSelect?.value)?.name || "未選擇";
}

function renderSessionStatus(): void {
  if (els.modeStatus) {
    const state = running ? "入定中" : currentRemaining() < MODES[mode].min * 60 - 0.5 ? "暫歇片刻" : "一念開始";
    els.modeStatus.textContent = `${MODES[mode].label} · ${state}`;
    const woodfishMode = $("woodfishPageMode");
    if (woodfishMode) woodfishMode.textContent = els.modeStatus.textContent;
  }
  if (els.ambientStatus) {
    const playing = audioSource === "chillbuddha"
      ? "播放器"
      : (biliPlaying || window.ZenAudio?.isPlaying?.() ? "播放中" : "靜候");
    els.ambientStatus.textContent = `梵音 · ${selectedTrackName()} · ${playing}`;
    const woodfishAmbient = $("woodfishPageAmbient");
    if (woodfishAmbient) woodfishAmbient.textContent = els.ambientStatus.textContent;
  }
}

function openWoodfishPage(opts?: { pushHash?: boolean }): void {
  const page = $("woodfishPage");
  if (!page) return;
  page.classList.add("open");
  page.setAttribute("aria-hidden", "false");
  document.body.classList.add("woodfish-mode");
  renderTime();
  renderSessionStatus();
  updateWoodfishPageCount();
  if (opts?.pushHash && location.hash !== "#woodfish") {
    history.pushState(null, "", "#woodfish");
  }
}

function closeWoodfishPage(opts?: { clearHash?: boolean }): void {
  const page = $("woodfishPage");
  if (!page) return;
  page.classList.remove("open");
  page.setAttribute("aria-hidden", "true");
  document.body.classList.remove("woodfish-mode");
  if (opts?.clearHash && location.hash === "#woodfish") {
    history.replaceState(null, "", `${location.pathname}${location.search}`);
  }
}

/* ---------------- auth (Cloudflare D1 後端) ---------------- */
function renderAuth(): void {
  const u = serverUser;
  const loginBtn = $("loginBtn") as HTMLElement;
  const userChip = $("userChip") as HTMLElement;
  const userName = $("userName") as HTMLElement;
  const adminLink = document.getElementById("adminLink");
  const statsNote = $("statsNote");

  // Hide first, then show — prevents stale "logged in" state when /me fails.
  if (loginBtn) loginBtn.style.display = "none";
  if (userChip) userChip.style.display = "none";
  if (adminLink) adminLink.style.display = "none";

  if (u) {
    if (loginBtn) loginBtn.style.display = "none";
    if (userChip) userChip.style.display = "";
    if (userName) userName.textContent = u.email.split("@")[0] + (u.isAdmin ? " · 住持" : "");
    if (adminLink && u.isAdmin) {
      adminLink.style.display = "";
      console.log("[Auth] Admin link shown for user:", u.email);
    } else if (adminLink) {
      console.log("[Auth] User is not admin, admin link hidden. isAdmin:", u.isAdmin);
    }
  } else {
    if (loginBtn) loginBtn.style.display = "";
    console.log("[Auth] No user logged in");
  }

  if (statsNote) {
    statsNote.textContent = u
      ? "專注倒數完整到 00:00 才會累計功德。已登入 — 統計會同步至雲端。"
      : "專注倒數完整到 00:00 才會累計功德。未登入時統計儲存於本機。";
  }
}

function refreshMe(): Promise<ServerUser | null> {
  if (!window.ZenAPI) return Promise.resolve(null);
  return window.ZenAPI.get<{ user: ServerUser | null }>("/api/me").then((r) => {
    serverUser = r.user ?? null;
    renderAuth();
    return serverUser;
  }).catch(() => { serverUser = null; renderAuth(); return null; });
}

function openLogin(): void {
  $("loginModal")?.classList.add("open");
  $("loginScrim")?.classList.add("open");
  const err = $("loginErr"); if (err) err.textContent = "";
  setTimeout(() => $("loginEmail")?.focus(), 250);
}
function closeLogin(): void {
  $("loginModal")?.classList.remove("open");
  $("loginScrim")?.classList.remove("open");
}

function submitAuth(isRegister: boolean): void {
  const emailEl = $("loginEmail") as HTMLInputElement;
  const pwEl = $("loginPw") as HTMLInputElement;
  const errEl = $("loginErr") as HTMLElement;
  const email = emailEl.value.trim();
  const pw = pwEl.value;
  if (!/^\S+@\S+\.\S+$/.test(email)) { if (errEl) errEl.textContent = "請輸入有效的 Email"; return; }
  if (pw.length < 6) { if (errEl) errEl.textContent = "密碼至少 6 碼"; return; }
  const path = isRegister ? "/api/auth/register" : "/api/auth/login";
  if (errEl) errEl.textContent = "";
  window.ZenAPI.post<ServerUser>(path, { email, password: pw }).then((u) => {
    serverUser = u;
    closeLogin();
    renderAuth();
    window.ZenAudio.sfx.bowl();
    toast(isRegister
      ? (u.isAdmin ? "註冊成功 · 您是首位使用者，自動成為住持（admin）" : "註冊成功 · 南無阿彌陀佛")
      : `歡迎回來，${email.split("@")[0]} · 功德隨行`);
    flushPendingSessions();
    loadRemoteSettingsAndTracks();
    refreshStats();
  }).catch((e) => {
    if (errEl) errEl.textContent = e.message || "失敗，請稍後再試";
  });
}

function logout(): void {
  window.ZenAPI.post("/api/auth/logout").catch(() => { /* */ }).then(() => {
    serverUser = null;
    serverStatsAvailable = false;
    renderAuth();
    refreshStats();
    toast("已登出 · 統計繼續存於本機");
  });
}

/* ---------------- music ---------------- */
function syncTrackList(): void {
  const sel = els.trackSelect;
  if (!sel) return;
  const keep = sel.value;
  sel.innerHTML = "";
  if (els.audioSourceSelect) els.audioSourceSelect.value = audioSource;

  if (audioSource === "chillbuddha") {
    CHILLBUDDHA_TRACKS.forEach((track) => {
      const o = document.createElement("option");
      o.value = track.id;
      o.textContent = `${track.date} · ${titleLead(track.title)}`;
      o.title = track.title;
      sel.appendChild(o);
    });
    const saved = localStorage.getItem(LS_CHILLBUDDHA_TRACK);
    if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
    else if (saved && [...sel.options].some((o) => o.value === saved)) sel.value = saved;
    localStorage.setItem(LS_CHILLBUDDHA_TRACK, sel.value);
    setBiliPlayer(selectedChillBuddhaTrack(), false);
    renderAmbientChips([]);
    updateBiliViewButton();
    renderPlayBtn();
    renderSessionStatus();
    return;
  }

  const cat = mode === "focus" ? "focus" : "break";
  const tracks = window.ZenAudio.tracks.filter((t) => t.category === cat);
  tracks.forEach((t) => {
    const o = document.createElement("option");
    o.value = t.id;
    o.textContent = t.name;
    sel.appendChild(o);
  });
  if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
  renderAmbientChips(tracks);
  if (window.ZenAudio.isPlaying()) {
    const cur = window.ZenAudio.currentId();
    const curTrack = window.ZenAudio.tracks.find((t) => t.id === cur);
    if (curTrack && curTrack.category !== cat) {
      window.ZenAudio.play(sel.value);
    }
  }
  renderPlayBtn();
  renderSessionStatus();
}
function renderPlayBtn(): void {
  if (!els.playBtn || !els.playIcon || !els.pauseIcon) return;
  const isBiliSource = audioSource === "chillbuddha";
  els.musicInner?.classList.toggle("is-bili-mode", isBiliSource);
  els.playBtn.hidden = isBiliSource;
  els.volWrap.hidden = isBiliSource;
  els.vol.disabled = isBiliSource;
  els.volWrap.classList.toggle("is-disabled", false);
  els.vol.title = "調整內建梵音音量";
  const playing = biliPlaying || window.ZenAudio.isPlaying();
  els.playIcon.style.display = playing ? "none" : "block";
  els.pauseIcon.style.display = playing ? "block" : "none";
  renderSessionStatus();
}
function renderAmbientChips(tracks: ReadonlyArray<{ id: string; name: string }>): void {
  if (!els.ambientChips) return;
  els.ambientChips.innerHTML = "";
  els.ambientChips.hidden = audioSource === "chillbuddha";
  tracks.forEach((track) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "ambient-chip";
    btn.textContent = track.name;
    btn.classList.toggle("active", track.id === els.trackSelect.value);
    btn.addEventListener("click", () => {
      useBuiltinAudio();
      els.trackSelect.value = track.id;
      renderAmbientChips(tracks);
      if (window.ZenAudio.isPlaying()) window.ZenAudio.play(track.id);
      renderPlayBtn();
      renderSessionStatus();
    });
    els.ambientChips.appendChild(btn);
  });
}

/* ---------------- stats panel ---------------- */
function drawWeekChart(week: { dow: string; min: number }[]): void {
  const W = 300, H = 120, pad = 6;
  const max = Math.max(25, ...week.map((d) => d.min));
  const bw = (W - pad * 2) / 7;
  let bars = "";
  week.forEach((d, i) => {
    const h = Math.round((d.min / max) * (H - 34));
    const x = pad + i * bw + bw * 0.22;
    const isToday = i === 6;
    bars += `<rect x="${x.toFixed(1)}" y="${H - 22 - h}" width="${(bw * 0.56).toFixed(1)}" height="${Math.max(h, 2)}"
      rx="3" fill="${isToday ? "var(--accent)" : "var(--ink-faint)"}" opacity="${isToday ? 1 : 0.55}"></rect>`;
    bars += `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle"
      font-size="11" fill="var(--ink-faint)" font-family="var(--font-body)">${d.dow}</text>`;
    if (d.min > 0) bars += `<text x="${(pad + i * bw + bw / 2).toFixed(1)}" y="${H - 28 - h}" text-anchor="middle"
      font-size="10" fill="var(--ink-soft)" font-family="var(--font-body)">${d.min}</text>`;
  });
  const wc = $("weekChart");
  if (wc) wc.innerHTML = bars;
}
function refreshStatsLocal(): void {
  const s = statsSummary();
  const set = (id: string, v: string | number) => { const e = $(id); if (e) e.textContent = String(v); };
  set("stToday", s.today.merit);
  set("stTotal", s.total);
  set("stStreak", s.streak);
  set("stTodayMin", s.today.focusMin);
  drawWeekChart(s.week);
}
function refreshStats(): void {
  if (serverUser && window.ZenAPI) {
    const tz = -new Date().getTimezoneOffset();
    window.ZenAPI.get<ServerStats>(`/api/stats?tz=${tz}`).then((s) => {
      serverStatsAvailable = true;
      const local = statsSummary();
      const set = (id: string, v: string | number) => { const e = $(id); if (e) e.textContent = String(v); };
      set("stToday", Math.max(s.todayMerit, local.today.merit));
      set("stTotal", Math.max(s.totalMerit, local.total));
      set("stStreak", Math.max(s.streakDays, local.streak));
      set("stTodayMin", Math.max(s.todayFocusMin, local.today.focusMin));
      drawWeekChart(s.week.map((day, i) => ({
        ...day,
        min: Math.max(day.min, local.week[i]?.min ?? 0),
      })));
    }).catch(() => { serverStatsAvailable = false; refreshStatsLocal(); });
  } else {
    refreshStatsLocal();
  }
}

/* ---------------- tweaks bridge ---------------- */
let pendingTweaks: UserSettings | null = null;
function applyTweaks(t: UserSettings): void {
  if (!els.timeText) { pendingTweaks = t; return; }
  tweaks = { ...tweaks, ...t };
  const root = document.documentElement;
  document.body.classList.toggle("theme-dark", !!t.dark);
  const lift = (c: string, pct: number): string =>
    t.dark ? `color-mix(in oklch, ${c} ${pct}%, white)` : c;
  document.body.style.setProperty("--cinnabar", lift(t.cinnabar, 78));
  document.body.style.setProperty("--matcha", lift(t.matcha, 82));
  document.body.style.setProperty("--gold", lift(t.gold, 84));
  root.style.setProperty("--anim", (t.animIntensity / 100).toFixed(2));
  const fonts: Record<string, string> = {
    "Noto Serif TC": '"Noto Serif TC", serif',
    "LXGW 文楷": '"LXGW WenKai TC", "Noto Serif TC", serif',
    "系統明體": '"PMingLiU", "MingLiU", "Noto Serif TC", serif',
  };
  root.style.setProperty("--font-display", fonts[t.font] || fonts["Noto Serif TC"]);
  if (els.buddhaHolder && els.buddhaHolder.dataset.style !== t.buddhaStyle) {
    els.buddhaHolder.dataset.style = t.buddhaStyle;
    mountBuddha(t.buddhaStyle);
  }
  if (els.quote) els.quote.style.visibility = t.quotesOn ? "visible" : "hidden";
  if (t.quotesOn && running && mode === "focus") startQuotes();
  if (!t.quotesOn) stopQuotes();
  if (els.darkLabel) els.darkLabel.textContent = t.dark ? "宣紙" : "墨夜";
}

/* ---------------- page visibility (saves CPU in background tabs) ---------------- */
function bindVisibility(): void {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      persist();
      return;
    }
    if (document.visibilityState === "visible" && running) {
      startTick();
      if (currentRemaining() <= 0) complete();
      else renderTime(); // re-render immediately (may have drifted while hidden)
    }
  });
  window.addEventListener("pagehide", persist);
}

/* ---------------- init ---------------- */
function init(): void {
  const timeText = $("timeText");
  const ringProgress = document.querySelector<SVGCircleElement>(".enso-ring .progress");
  const woodfish = $("woodfish");
  if (!timeText || !ringProgress || !woodfish) {
    // HTML not ready; defer.
    setTimeout(init, 50);
    return;
  }
  els = {
    timeText,
    ringProgress,
    startBtn: $("startBtn") as HTMLButtonElement,
    beads: $("beads") as HTMLElement,
    quote: $("quote") as HTMLElement,
    buddhaStage: $("buddhaStage") as HTMLElement,
    buddhaHolder: $("buddhaHolder") as HTMLElement,
    petals: $("petals") as HTMLElement,
    woodfish: $("woodfish") as HTMLElement,
    audioSourceSelect: $("audioSourceSelect") as HTMLSelectElement,
    musicInner: $("musicInner") as HTMLElement,
    trackSelect: $("trackSelect") as HTMLSelectElement,
    ambientChips: $("ambientChips") as HTMLElement,
    modeStatus: $("modeStatus") as HTMLElement,
    ambientStatus: $("ambientStatus") as HTMLElement,
    playBtn: $("playBtn") as HTMLButtonElement,
    playIcon: $("playIcon") as HTMLElement,
    pauseIcon: $("pauseIcon") as HTMLElement,
    volWrap: document.querySelector(".vol-wrap") as HTMLElement,
    vol: $("vol") as HTMLInputElement,
    biliViewBtn: $("biliViewBtn") as HTMLButtonElement,
    biliPlayerShell: $("biliPlayerShell") as HTMLElement,
    biliPlayer: $("biliPlayer") as HTMLIFrameElement,
    toast: $("toast") as HTMLElement,
    darkLabel: $("darkLabel") as HTMLElement,
  } as Els;

  window.Buddha.inject();
  const wfSvg = els.woodfish.querySelector(".wf-svg");
  if (wfSvg) wfSvg.innerHTML = window.Buddha.woodfishSVG();
  const woodfishAltarSvg = $("woodfishAltarSvg");
  if (woodfishAltarSvg) woodfishAltarSvg.innerHTML = window.Buddha.woodfishSVG();
  mountBuddha("ink");
  els.buddhaHolder.dataset.style = "ink";
  spawnPetals();
  if (els.quote) els.quote.textContent = QUOTES[quoteIdx];

  // restore timer
  try {
    const raw = localStorage.getItem(LS_STATE);
    if (raw) {
      const s = JSON.parse(raw) as Partial<TimerState>;
      if (s.mode && MODES[s.mode]) {
        mode = s.mode;
        cycleDone = s.cycleDone ?? 0;
        if (s.running && s.endTime) {
          if (s.endTime > Date.now()) {
            remaining = (s.endTime - Date.now()) / 1000;
            running = true;
            endTime = s.endTime;
            startTick();
          } else {
            if (mode === "focus") { recordFocus(MODES.focus.min); cycleDone = Math.min(4, cycleDone + 1); }
            mode = mode === "focus" ? (cycleDone >= 4 ? "long_break" : "short_break") : "focus";
            if (cycleDone >= 4) cycleDone = 0;
            remaining = MODES[mode].min * 60;
          }
        } else if (typeof s.remaining === "number") {
          remaining = s.remaining;
        }
      }
    }
  } catch { /* */ }

  renderBeads();
  renderModeUI();
  renderTime();
  updateWoodfishPageCount();
  audioSource = localStorage.getItem(LS_AUDIO_SOURCE) === "chillbuddha" ? "chillbuddha" : "builtin";
  biliViewMode = localStorage.getItem(LS_BILI_VIEW) === "compact" ? "compact" : "inline";
  syncTrackList();
  refreshStats();
  if (running && mode === "focus") startQuotes();
  bindVisibility();

  /* events */
  document.querySelectorAll<HTMLElement>(".mode-tab").forEach((b) =>
    b.addEventListener("click", () => switchMode(b.dataset.mode as Mode)));
  els.startBtn.addEventListener("click", () => (running ? pause() : start()));
  $("resetBtn")?.addEventListener("click", reset);
  els.woodfish.addEventListener("click", () => {
    recordWoodfish();
    knockWoodfish("功德 +1");
  });
  $("woodfishPageBtn")?.addEventListener("click", () => openWoodfishPage({ pushHash: true }));
  $("woodfishPageClose")?.addEventListener("click", () => closeWoodfishPage({ clearHash: true }));
  $("woodfishAltar")?.addEventListener("click", () => {
    woodfishPageHits += 1;
    recordWoodfish();
    updateWoodfishPageCount();
    knockWoodfish("功德 +1", $("woodfishAltar") as HTMLElement, 26);
  });
  window.addEventListener("popstate", () => {
    if (location.hash === "#woodfish") openWoodfishPage();
    else closeWoodfishPage();
  });
  $("playBtn")?.addEventListener("click", () => {
    if (audioSource === "chillbuddha") return;
    if (window.ZenAudio.isPlaying()) {
      window.ZenAudio.stop();
    } else if (els.trackSelect) {
      window.ZenAudio.play(els.trackSelect.value);
    }
    renderPlayBtn();
  });
  els.audioSourceSelect.addEventListener("change", () => {
    audioSource = els.audioSourceSelect.value === "chillbuddha" ? "chillbuddha" : "builtin";
    localStorage.setItem(LS_AUDIO_SOURCE, audioSource);
    if (audioSource === "builtin") {
      useBuiltinAudio();
    } else {
      window.ZenAudio.stop();
      setBiliPlayer(selectedChillBuddhaTrack(), false);
      renderPlayBtn();
      renderSessionStatus();
    }
    syncTrackList();
  });
  els.trackSelect.addEventListener("change", () => {
    if (audioSource === "chillbuddha") {
      const track = selectedChillBuddhaTrack();
      localStorage.setItem(LS_CHILLBUDDHA_TRACK, track.id);
      setBiliPlayer(track, false);
      renderPlayBtn();
      renderSessionStatus();
      return;
    }
    useBuiltinAudio();
    const tracks = window.ZenAudio.tracks.filter((t) => t.category === (mode === "focus" ? "focus" : "break"));
    renderAmbientChips(tracks);
    if (window.ZenAudio.isPlaying()) {
      window.ZenAudio.play(els.trackSelect.value);
    }
    renderPlayBtn();
    renderSessionStatus();
  });
  els.biliViewBtn.addEventListener("click", switchBiliViewMode);
  els.vol.addEventListener("input", (e) => window.ZenAudio.setVolume(Number((e.target as HTMLInputElement).value) / 100));
  $("statsBtn")?.addEventListener("click", () => {
    refreshStats();
    $("statsPanel")?.classList.add("open");
    $("statsScrim")?.classList.add("open");
  });
  const closeStats = () => {
    $("statsPanel")?.classList.remove("open");
    $("statsScrim")?.classList.remove("open");
  };
  $("statsClose")?.addEventListener("click", closeStats);
  $("statsScrim")?.addEventListener("click", closeStats);
  $("darkBtn")?.addEventListener("click", () => window.dispatchEvent(new CustomEvent("bt:toggleDark")));

  /* auth */
  renderAuth();
  $("loginBtn")?.addEventListener("click", openLogin);
  $("loginClose")?.addEventListener("click", closeLogin);
  $("loginScrim")?.addEventListener("click", closeLogin);
  $("loginGo")?.addEventListener("click", () => submitAuth(false));
  $("registerGo")?.addEventListener("click", () => submitAuth(true));
  $("loginPw")?.addEventListener("keydown", (e) => { if (e.key === "Enter") submitAuth(false); });
  $("userChip")?.addEventListener("click", logout);

  // Handle form submission
  const loginForm = document.getElementById("loginForm");
  if (loginForm) {
    loginForm.addEventListener("submit", (e) => {
      e.preventDefault();
      submitAuth(false);
    });
  }

  window.addEventListener("beforeunload", persist);
  window.addEventListener("online", flushPendingSessions);

  if (pendingTweaks) { const p = pendingTweaks; pendingTweaks = null; applyTweaks(p); }

  if (window.ZenAPI) {
    refreshMe().then(() => {
      flushPendingSessions();
      return loadRemoteSettingsAndTracks();
    }).then(() => refreshStats());
  }

  if (location.hash === "#woodfish") {
    openWoodfishPage();
  }
}

function loadRemoteSettingsAndTracks(): Promise<unknown> {
  if (!window.ZenAPI) return Promise.resolve();
  const tracksP = window.ZenAPI.get("/api/tracks").then((arr) => {
    if (arr && window.ZenAudio.setRemoteCatalog) {
      window.ZenAudio.setRemoteCatalog(arr);
      syncTrackList();
    }
  }).catch(() => { /* */ });
  const settingsP = serverUser
    ? window.ZenAPI.get("/api/settings").then((s) => {
        window.dispatchEvent(new CustomEvent("bt:remoteSettings", { detail: s }));
      }).catch(() => { /* */ })
    : Promise.resolve();
  return Promise.all([tracksP, settingsP]);
}

function pushSettings(patch: Partial<UserSettings>): Promise<unknown> {
  if (!serverUser || !window.ZenAPI) return Promise.resolve();
  return window.ZenAPI.put("/api/settings", patch).catch(() => { /* */ });
}

window.ZenApp = {
  applyTweaks,
  init,
  pushSettings,
  get user() { return serverUser; },
};

// Wait for main.ts to set window.Buddha (it fires 'bt:appReady' after setting globals).
function waitForBuddhaAndInit(): void {
  const doInit = (): void => {
    // Check again - init() has its own null-check for els, so we just call it.
    init();
  };

  // If window.Buddha is already set, init immediately.
  if (typeof window !== 'undefined' && (window as unknown as { Buddha?: unknown }).Buddha) {
    doInit();
    return;
  }

  // Otherwise wait for main.ts to signal that globals are ready.
  window.addEventListener('bt:appReady', () => {
    setTimeout(doInit, 0);
  }, { once: true });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", waitForBuddhaAndInit);
} else {
  waitForBuddhaAndInit();
}
