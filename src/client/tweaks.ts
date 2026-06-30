// src/client/tweaks.ts — vanilla 設定面板（取代設計時期的 React 版）
// 功能：佛像畫風、配色、字體、動效強度、禪語、深淺色、通知、保持螢幕開啟。
// 登入時雙向同步 /api/settings；未登入存 localStorage。
// v0.2.0：diff 更新（每個 widget 持有自己的 DOM 參考，setKey 只更新對應節點）
import type { BuddhaStyle, UserSettings } from "./types";

type SettingsValue = UserSettings[keyof UserSettings];

const LS_KEY = "bt_tweaks_v1";

const BUDDHA_STYLES: Array<{ value: BuddhaStyle; label: string }> = [
  { value: "ink", label: "墨筆白描" },
  { value: "sticker", label: "圓潤貼紙" },
  { value: "papercut", label: "剪紙平塗" },
];
const FONTS = ["Noto Serif TC", "LXGW 文楷", "系統明體"];
const CINNABARS = ["#B3402A", "#A0301F", "#C75B3B", "#8E2F33"];
const MATCHAS = ["#7A8B6F", "#5F7464", "#8C9B73", "#6E8B7B"];
const GOLDS = ["#C9A227", "#D4AF37", "#B8902C", "#A9853B"];

const DEFAULTS: UserSettings = {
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

/** 從後端形狀轉成本地 state。 */
function fromServer(s: Partial<UserSettings> | null | undefined): UserSettings | null {
  if (!s) return null;
  return {
    ...DEFAULTS,
    ...s,
    soundOn: s.soundOn ?? DEFAULTS.soundOn,
    dark: s.dark ?? DEFAULTS.dark,
    quotesOn: s.quotesOn ?? DEFAULTS.quotesOn,
    notifyOnComplete: s.notifyOnComplete ?? DEFAULTS.notifyOnComplete,
    keepAwake: s.keepAwake ?? DEFAULTS.keepAwake,
  };
}

let state: UserSettings = ((): UserSettings => {
  try {
    const raw = JSON.parse(localStorage.getItem(LS_KEY) ?? "null") as Partial<UserSettings> | null;
    return { ...DEFAULTS, ...(raw ?? {}) };
  } catch {
    return { ...DEFAULTS };
  }
})();

function save(): void {
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

function apply(): void {
  if (window.ZenApp?.applyTweaks) window.ZenApp.applyTweaks(state);
}

function setKey<K extends keyof UserSettings>(k: K, v: UserSettings[K], opts?: { skipSync?: boolean }): void {
  state[k] = v;
  save();
  apply();
  // Update only the affected widget — no full rerender.
  const widget = widgets.get(k);
  if (widget) widget.sync(v as SettingsValue);
  if (!opts?.skipSync && window.ZenApp?.pushSettings) {
    window.ZenApp.pushSettings({ [k]: v } as Partial<UserSettings>);
  }
}

/* ---------------- widget registry (for diff updates) ---------------- */
type Sync = (v: SettingsValue) => void;
const widgets = new Map<keyof UserSettings, { sync: Sync }>();

/* ---------------- UI primitives ---------------- */
type Child = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | { [ev: string]: (e: Event) => void } | { innerHTML: string } | null | undefined>;

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs,
  ...children: Array<Child | Child[]>
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") el.className = String(v);
      else if (k === "on" && typeof v === "object") {
        for (const ev in v as Record<string, (e: Event) => void>) {
          el.addEventListener(ev, (v as Record<string, (e: Event) => void>)[ev]);
        }
      } else if (k === "html" && typeof v === "object" && "innerHTML" in v) {
        el.innerHTML = (v as { innerHTML: string }).innerHTML;
      } else {
        el.setAttribute(k, String(v));
      }
    }
  }
  const flat = children.flat(Infinity) as Child[];
  for (const c of flat) {
    if (c == null || c === false) continue;
    el.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
  return el;
}

