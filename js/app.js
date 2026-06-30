/* ============================================================
   app.js — 計時狀態機 / 功德 / 統計 / 禪語 / UI 接線
   Exposes window.ZenApp.applyTweaks(t) for the Tweaks panel.
   ============================================================ */
(function () {
  const MODES = {
    focus: { label: "專注", min: 25, accentVar: "--cinnabar" },
    short_break: { label: "小憩", min: 5, accentVar: "--matcha" },
    long_break: { label: "長憩", min: 15, accentVar: "--matcha" },
  };
  const QUOTES = [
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

  /* ---------------- state ---------------- */
  let mode = "focus";
  let running = false;
  let endTime = null;        // ms epoch when running
  let remaining = MODES.focus.min * 60; // seconds when paused
  let cycleDone = 0;         // focus sessions completed in current 4-round cycle
  let tickId = null;
  let quoteId = null;
  let quoteIdx = Math.floor(Math.random() * QUOTES.length);
  let tweaks = { quotesOn: true };

  /* ---------------- stats ---------------- */
  function todayKey(d) {
    const x = d || new Date();
    return x.getFullYear() + "-" + String(x.getMonth() + 1).padStart(2, "0") + "-" + String(x.getDate()).padStart(2, "0");
  }
  function loadStats() {
    try { return JSON.parse(localStorage.getItem(LS_STATS)) || { days: {} }; }
    catch (e) { return { days: {} }; }
  }
  function saveStats(s) { localStorage.setItem(LS_STATS, JSON.stringify(s)); }
  function recordFocus(minutes) {
    const s = loadStats();
    const k = todayKey();
    if (!s.days[k]) s.days[k] = { merit: 0, focusMin: 0 };
    s.days[k].merit += 1;
    s.days[k].focusMin += minutes;
    saveStats(s);
  }
  function statsSummary() {
    const s = loadStats();
    const today = s.days[todayKey()] || { merit: 0, focusMin: 0 };
    let total = 0;
    Object.values(s.days).forEach((d) => { total += d.merit; });
    // streak
    let streak = 0;
    const d = new Date();
    while (true) {
      const k = todayKey(d);
      if (s.days[k] && s.days[k].merit > 0) { streak++; d.setDate(d.getDate() - 1); }
      else break;
    }
    // last 7 days
    const week = [];
    const w = new Date();
    w.setDate(w.getDate() - 6);
    for (let i = 0; i < 7; i++) {
      const k = todayKey(w);
      week.push({ key: k, dow: "日一二三四五六"[w.getDay()], min: (s.days[k] || {}).focusMin || 0 });
      w.setDate(w.getDate() + 1);
    }
    return { today, total, streak, week };
  }

  /* ---------------- els ---------------- */
  const $ = (id) => document.getElementById(id);
  let els = {};

  /* ---------------- ring ---------------- */
  const RING_C = 2 * Math.PI * 122;
  function setProgress(frac) {
    // frac = elapsed fraction 0..1 → ensō draws down
    els.ringProgress.style.strokeDasharray = RING_C;
    els.ringProgress.style.strokeDashoffset = RING_C * frac;
  }

  /* ---------------- rendering ---------------- */
  function fmt(sec) {
    sec = Math.max(0, Math.round(sec));
    return String(Math.floor(sec / 60)).padStart(2, "0") + ":" + String(sec % 60).padStart(2, "0");
  }

  function currentRemaining() {
    return running ? (endTime - Date.now()) / 1000 : remaining;
  }

  function renderTime() {
    const total = MODES[mode].min * 60;
    const rem = currentRemaining();
    els.timeText.textContent = fmt(rem);
    setProgress(1 - rem / total);
    document.title = running ? fmt(rem) + " · " + MODES[mode].label + " — 佛系番茄鐘" : "佛系番茄鐘 BuddhaTomato";
  }

  function renderBeads() {
    [...els.beads.children].forEach((b, i) => b.classList.toggle("done", i < cycleDone));
  }

  function renderModeUI() {
    document.querySelectorAll(".mode-tab").forEach((b) =>
      b.classList.toggle("active", b.dataset.mode === mode));
    document.documentElement.style.setProperty("--accent", "var(" + MODES[mode].accentVar + ")");
    els.startBtn.textContent = running ? "暫停" : (currentRemaining() < MODES[mode].min * 60 - 0.5 ? "繼續" : "開始");
    setBuddhaState(running ? (mode === "focus" ? "focus" : "break") : "idle");
  }

  function setBuddhaState(st) {
    const stage = els.buddhaStage;
    stage.classList.remove("state-idle", "state-focus", "state-break", "state-complete");
    stage.classList.add("state-" + st);
  }

  /* ---------------- buddha mount ---------------- */
  function mountBuddha(styleId) {
    const holder = els.buddhaHolder;
    holder.innerHTML = window.Buddha.svg(styleId);
  }

  /* ---------------- petals ---------------- */
  function spawnPetals() {
    const wrap = els.petals;
    wrap.innerHTML = "";
    for (let i = 0; i < 7; i++) {
      const p = document.createElement("span");
      p.className = "petal";
      p.style.left = (6 + Math.random() * 88) + "%";
      p.style.animationDelay = (Math.random() * 7).toFixed(2) + "s";
      p.style.transform = "rotate(" + Math.floor(Math.random() * 360) + "deg)";
      wrap.appendChild(p);
    }
  }

  /* ---------------- merit float ---------------- */
  function meritFloat(x, y, text, size) {
    const el = document.createElement("div");
    el.className = "merit-float";
    el.textContent = text;
    el.style.left = x + "px";
    el.style.top = y + "px";
    el.style.fontSize = (size || 18) + "px";
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 1500);
  }

  /* ---------------- woodfish ---------------- */
  function knockWoodfish(countText) {
    const wf = els.woodfish;
    wf.classList.add("knock");
    setTimeout(() => wf.classList.remove("knock"), 130);
    window.ZenAudio.sfx.woodfish();
    const r = wf.getBoundingClientRect();
    meritFloat(r.left + r.width / 2 - 14, r.top - 8, countText, 17);
  }

  /* ---------------- quotes ---------------- */
  function rotateQuote() {
    const q = els.quote;
    q.classList.add("fading");
    setTimeout(() => {
      quoteIdx = (quoteIdx + 1) % QUOTES.length;
      q.textContent = QUOTES[quoteIdx];
      q.classList.remove("fading");
    }, 1200);
  }
  function startQuotes() {
    stopQuotes();
    if (!tweaks.quotesOn) return;
    quoteId = setInterval(rotateQuote, 14000);
  }
  function stopQuotes() { if (quoteId) { clearInterval(quoteId); quoteId = null; } }

  /* ---------------- timer core ---------------- */
  function persist() {
    localStorage.setItem(LS_STATE, JSON.stringify({
      mode, running, endTime, remaining, cycleDone,
    }));
  }

  function tick() {
    const rem = currentRemaining();
    if (rem <= 0) { complete(); return; }
    renderTime();
  }

  function start() {
    window.ZenAudio.sfx.bowl();
    running = true;
    endTime = Date.now() + remaining * 1000;
    tickId = setInterval(tick, 250);
    renderModeUI();
    renderTime();
    if (mode === "focus") startQuotes();
    persist();
  }

  function pause() {
    running = false;
    remaining = Math.max(0, (endTime - Date.now()) / 1000);
    clearInterval(tickId);
    renderModeUI();
    renderTime();
    persist();
  }

  function reset() {
    running = false;
    clearInterval(tickId);
    remaining = MODES[mode].min * 60;
    endTime = null;
    renderModeUI();
    renderTime();
    persist();
  }

  function switchMode(m, opts) {
    mode = m;
    running = false;
    clearInterval(tickId);
    remaining = MODES[m].min * 60;
    renderModeUI();
    renderTime();
    syncTrackList();
    persist();
    if (opts && opts.autostart) start();
  }

  function complete() {
    clearInterval(tickId);
    running = false;
    const finished = mode;
    remaining = 0;
    renderTime();

    if (finished === "focus") {
      cycleDone = Math.min(4, cycleDone + 1);
      recordFocus(MODES.focus.min);
      renderBeads();
      setBuddhaState("complete");
      knockWoodfish("功德 +1");
      window.ZenAudio.sfx.bowl();
      const r = els.buddhaStage.getBoundingClientRect();
      meritFloat(r.left + r.width / 2 - 30, r.top + 10, "功德 +1", 24);
      toast("一念專注，功德圓滿 · 功德 +1");
      refreshStats();
      const next = cycleDone >= 4 ? "long_break" : "short_break";
      setTimeout(() => {
        if (cycleDone >= 4) cycleDone = 0;
        renderBeads();
        switchMode(next);
      }, 2200);
    } else {
      window.ZenAudio.sfx.bowl();
      toast("休息圓滿，回到當下");
      setTimeout(() => switchMode("focus"), 1200);
    }
    persist();
  }

  function toast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add("show");
    setTimeout(() => els.toast.classList.remove("show"), 3200);
  }

  /* ---------------- auth (模擬) ---------------- */
  const LS_USER = "bt_user_v1";
  function getUser() {
    try { return JSON.parse(localStorage.getItem(LS_USER)); } catch (e) { return null; }
  }
  function renderAuth() {
    const u = getUser();
    $("loginBtn").style.display = u ? "none" : "";
    $("userChip").style.display = u ? "" : "none";
    if (u) $("userName").textContent = u.email.split("@")[0];
    $("statsNote").textContent = u
      ? "已登入（模擬）— 正式版會將此處統計同步至雲端，跨裝置累積功德。"
      : "統計目前儲存於本機瀏覽器。正式版登入後將同步至雲端，跨裝置累積功德。";
  }
  function openLogin() {
    $("loginModal").classList.add("open");
    $("loginScrim").classList.add("open");
    $("loginErr").textContent = "";
    setTimeout(() => $("loginEmail").focus(), 250);
  }
  function closeLogin() {
    $("loginModal").classList.remove("open");
    $("loginScrim").classList.remove("open");
  }
  function submitAuth(isRegister) {
    const email = $("loginEmail").value.trim();
    const pw = $("loginPw").value;
    if (!/^\S+@\S+\.\S+$/.test(email)) { $("loginErr").textContent = "請輸入有效的 Email"; return; }
    if (pw.length < 6) { $("loginErr").textContent = "密碼至少 6 碼"; return; }
    localStorage.setItem(LS_USER, JSON.stringify({ email }));
    closeLogin();
    renderAuth();
    window.ZenAudio.sfx.bowl();
    toast(isRegister ? "註冊成功 · 首位使用者已成為管理員（模擬）" : "歡迎回來，" + email.split("@")[0] + " · 功德隨行（模擬）");
  }
  function logout() {
    localStorage.removeItem(LS_USER);
    renderAuth();
    toast("已登出 · 統計繼續存於本機");
  }

  /* ---------------- music ---------------- */
  function syncTrackList() {
    const cat = mode === "focus" ? "focus" : "break";
    const sel = els.trackSelect;
    const keep = sel.value;
    sel.innerHTML = "";
    window.ZenAudio.tracks.filter((t) => t.category === cat).forEach((t) => {
      const o = document.createElement("option");
      o.value = t.id;
      o.textContent = t.name;
      sel.appendChild(o);
    });
    if ([...sel.options].some((o) => o.value === keep)) sel.value = keep;
    // if playing a track of the wrong category, switch over
    if (window.ZenAudio.isPlaying()) {
      const cur = window.ZenAudio.currentId();
      const curTrack = window.ZenAudio.tracks.find((t) => t.id === cur);
      if (curTrack && curTrack.category !== cat) {
        window.ZenAudio.play(sel.value);
      }
    }
  }

  function renderPlayBtn() {
    els.playIcon.style.display = window.ZenAudio.isPlaying() ? "none" : "block";
    els.pauseIcon.style.display = window.ZenAudio.isPlaying() ? "block" : "none";
  }

  /* ---------------- stats panel ---------------- */
  function refreshStats() {
    const s = statsSummary();
    $("stToday").textContent = s.today.merit;
    $("stTotal").textContent = s.total;
    $("stStreak").textContent = s.streak;
    $("stTodayMin").textContent = s.today.focusMin;
    // week chart
    const W = 300, H = 120, pad = 6;
    const max = Math.max(25, ...s.week.map((d) => d.min));
    const bw = (W - pad * 2) / 7;
    let bars = "";
    s.week.forEach((d, i) => {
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
    $("weekChart").innerHTML = bars;
  }

  /* ---------------- tweaks bridge ---------------- */
  let pendingTweaks = null;
  function applyTweaks(t) {
    if (!els.timeText) { pendingTweaks = t; return; }
    tweaks = t;
    const root = document.documentElement;
    document.body.classList.toggle("theme-dark", !!t.dark);
    // in 墨夜 mode, lift the pigments so they read on dark paper
    const lift = (c, pct) => (t.dark ? `color-mix(in oklch, ${c} ${pct}%, white)` : c);
    document.body.style.setProperty("--cinnabar", lift(t.cinnabar, 78));
    document.body.style.setProperty("--matcha", lift(t.matcha, 82));
    document.body.style.setProperty("--gold", lift(t.gold, 84));
    root.style.setProperty("--anim", (t.animIntensity / 100).toFixed(2));
    const fonts = {
      "Noto Serif TC": '"Noto Serif TC", serif',
      "LXGW 文楷": '"LXGW WenKai TC", "Noto Serif TC", serif',
      "系統明體": '"PMingLiU", "MingLiU", "Noto Serif TC", serif',
    };
    root.style.setProperty("--font-display", fonts[t.font] || fonts["Noto Serif TC"]);
    // buddha style
    if (els.buddhaHolder && els.buddhaHolder.dataset.style !== t.buddhaStyle) {
      els.buddhaHolder.dataset.style = t.buddhaStyle;
      mountBuddha(t.buddhaStyle);
    }
    // quotes
    els.quote.style.visibility = t.quotesOn ? "visible" : "hidden";
    if (t.quotesOn && running && mode === "focus") startQuotes();
    if (!t.quotesOn) stopQuotes();
    // dark button label
    els.darkLabel.textContent = t.dark ? "宣紙" : "墨夜";
  }

  /* ---------------- init ---------------- */
  function init() {
    els = {
      timeText: $("timeText"),
      ringProgress: document.querySelector(".enso-ring .progress"),
      startBtn: $("startBtn"),
      beads: $("beads"),
      quote: $("quote"),
      buddhaStage: $("buddhaStage"),
      buddhaHolder: $("buddhaHolder"),
      petals: $("petals"),
      woodfish: $("woodfish"),
      trackSelect: $("trackSelect"),
      playIcon: $("playIcon"),
      pauseIcon: $("pauseIcon"),
      toast: $("toast"),
      darkLabel: $("darkLabel"),
    };
    window.Buddha.inject();
    els.woodfish.querySelector(".wf-svg").innerHTML = window.Buddha.woodfishSVG();
    mountBuddha("ink");
    els.buddhaHolder.dataset.style = "ink";
    spawnPetals();
    els.quote.textContent = QUOTES[quoteIdx];

    // restore timer
    try {
      const s = JSON.parse(localStorage.getItem(LS_STATE));
      if (s && s.mode && MODES[s.mode]) {
        mode = s.mode;
        cycleDone = s.cycleDone || 0;
        if (s.running && s.endTime) {
          if (s.endTime > Date.now()) {
            remaining = (s.endTime - Date.now()) / 1000;
            running = true;
            endTime = s.endTime;
            tickId = setInterval(tick, 250);
          } else {
            // session finished while away — count it quietly
            if (mode === "focus") { recordFocus(MODES.focus.min); cycleDone = Math.min(4, cycleDone + 1); }
            mode = mode === "focus" ? (cycleDone >= 4 ? "long_break" : "short_break") : "focus";
            if (cycleDone >= 4) cycleDone = 0;
            remaining = MODES[mode].min * 60;
          }
        } else if (typeof s.remaining === "number") {
          remaining = s.remaining;
        }
      }
    } catch (e) {}

    renderBeads();
    renderModeUI();
    renderTime();
    syncTrackList();
    refreshStats();
    if (running && mode === "focus") startQuotes();

    /* events */
    document.querySelectorAll(".mode-tab").forEach((b) =>
      b.addEventListener("click", () => switchMode(b.dataset.mode)));
    els.startBtn.addEventListener("click", () => (running ? pause() : start()));
    $("resetBtn").addEventListener("click", reset);
    els.woodfish.addEventListener("click", () => knockWoodfish("+1"));
    $("playBtn").addEventListener("click", () => {
      if (window.ZenAudio.isPlaying()) window.ZenAudio.stop();
      else window.ZenAudio.play(els.trackSelect.value);
      renderPlayBtn();
    });
    els.trackSelect.addEventListener("change", () => {
      if (window.ZenAudio.isPlaying()) window.ZenAudio.play(els.trackSelect.value);
    });
    $("vol").addEventListener("input", (e) => window.ZenAudio.setVolume(e.target.value / 100));
    $("statsBtn").addEventListener("click", () => {
      refreshStats();
      $("statsPanel").classList.add("open");
      $("statsScrim").classList.add("open");
    });
    const closeStats = () => {
      $("statsPanel").classList.remove("open");
      $("statsScrim").classList.remove("open");
    };
    $("statsClose").addEventListener("click", closeStats);
    $("statsScrim").addEventListener("click", closeStats);
    $("darkBtn").addEventListener("click", () =>
      window.dispatchEvent(new CustomEvent("bt:toggleDark")));

    /* auth */
    renderAuth();
    $("loginBtn").addEventListener("click", openLogin);
    $("loginClose").addEventListener("click", closeLogin);
    $("loginScrim").addEventListener("click", closeLogin);
    $("loginGo").addEventListener("click", () => submitAuth(false));
    $("registerGo").addEventListener("click", () => submitAuth(true));
    $("loginPw").addEventListener("keydown", (e) => { if (e.key === "Enter") submitAuth(false); });
    $("userChip").addEventListener("click", logout);

    window.addEventListener("beforeunload", persist);

    if (pendingTweaks) { const p = pendingTweaks; pendingTweaks = null; applyTweaks(p); }
  }

  window.ZenApp = { applyTweaks, init };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
