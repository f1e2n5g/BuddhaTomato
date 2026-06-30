import { ZenAPI } from "./api";

const $ = (id: string): HTMLElement | null => document.getElementById(id);

function toast(msg: string): void {
  const el = $("toast");
  if (!el) return;
  el.textContent = msg;
  el.classList.add("show");
  setTimeout(() => el.classList.remove("show"), 3200);
}

function ensureFocusIntent(): void {
  const controls = document.querySelector(".controls");
  if (!controls || $("taskLabel")) return;
  const box = document.createElement("section");
  box.className = "intent-card";
  box.innerHTML = `
    <label for="taskLabel">本輪立意</label>
    <input id="taskLabel" maxlength="180" placeholder="這一輪，只完成一件事">
  `;
  controls.before(box);
}

async function loadRituals(): Promise<void> {
  const strip = document.querySelector(".session-strip");
  if (!strip || $("ritualRail")) return;
  const rail = document.createElement("div");
  rail.id = "ritualRail";
  rail.className = "ritual-rail";
  rail.textContent = "儀式載入中";
  strip.after(rail);
  try {
    const res = await ZenAPI.get<{ rituals: Array<{ id: string; title: string; purpose: string; deityId?: string; trackId?: string }> }>("/api/rituals");
    rail.innerHTML = "";
    res.rituals.slice(0, 4).forEach((r) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ritual-chip";
      btn.title = r.purpose;
      btn.textContent = r.title;
      btn.addEventListener("click", () => {
        const task = $("taskLabel") as HTMLInputElement | null;
        if (task && !task.value) task.value = r.purpose;
        if (r.trackId) {
          const sel = $("trackSelect") as HTMLSelectElement | null;
          if (sel && [...sel.options].some((o) => o.value === r.trackId)) {
            sel.value = r.trackId;
            sel.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        toast(`已套用儀式 · ${r.title}`);
      });
      rail.appendChild(btn);
    });
  } catch {
    rail.textContent = "儀式暫不可用";
  }
}

function reflectionModal(sessionId: string | null, taskLabel: string | null): void {
  let scrim = $("reflectionScrim");
  let card = $("reflectionCard");
  if (!scrim) {
    scrim = document.createElement("div");
    scrim.id = "reflectionScrim";
    scrim.className = "modal-scrim";
    document.body.appendChild(scrim);
  }
  if (!card) {
    card = document.createElement("div");
    card.id = "reflectionCard";
    card.className = "modal-card reflection-card";
    card.innerHTML = `
      <h2>完成回顧 <button class="stats-close" id="reflectionClose" type="button" aria-label="關閉">✕</button></h2>
      <p class="modal-sub" id="reflectionTask"></p>
      <div class="field">
        <label for="reflectionMood">此刻狀態</label>
        <select id="reflectionMood">
          <option value="清明">清明</option>
          <option value="平穩">平穩</option>
          <option value="疲倦">疲倦</option>
          <option value="卡住">卡住</option>
        </select>
      </div>
      <div class="field">
        <label for="reflectionObstacle">剛剛最大的阻礙</label>
        <input id="reflectionObstacle" maxlength="240" placeholder="例如：想切去看訊息">
      </div>
      <div class="field">
        <label for="reflectionNext">下一步</label>
        <input id="reflectionNext" maxlength="240" placeholder="下一輪開始前要做什麼">
      </div>
      <div class="modal-actions">
        <button class="btn-ghost" id="reflectionSkip" type="button">略過</button>
        <button class="btn-primary" id="reflectionSave" type="button">記下</button>
      </div>
    `;
    document.body.appendChild(card);
  }
  const close = () => {
    scrim?.classList.remove("open");
    card?.classList.remove("open");
  };
  $("reflectionClose")?.addEventListener("click", close, { once: true });
  $("reflectionSkip")?.addEventListener("click", close, { once: true });
  $("reflectionTask")!.textContent = taskLabel ? `本輪立意：${taskLabel}` : "回看這一輪，替下一輪留下一點線索。";
  $("reflectionSave")?.addEventListener("click", () => {
    void ZenAPI.post("/api/reflections", {
      sessionId,
      mood: ($("reflectionMood") as HTMLSelectElement | null)?.value,
      obstacle: ($("reflectionObstacle") as HTMLInputElement | null)?.value,
      nextStep: ($("reflectionNext") as HTMLInputElement | null)?.value,
    }).then(() => {
      toast("已記入今日回顧");
      close();
    }).catch((e) => toast(e instanceof Error ? e.message : "回顧儲存失敗"));
  }, { once: true });
  scrim.classList.add("open");
  card.classList.add("open");
}

function ensureCommunityPanel(): void {
  if ($("communityBtn")) return;
  const btn = document.createElement("button");
  btn.id = "communityBtn";
  btn.className = "icon-btn";
  btn.type = "button";
  btn.innerHTML = `<span>祈願</span>`;
  $("oracleBtn")?.after(btn);

  const scrim = document.createElement("div");
  scrim.id = "communityScrim";
  scrim.className = "stats-scrim";
  const panel = document.createElement("aside");
  panel.id = "communityPanel";
  panel.className = "stats-panel community-panel";
  panel.innerHTML = `
    <div class="stats-head"><h2>祈願牆</h2><button class="stats-close" id="communityClose" type="button" aria-label="關閉">✕</button></div>
    <form id="prayerForm" class="prayer-form">
      <input id="prayerName" maxlength="20" placeholder="匿名行者">
      <textarea id="prayerContent" maxlength="160" rows="3" placeholder="寫下一則願望，審核後會匿名公開"></textarea>
      <button class="btn-primary" type="submit">送出祈願</button>
    </form>
    <div class="prayer-list" id="prayerList"></div>
  `;
  document.body.appendChild(scrim);
  document.body.appendChild(panel);
  const close = () => {
    scrim.classList.remove("open");
    panel.classList.remove("open");
  };
  const open = () => {
    panel.classList.add("open");
    scrim.classList.add("open");
    void loadPrayers();
  };
  btn.addEventListener("click", open);
  $("communityClose")?.addEventListener("click", close);
  scrim.addEventListener("click", close);
  $("prayerForm")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    void ZenAPI.post("/api/community/prayers", {
      displayName: ($("prayerName") as HTMLInputElement | null)?.value,
      content: ($("prayerContent") as HTMLTextAreaElement | null)?.value,
    }).then(() => {
      (($("prayerContent") as HTMLTextAreaElement | null)!).value = "";
      toast("祈願已送出，住持審核後公開");
    }).catch((e) => toast(e instanceof Error ? e.message : "送出失敗"));
  });
}