function injectStyle(): void {
  if (document.getElementById("bt-tweaks-css")) return;
  const css = `
.tw-scrim{position:fixed;inset:0;background:rgba(20,16,10,.32);z-index:55;opacity:0;pointer-events:none;transition:opacity .3s ease;}
.tw-scrim.open{opacity:1;pointer-events:auto;}
.tw-panel{position:fixed;top:0;right:0;height:100vh;width:min(340px,92vw);background:var(--surface);border-left:1px solid var(--line);box-shadow:var(--shadow);z-index:60;transform:translateX(105%);transition:transform .4s cubic-bezier(.22,1,.36,1);padding:26px 24px;display:flex;flex-direction:column;gap:18px;overflow-y:auto;}
.tw-panel.open{transform:translateX(0);}
.tw-head{display:flex;align-items:center;justify-content:space-between;}
.tw-head h2{margin:0;font-family:var(--font-display);font-size:18px;letter-spacing:3px;font-weight:600;}
.tw-x{appearance:none;border:0;background:transparent;color:var(--ink-faint);font-size:20px;cursor:pointer;padding:4px 8px;}
.tw-sec{font-family:var(--font-display);font-size:11px;letter-spacing:3px;color:var(--ink-faint);text-transform:none;padding-top:8px;border-top:1px dashed var(--line);}
.tw-sec:first-of-type{border-top:0;padding-top:0;}
.tw-row{display:flex;flex-direction:column;gap:8px;}
.tw-row-h{flex-direction:row;align-items:center;justify-content:space-between;}
.tw-lbl{font-size:13px;color:var(--ink-soft);font-family:var(--font-body);}
.tw-seg{display:flex;background:var(--paper);border:1px solid var(--line);border-radius:999px;padding:3px;gap:2px;}
.tw-seg button{appearance:none;border:0;flex:1;background:transparent;color:var(--ink-soft);font-family:var(--font-display);font-size:12px;letter-spacing:1px;padding:6px 10px;border-radius:999px;cursor:pointer;transition:background .15s,color .15s;}
.tw-seg button[aria-pressed="true"]{background:var(--accent);color:var(--paper);}
.tw-chips{display:flex;gap:8px;}
.tw-chip{appearance:none;border:0;flex:1;height:34px;border-radius:8px;cursor:pointer;box-shadow:0 0 0 1px rgba(0,0,0,.08);transition:transform .12s ease,box-shadow .12s ease;}
.tw-chip[aria-pressed="true"]{box-shadow:0 0 0 2px var(--ink);transform:translateY(-1px);}
.tw-range{width:100%;-webkit-appearance:none;appearance:none;height:3px;border-radius:2px;background:var(--line);accent-color:var(--accent);}
.tw-range::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:var(--ink);cursor:pointer;}
.tw-toggle{position:relative;width:36px;height:20px;border:0;border-radius:999px;background:rgba(0,0,0,.18);cursor:pointer;padding:0;transition:background .2s;}
.tw-toggle[data-on="1"]{background:var(--accent);}
.tw-toggle i{position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .2s;}
.tw-toggle[data-on="1"] i{transform:translateX(16px);}
.tw-val{font-variant-numeric:tabular-nums;color:var(--ink-faint);font-size:12px;}
.tw-select{appearance:none;border:1px solid var(--line);background:var(--paper);color:var(--ink);font-family:var(--font-display);font-size:13px;padding:7px 28px 7px 11px;border-radius:8px;cursor:pointer;background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'><path d='M1 1l4 4 4-4' fill='none' stroke='%239B9285' stroke-width='1.5' stroke-linecap='round'/></svg>");background-repeat:no-repeat;background-position:right 8px center;}
.tw-install{display:flex;align-items:center;gap:8px;width:100%;background:var(--accent);color:var(--paper);border:0;border-radius:10px;padding:9px 12px;font-family:var(--font-display);font-size:13px;letter-spacing:2px;cursor:pointer;}
.tw-install:hover{filter:brightness(1.07);}
`;
  const el = document.createElement("style");
  el.id = "bt-tweaks-css";
  el.textContent = css;
  document.head.appendChild(el);
}

function ensureMount(): { panel: HTMLElement; scrim: HTMLElement } {
  let panel = document.getElementById("tw-panel");
  let scrim = document.getElementById("tw-scrim");
  if (!panel) {
    scrim = document.createElement("div");
    scrim.id = "tw-scrim";
    scrim.className = "tw-scrim";
    document.body.appendChild(scrim);

    panel = document.createElement("aside");
    panel.id = "tw-panel";
    panel.className = "tw-panel";
    panel.setAttribute("aria-label", "設定");
    document.body.appendChild(panel);

    scrim.addEventListener("click", close);
  }
  return { panel: panel as HTMLElement, scrim: scrim as HTMLElement };
}

function open(): void {
  const { panel, scrim } = ensureMount();
  panel.classList.add("open");
  scrim.classList.add("open");
}

