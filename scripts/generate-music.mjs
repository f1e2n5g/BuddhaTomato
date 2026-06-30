#!/usr/bin/env node
// scripts/generate-music.mjs
// 直接呼叫 MiniMax Music 2.6 API 生成 6 首 lofi 佛經音樂，
// 存到 music/generated/<id>.mp3，並印出 D1 註冊用的 SQL 與
// wrangler r2 物件上傳指令。
//
// 用法：
//   node scripts/generate-music.mjs            # 一次跑全部 6 首（並行 3 個）
//   node scripts/generate-music.mjs 1 3        # 只跑第 1～3 首
//
// 需要環境變數：
//   MINIMAX_API_KEY  — 必填，從 .dev.vars 載入

import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const ROOT = path.resolve(__dirname, "..");

// 嘗試從 .dev.vars 載入（KV-style 檔，註解行以 # 開頭）
async function loadDevVars() {
  try {
    const text = await fs.readFile(path.join(ROOT, ".dev.vars"), "utf8");
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || line.startsWith("#")) continue;
      const eq = line.indexOf("=");
      if (eq < 0) continue;
      const k = line.slice(0, eq).trim();
      const v = line.slice(eq + 1).trim();
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch { /* 沒檔案就算了 */ }
}
await loadDevVars();

const API_KEY  = process.env.MINIMAX_API_KEY;
const API_BASE = process.env.MINIMAX_API_BASE || "https://api.minimax.io";
const MODEL    = process.env.MINIMAX_MUSIC_MODEL || "music-2.6";

if (!API_KEY) {
  console.error("✗ 缺少 MINIMAX_API_KEY（請在 .dev.vars 設定）");
  process.exit(1);
}