async function loadPrayers(): Promise<void> {
  const list = $("prayerList");
  if (!list) return;
  list.textContent = "載入中";
  try {
    const res = await ZenAPI.get<{ prayers: Array<{ id: string; displayName: string; content: string }> }>("/api/community/prayers");
    list.innerHTML = "";
    if (!res.prayers.length) {
      list.innerHTML = `<p class="stats-note">尚無公開祈願。</p>`;
      return;
    }
    res.prayers.forEach((p) => {
      const item = document.createElement("article");
      item.className = "prayer-item";
      item.innerHTML = `<strong></strong><p></p><button type="button">檢舉</button>`;
      item.querySelector("strong")!.textContent = p.displayName || "匿名行者";
      item.querySelector("p")!.textContent = p.content;
      item.querySelector("button")!.addEventListener("click", () => {
        void ZenAPI.post(`/api/community/prayers/${encodeURIComponent(p.id)}/report`).then(() => toast("已收到檢舉"));
      });
      list.appendChild(item);
    });
  } catch {
    list.textContent = "祈願牆暫不可用";
  }
}

function ensureShareCard(): void {
  const statsPanel = $("statsPanel");
  if (!statsPanel || $("shareMeritBtn")) return;
  const btn = document.createElement("button");
  btn.id = "shareMeritBtn";
  btn.className = "btn-primary share-btn";
  btn.type = "button";
  btn.textContent = "產生功德分享卡";
  statsPanel.appendChild(btn);
  btn.addEventListener("click", () => {
    void ZenAPI.post<{ svg: string }>("/api/share-cards", {
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
      todayMerit: Number($("stToday")?.textContent ?? 0),
      totalMerit: Number($("stTotal")?.textContent ?? 0),
      streakDays: Number($("stStreak")?.textContent ?? 0),
      todayFocusMin: Number($("stTodayMin")?.textContent ?? 0),
    }).then((res) => {
      const url = URL.createObjectURL(new Blob([res.svg], { type: "image/svg+xml" }));
      window.open(url, "_blank", "noopener,noreferrer");
    }).catch((e) => toast(e instanceof Error ? e.message : "分享卡產生失敗"));
  });
}

function ensureMobileNav(): void {
  if ($("mobileNav")) return;
  const nav = document.createElement("nav");
  nav.id = "mobileNav";
  nav.className = "mobile-nav";
  nav.innerHTML = `
    <button type="button" data-target="focus">專注</button>
    <button type="button" data-target="woodfish">木魚</button>
    <button type="button" data-target="stats">功德</button>
    <button type="button" data-target="oracle">問神</button>
    <button type="button" data-target="community">祈願</button>
    <button type="button" data-target="music">梵音</button>
  `;
  document.body.appendChild(nav);
  nav.addEventListener("click", (ev) => {
    const target = (ev.target as HTMLElement).closest("button")?.getAttribute("data-target");
    if (target === "stats") $("statsBtn")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (target === "oracle") $("oracleBtn")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (target === "woodfish") $("woodfishPageBtn")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (target === "community") $("communityBtn")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (target === "music") $("playBtn")?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    if (target === "focus") window.scrollTo({ top: 0, behavior: "smooth" });
  });
}

function bindReflection(): void {
  window.addEventListener("bt:timerComplete", (ev) => {
    const detail = (ev as CustomEvent<{ mode: string; sessionId?: string | null; taskLabel?: string | null }>).detail;
    if (detail?.mode === "focus") {
      setTimeout(() => reflectionModal(detail.sessionId ?? null, detail.taskLabel ?? null), 900);
    }
  });
}

function initV10(): void {
  ensureFocusIntent();
  ensureCommunityPanel();
  ensureShareCard();
  ensureMobileNav();
  bindReflection();
  void loadRituals();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", initV10);
} else {
  initV10();
}