function close(): void {
  const panel = document.getElementById("tw-panel");
  const scrim = document.getElementById("tw-scrim");
  panel?.classList.remove("open");
  scrim?.classList.remove("open");
}

/* ---------------- widget builders (each returns its own sync function) ---------------- */
function segRow<K extends keyof UserSettings>(
  key: K,
  label: string,
  value: UserSettings[K],
  options: Array<{ value: UserSettings[K]; label: string }>,
  onChange: (v: UserSettings[K]) => void,
): HTMLElement {
  const buttons = options.map((o) =>
    h("button", {
      type: "button",
      role: "radio",
      "data-value": String(o.value),
      "aria-pressed": o.value === value ? "true" : "false",
      on: { click: () => onChange(o.value) },
    }, o.label),
  );
  const seg = h("div", { class: "tw-seg", role: "radiogroup" }, buttons);
  widgets.set(key, {
    sync: (v) => {
      const target = String(v);
      buttons.forEach((b) => b.setAttribute("aria-pressed", b.dataset.value === target ? "true" : "false"));
    },
  });
  return h("div", { class: "tw-row" }, h("span", { class: "tw-lbl" }, label), seg);
}

function chipsRow<K extends keyof UserSettings>(
  key: K,
  label: string,
  value: UserSettings[K],
  colors: string[],
  onChange: (v: UserSettings[K]) => void,
): HTMLElement {
  const buttons = colors.map((c) =>
    h("button", {
      type: "button",
      class: "tw-chip",
      "data-value": c,
      "aria-pressed": c.toLowerCase() === String(value).toLowerCase() ? "true" : "false",
      style: `background:${c}`,
      "aria-label": c,
      on: { click: () => onChange(c as UserSettings[K]) },
    }),
  );
  const row = h("div", { class: "tw-chips" }, buttons);
  widgets.set(key, {
    sync: (v) => {
      const target = String(v).toLowerCase();
      buttons.forEach((b) => b.setAttribute("aria-pressed", b.dataset.value?.toLowerCase() === target ? "true" : "false"));
    },
  });
  return h("div", { class: "tw-row" }, h("span", { class: "tw-lbl" }, label), row);
}

function sliderRow<K extends keyof UserSettings>(
  key: K,
  label: string,
  value: UserSettings[K],
  min: number,
  max: number,
  step: number,
  unit: string,
  onChange: (v: UserSettings[K]) => void,
): HTMLElement {
  const valEl = h("span", { class: "tw-val" }, `${value}${unit}`);
  const input = h("input", {
    type: "range",
    class: "tw-range",
    min: String(min),
    max: String(max),
    step: String(step),
    value: String(value),
  });
  input.addEventListener("input", (e) => {
    const n = Number((e.target as HTMLInputElement).value);
    valEl.textContent = `${n}${unit}`;
    onChange(n as UserSettings[K]);
  });
  widgets.set(key, {
    sync: (v) => {
      input.value = String(v);
      valEl.textContent = `${v}${unit}`;
    },
  });
  const head = h("div", { class: "tw-row tw-row-h" }, h("span", { class: "tw-lbl" }, label), valEl);
  return h("div", { class: "tw-row" }, head, input);
}

function toggleRow<K extends keyof UserSettings>(
  key: K,
  label: string,
  value: UserSettings[K],
  onChange: (v: UserSettings[K]) => void,
): HTMLElement {
  const btn = h("button", {
    type: "button",
    class: "tw-toggle",
    "data-on": value ? "1" : "0",
    role: "switch",
    "aria-checked": value ? "true" : "false",
    on: { click: () => onChange(!value as UserSettings[K]) },
  }, h("i"));
  widgets.set(key, {
    sync: (v) => {
      const on = Boolean(v);
      btn.setAttribute("data-on", on ? "1" : "0");
      btn.setAttribute("aria-checked", on ? "true" : "false");
    },
  });
  return h("div", { class: "tw-row tw-row-h" }, h("span", { class: "tw-lbl" }, label), btn);
}

function selectRow<K extends keyof UserSettings>(
  key: K,
  label: string,
  value: UserSettings[K],
  options: string[],
  onChange: (v: UserSettings[K]) => void,
): HTMLElement {
  const sel = h("select", { class: "tw-select" },
    options.map((o) => {
      const opt = h("option", { value: o }, o);
      if (o === value) opt.selected = true;
      return opt;
    }),
  );
  sel.addEventListener("change", (e) => onChange((e.target as HTMLSelectElement).value as UserSettings[K]));
  widgets.set(key, {
    sync: (v) => {
      sel.value = String(v);
    },
  });
  return h("div", { class: "tw-row tw-row-h" }, h("span", { class: "tw-lbl" }, label), sel);
}

