import { ZenAPI } from "./api";
import { ORACLE_DEITIES, type Deity, type Pantheon } from "../shared/oracle";

interface DeitiesResponse {
  deities: Deity[];
}

interface OracleResponse {
  answer: string;
  deity: Deity;
}

const $ = (id: string): HTMLElement | null => document.getElementById(id);

let deities: readonly Deity[] = ORACLE_DEITIES;
let pantheon: Pantheon = "east";
let selectedId = "guanyin";
let busy = false;

function openOracle(): void {
  $("oraclePanel")?.classList.add("open");
  $("oracleScrim")?.classList.add("open");
  setTimeout(() => $("oracleQuestion")?.focus(), 160);
}

export function closeOracle(): void {
  $("oraclePanel")?.classList.remove("open");
  $("oracleScrim")?.classList.remove("open");
}

export function isOracleOpen(): boolean {
  return !!$("oraclePanel")?.classList.contains("open");
}

function setStatus(msg: string): void {
  const el = $("oracleStatus");
  if (el) el.textContent = msg;
}

function setAnswer(answer: string, deity?: Deity): void {
  const el = $("oracleAnswer");
  if (!el) return;
  el.innerHTML = "";
  if (deity) {
    const name = document.createElement("strong");
    name.textContent = `${deity.name}：`;
    el.appendChild(name);
    el.appendChild(document.createTextNode("\n"));
  }
  el.appendChild(document.createTextNode(answer));
}

function renderTabs(): void {
  $("oraclePanel")?.setAttribute("data-pantheon", pantheon);
  document.querySelectorAll<HTMLButtonElement>(".oracle-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.pantheon === pantheon);
  });
}

function renderDeities(): void {
  const grid = $("deityGrid");
  if (!grid) return;
  grid.innerHTML = "";
  const visible = deities.filter((d) => d.pantheon === pantheon);
  if (!visible.some((d) => d.id === selectedId)) selectedId = visible[0]?.id ?? selectedId;

  visible.forEach((deity) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "deity-card";
    btn.classList.toggle("active", deity.id === selectedId);
    btn.dataset.id = deity.id;

    const symbol = document.createElement("span");
    symbol.className = "symbol";
    symbol.textContent = deity.symbol;
    symbol.setAttribute("aria-hidden", "true");
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = deity.name;
    const title = document.createElement("span");
    title.className = "title";
    title.textContent = deity.title;

    btn.appendChild(symbol);
    btn.appendChild(name);
    btn.appendChild(title);
    btn.addEventListener("click", () => {
      selectedId = deity.id;
      renderDeities();
    });
    grid.appendChild(btn);
  });
}

async function loadDeities(): Promise<void> {
  try {
    const res = await ZenAPI.get<DeitiesResponse>("/api/oracle/deities");
    if (Array.isArray(res.deities) && res.deities.length) {
      deities = res.deities;
      renderDeities();
    }
  } catch {
    deities = ORACLE_DEITIES;
    renderDeities();
  }
}

async function ask(question: string): Promise<void> {
  if (busy) return;
  const deity = deities.find((d) => d.id === selectedId);
  if (!deity) return;

  busy = true;
  const askBtn = $("oracleAsk") as HTMLButtonElement | null;
  if (askBtn) askBtn.disabled = true;
  setStatus(`${deity.name} 聽見了`);

  try {
    const res = await ZenAPI.post<OracleResponse>("/api/oracle/ask", {
      deityId: deity.id,
      question,
    });
    setAnswer(res.answer, res.deity);
    setStatus("");
  } catch (e) {
    const message = e instanceof Error ? e.message : "請稍後再問";
    setStatus(message);
  } finally {
    busy = false;
    if (askBtn) askBtn.disabled = false;
  }
}

function bindOracle(): void {
  $("oracleBtn")?.addEventListener("click", openOracle);
  $("oracleClose")?.addEventListener("click", closeOracle);
  $("oracleScrim")?.addEventListener("click", closeOracle);

  document.querySelectorAll<HTMLButtonElement>(".oracle-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const next = tab.dataset.pantheon;
      if (next !== "east" && next !== "west") return;
      pantheon = next;
      renderTabs();
      renderDeities();
    });
  });

  $("oracleForm")?.addEventListener("submit", (ev) => {
    ev.preventDefault();
    const questionEl = $("oracleQuestion") as HTMLTextAreaElement | null;
    const question = questionEl?.value.trim() ?? "";
    if (!question) {
      setStatus("請先寫下問題");
      questionEl?.focus();
      return;
    }
    void ask(question);
  });
}

function initOracle(): void {
  bindOracle();
  renderTabs();
  renderDeities();
  void loadDeities();
}

initOracle();