// 6 首都來自 music/PROMPTS.md，這裡用程式字串再放一份以便自審
// ——保持與 .md 同步。
const TRACKS = [
  {
    id: "lofi-heart-sutra-01",
    title: "心經 · 雨夜 Lofi",
    category: "focus",
    prompt: `Lo-fi hip hop, 70 BPM, zen Buddhist meditation. Gentle female voice softly chanting Mandarin Heart Sutra, half-whispered, breathy and calm. Warm vinyl crackle, rain on temple roof, mellow Rhodes piano chords, soft boom-bap drums, deep round bass, wooden fish ticking like a slow metronome, distant temple bell reverb. Hypnotic, peaceful, study focus music.`,
    lyrics: `[Intro]\n南無 般若波羅蜜多\n\n[Verse]\n觀自在菩薩 行深般若波羅蜜多時\n照見五蘊皆空 度一切苦厄\n舍利子 色不異空 空不異色\n色即是空 空即是色\n受想行識 亦復如是\n\n[Verse]\n舍利子 是諸法空相\n不生不滅 不垢不淨 不增不減\n心無罣礙 無罣礙故 無有恐怖\n遠離顛倒夢想 究竟涅槃\n\n[Chorus]\n揭諦揭諦 波羅揭諦\n波羅僧揭諦 菩提薩婆訶\n\n[Outro]\n菩提薩婆訶`,
  },
  {
    id: "lofi-amitabha-evening-02",
    title: "南無阿彌陀佛 · 晚課 Lofi",
    category: "focus",
    prompt: `Meditative lo-fi chillhop, 65 BPM, deep warm male monk voice chanting "Namo Amitabha" in Mandarin, low and soothing, layered soft harmonies. Lazy drum groove with brushes, jazzy electric piano, vinyl hiss, wooden fish on off-beats, long temple bell decays, incense-filled temple at dusk. Repetitive, trance-like, calming focus loop.`,
    lyrics: `[Intro]\n（木魚 與 鐘聲）\n\n[Verse]\n南無阿彌陀佛 南無阿彌陀佛\n南無阿彌陀佛 南無阿彌陀佛\n\n[Chorus]\n阿彌陀佛 心安自在\n阿彌陀佛 自在心安\n\n[Verse]\n南無阿彌陀佛 南無阿彌陀佛\n南無阿彌陀佛 南無阿彌陀佛\n\n[Outro]\n南無阿彌陀佛`,
  },
  {
    id: "lofi-great-compassion-03",
    title: "大悲咒 · 燭光 Lofi",
    category: "focus",
    prompt: `Downtempo lo-fi, 60 BPM, ethereal female voice chanting the Great Compassion Mantra, dreamy and airy, tape-saturated warm pads, soft felt piano, night rain ambience, Tibetan singing bowl swells, heartbeat-like soft kick, candle-lit temple atmosphere. Hypnotic, deeply calming, meditation focus.`,
    lyrics: `[Intro]\n南無大悲觀世音\n\n[Verse]\n南無喝囉怛那哆囉夜耶\n南無阿唎耶 婆盧羯帝爍缽囉耶\n菩提薩埵婆耶 摩訶薩埵婆耶\n摩訶迦盧尼迦耶\n\n[Verse]\n唵 薩皤囉罰曳 數怛那怛寫\n南無悉吉慄埵 伊蒙阿唎耶\n婆盧吉帝室佛囉楞馱婆\n\n[Chorus]\n娑婆訃 娑婆訃\n悉囉僧阿穆佉耶 娑婆訃\n\n[Outro]\n南無大悲觀世音 娑婆訃`,
  },
  {
    id: "lofi-zen-instrumental-04",
    title: "禪定 · 純音樂 Lofi",
    category: "focus",
    prompt: `Pure instrumental lo-fi zen, no vocals, 68 BPM. Guzheng plucks and low bamboo flute melodies over chill hip-hop beats, warm vinyl crackle, mountain stream and wind chimes, singing bowl resonance swells, spacious airy mix, deep focus ambient study music, loop-friendly.`,
    lyrics: null,
    isInstrumental: true,
  },
  {
    id: "lofi-tea-break-05",
    title: "回向 · 茶歇 Lofi",
    category: "break",
    prompt: `Uplifting warm lo-fi, 78 BPM, morning temple courtyard. Gentle female humming and soft "om" vocals, light acoustic guitar and kalimba over relaxed beats, birds chirping, tea pouring sounds, playful wooden fish fills, bright small bells, smiling relaxed tea-break mood, short and sweet.`,
    lyrics: `[Intro]\n（鳥鳴 與 風鈴）\n\n[Verse]\n嗡嘛呢叭咪吽 嗡嘛呢叭咪吽\n一盞清茶 半日浮生\n\n[Chorus]\n呼吸之間 雲淡風輕\n放下便是 自在歡喜\n\n[Outro]\n嗡嘛呢叭咪吽`,
  },
  {
    id: "lofi-morning-bell-06",
    title: "晨鐘 · 醒神 Lofi",
    category: "break",
    prompt: `Bright peaceful lo-fi chillhop, 82 BPM, sunrise over mountain monastery. Big warm temple bell strikes with long tails, hopeful major-key piano and soft strings over lo-fi beats, gentle male humming, morning birds, fresh airy atmosphere, gradually energizing, gentle wake-up vibe.`,
    lyrics: `[Intro]\n（晨鐘三響）\n\n[Verse]\n晨鐘暮鼓 滌淨塵心\n日出東方 萬物甦醒\n\n[Chorus]\n一念清淨 一念光明\n步步生蓮 行雲流水\n\n[Outro]\n（鐘聲遠去）`,
  },
];

// 命令列挑選
const args = process.argv.slice(2);
let pick = TRACKS;
if (args.length === 1) pick = [TRACKS[Number(args[0]) - 1]].filter(Boolean);
else if (args.length === 2) pick = TRACKS.slice(Number(args[0]) - 1, Number(args[1]));
if (pick.length === 0) { console.error("✗ 選曲範圍無效"); process.exit(1); }

const OUT_DIR = path.join(ROOT, "music", "generated");
await fs.mkdir(OUT_DIR, { recursive: true });