/* ---------------- full build (one-time) ---------------- */
function build(): void {
  widgets.clear();
  const { panel } = ensureMount();
  panel.replaceChildren();
  panel.appendChild(
    h("div", { class: "tw-head" },
      h("h2", undefined, "設定"),
      h("button", { class: "tw-x", "aria-label": "關閉", on: { click: close } }, "✕"),
    ),
  );

  // PWA 安裝提示（僅在瀏覽器提供事件且尚未安裝時顯示）
  if (window.__btInstallAvailable && !window.matchMedia("(display-mode: standalone)").matches) {
    const btn = h("button", {
      class: "tw-install",
      type: "button",
      on: { click: () => window.__btInstallPrompt?.() },
    }, "📲 安裝到主畫面");
    panel.appendChild(btn);
  }

  panel.appendChild(h("div", { class: "tw-sec" }, "佛像"));
  panel.appendChild(segRow("buddhaStyle", "畫風", state.buddhaStyle, BUDDHA_STYLES, (v) => setKey("buddhaStyle", v)));
  panel.appendChild(sliderRow("animIntensity", "動效強度", state.animIntensity, 0, 100, 5, "%", (v) => setKey("animIntensity", v)));

  panel.appendChild(h("div", { class: "tw-sec" }, "色彩"));
  panel.appendChild(chipsRow("cinnabar", "朱砂（專注）", state.cinnabar, CINNABARS, (v) => setKey("cinnabar", v)));
  panel.appendChild(chipsRow("matcha", "抹茶（休息）", state.matcha, MATCHAS, (v) => setKey("matcha", v)));
  panel.appendChild(chipsRow("gold", "金（功德）", state.gold, GOLDS, (v) => setKey("gold", v)));

  panel.appendChild(h("div", { class: "tw-sec" }, "字體與介面"));
  panel.appendChild(selectRow("font", "標題字體", state.font, FONTS, (v) => setKey("font", v)));
  panel.appendChild(toggleRow("quotesOn", "禪語輪播", state.quotesOn, (v) => setKey("quotesOn", v)));
  panel.appendChild(toggleRow("dark", "墨夜（暗色）", state.dark, (v) => setKey("dark", v)));

  panel.appendChild(h("div", { class: "tw-sec" }, "裝置"));
  panel.appendChild(toggleRow("notifyOnComplete", "完成時通知我", state.notifyOnComplete, (v) => setKey("notifyOnComplete", v)));
  panel.appendChild(toggleRow("keepAwake", "保持螢幕開啟", state.keepAwake, (v) => setKey("keepAwake", v)));
}

function addOpenButton(): void {
  if (document.getElementById("tweaksBtn")) return;
  const top = document.querySelector(".top-actions");
  if (!top) return;
  const btn = h("button", {
    class: "icon-btn",
    id: "tweaksBtn",
    type: "button",
    title: "設定（按 T 開關）",
    on: { click: open },
  },
    h("span", { html: { innerHTML: `<svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M8 2v2M8 12v2M2 8h2M12 8h2M3.8 3.8l1.4 1.4M10.8 10.8l1.4 1.4M3.8 12.2l1.4-1.4M10.8 5.2l1.4-1.4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="8" cy="8" r="2.2" stroke="currentColor" stroke-width="1.3"/></svg>` } }),
    h("span", undefined, "設定"),
  );
  const darkBtn = document.getElementById("darkBtn");
  if (darkBtn?.nextSibling) top.insertBefore(btn, darkBtn.nextSibling);
  else top.appendChild(btn);
}

function init(): void {
  injectStyle();
  addOpenButton();
  build();
  apply();
  window.addEventListener("bt:toggleDark", () => setKey("dark", !state.dark));
  window.addEventListener("bt:remoteSettings", (e) => {
    const detail = (e as CustomEvent<Partial<UserSettings>>).detail;
    const s = fromServer(detail);
    if (!s) return;
    state = s;
    save();
    apply();
    build(); // server-side full override — safe to rebuild widgets
  });
  window.addEventListener("bt:installAvailable", () => {
    // Rebuild so the install button appears.
    build();
  });
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", init);
} else {
  init();
}