async function generateOne(t) {
  const out = path.join(OUT_DIR, `${t.id}.mp3`);
  console.log(`▶ [${t.id}] ${t.title} — start`);

  const body = {
    model: MODEL,
    prompt: t.prompt,
    output_format: "url", // 避免 hex 過大；由我們 fetch URL
    audio_setting: { sample_rate: 44100, bitrate: 256000, format: "mp3" },
  };
  if (t.isInstrumental) {
    body.is_instrumental = true;
  } else if (t.lyrics) {
    body.lyrics = t.lyrics;
  } else {
    body.lyrics_optimizer = true;
  }

  const r = await fetch(`${API_BASE}/v1/music_generation`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let json;
  try { json = JSON.parse(text); }
  catch { throw new Error(`非 JSON 回應 (HTTP ${r.status}): ${text.slice(0, 200)}`); }

  if (!r.ok || (json.base_resp && json.base_resp.status_code !== 0)) {
    const msg = json.base_resp?.status_msg || `HTTP ${r.status}`;
    const code = json.base_resp?.status_code ?? "?";
    throw new Error(`${msg} (code=${code})`);
  }

  const audioUrl = json.data?.audio;
  if (!audioUrl) throw new Error("回傳沒有 data.audio URL");

  const audioRes = await fetch(audioUrl);
  if (!audioRes.ok) throw new Error(`下載音檔失敗 HTTP ${audioRes.status}`);
  const buf = Buffer.from(await audioRes.arrayBuffer());
  await fs.writeFile(out, buf);

  const meta = json.extra_info || {};
  console.log(`✓ [${t.id}] ${(buf.length / 1024 / 1024).toFixed(2)} MB · ${Math.round((meta.music_duration || 0) / 1000)}s · trace=${json.trace_id || "?"}`);
  return { track: t, file: out, size: buf.length, durationMs: meta.music_duration, trace: json.trace_id };
}

async function withRetry(fn, n = 2) {
  try { return await fn(); }
  catch (e) {
    if (n <= 0) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return withRetry(fn, n - 1);
  }
}

const CONCURRENCY = 3;
async function run() {
  const queue = [...pick];
  const results = [];
  const workers = Array.from({ length: Math.min(CONCURRENCY, queue.length) }, async () => {
    while (queue.length) {
      const t = queue.shift();
      try {
        results.push(await withRetry(() => generateOne(t)));
      } catch (e) {
        console.error(`✗ [${t.id}] 失敗：${e.message || e}`);
        results.push({ track: t, error: e });
      }
    }
  });
  await Promise.all(workers);
  return results;
}

const t0 = Date.now();
const results = await run();
const ok = results.filter((r) => !r.error);
const failed = results.filter((r) => r.error);
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

console.log("");
console.log("=".repeat(60));
console.log(`完成 ${ok.length}/${results.length} 首，用時 ${elapsed}s`);
console.log("=".repeat(60));

if (ok.length) {
  console.log("");
  console.log("已存到：");
  for (const r of ok) console.log(`  music/generated/${path.basename(r.file)}`);

  console.log("");
  console.log("=".repeat(60));
  console.log("D1 註冊 SQL（每位上傳者先用 wrangler d1 execute --local 跑一次）");
  console.log("=".repeat(60));
  for (const r of ok) {
    const t = r.track;
    const promptEsc = (t.prompt + (t.lyrics ? "\n\n--- lyrics ---\n" + t.lyrics : ""))
      .replace(/'/g, "''").replace(/\n/g, " ");
    console.log(`-- ${t.id} · ${t.title}`);
    console.log(
      `INSERT INTO tracks (id, title, category, r2_key, content_type, source_prompt, duration_seconds) VALUES (\n` +
      `  '${t.id}', '${t.title.replace(/'/g, "''")}', '${t.category}', 'tracks/${t.id}.mp3',\n` +
      `  'audio/mpeg', '${promptEsc.slice(0, 4000)}', ${r.durationMs ? Math.round(r.durationMs / 1000) : "NULL"}\n` +
      `) ON CONFLICT(id) DO NOTHING;`
    );
    console.log("");
  }

  console.log("=".repeat(60));
  console.log("上傳到 R2（用 wrangler r2 object put）");
  console.log("=".repeat(60));
  for (const r of ok) {
    const local = path.relative(ROOT, r.file).replace(/\\/g, "/");
    console.log(`npx wrangler r2 object put buddhatomato-music/tracks/${r.track.id}.mp3 --file ${local} --content-type audio/mpeg`);
  }
}

if (failed.length) {
  console.log("");
  console.log("失敗：");
  for (const r of failed) console.log(`  [${r.track.id}] ${r.error?.message || r.error}`);
  process.exitCode = 1;
}
