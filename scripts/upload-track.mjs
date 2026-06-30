#!/usr/bin/env node
// scripts/upload-track.mjs
// usage:
//   REPLICATE_API_TOKEN=... node scripts/upload-track.mjs \
//     prompts/lofi-heart-sutra-01.txt \
//     lofi-heart-sutra-01 "心經・雨夜 Lofi" focus
//
// 流程：
//   1. 從 prompt 檔取出 prompt 段
//   2. 呼叫 Replicate minimax/music-2.6 生成 mp3
//   3. 用 wrangler r2 object put 上傳到 buddhatomato-music
//   4. 印出一條 INSERT SQL 與一個提示要去 /admin.html 註冊
//
// 不直接呼叫 D1 — 你可以選擇貼 SQL 進 wrangler 或在 admin 頁面手動「重新上傳一次」
// 來建立 D1 row（admin 上傳時若 r2_key 已存在會 409；簡單做法就是貼 SQL）。

import fs from "node:fs/promises";
import { spawn } from "node:child_process";
import path from "node:path";

function die(msg) { console.error("✗ " + msg); process.exit(1); }

const [, , promptFile, trackId, title, category] = process.argv;
if (!promptFile || !trackId || !title || !category) {
  die("usage: node scripts/upload-track.mjs <prompt.txt> <track-id> \"<title>\" <focus|break>");
}
if (!/^[a-z0-9][a-z0-9-_]{0,63}$/.test(trackId)) die("trackId 必須只含 a-z 0-9 - _");
if (category !== "focus" && category !== "break") die("category 必須是 focus 或 break");
if (!process.env.REPLICATE_API_TOKEN) die("請先 export REPLICATE_API_TOKEN");

const raw = await fs.readFile(promptFile, "utf8");

// 從 prompt 檔取出 prompt / lyrics 區塊
function extractSection(name) {
  const re = new RegExp(`-{3,}\\s*\\n${name}[^\\n]*\\n-{3,}\\s*\\n([\\s\\S]*?)(?=\\n-{3,}|$)`, "i");
  const m = raw.match(re);
  return m ? m[1].trim() : null;
}
const prompt = extractSection("prompt");
const lyrics = extractSection("lyrics");
const isInstrumental = !lyrics;
if (!prompt) die("找不到 prompt 區塊（要用 --- 分隔）");

console.log(`▶ Generating with Music 2.6 (instrumental=${isInstrumental})…`);

// 用 fetch 直接打 Replicate API（避免相依 replicate npm 套件）
async function generate() {
  // 先取最新版本 id
  const modelRes = await fetch("https://api.replicate.com/v1/models/minimax/music-2.6", {
    headers: { Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}` },
  });
  if (!modelRes.ok) die(`Replicate model fetch 失敗 HTTP ${modelRes.status}`);
  const model = await modelRes.json();
  const version = model.latest_version && model.latest_version.id;
  if (!version) die("model.latest_version 不存在");

  const input = {
    prompt,
    is_instrumental: isInstrumental,
    sample_rate: 44100,
    audio_format: "mp3",
  };
  if (lyrics) input.lyrics = lyrics;

  const pred = await (await fetch("https://api.replicate.com/v1/predictions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}`,
      "content-type": "application/json",
      Prefer: "wait",
    },
    body: JSON.stringify({ version, input }),
  })).json();

  // poll until completed (Prefer:wait 通常已完成)
  let p = pred;
  while (p.status !== "succeeded" && p.status !== "failed" && p.status !== "canceled") {
    await new Promise((r) => setTimeout(r, 2000));
    p = await (await fetch(p.urls.get, {
      headers: { Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}` },
    })).json();
  }
  if (p.status !== "succeeded") die(`Replicate 失敗: ${p.status} — ${JSON.stringify(p.error)}`);
  const url = Array.isArray(p.output) ? p.output[0] : p.output;
  if (!url) die("Replicate 沒有回傳 output URL");
  return url;
}

const audioUrl = await generate();
console.log("  audio URL: " + audioUrl);

const outFile = `${trackId}.mp3`;
console.log(`▶ Downloading → ${outFile}`);
const ab = await (await fetch(audioUrl)).arrayBuffer();
await fs.writeFile(outFile, Buffer.from(ab));
console.log(`  saved ${Buffer.byteLength(Buffer.from(ab))} bytes`);

const r2Key = `tracks/${outFile}`;
console.log(`▶ Uploading to R2 ${r2Key}`);
await new Promise((resolve, reject) => {
  const child = spawn("wrangler",
    ["r2", "object", "put", `buddhatomato-music/${r2Key}`,
     "--file", outFile, "--content-type", "audio/mpeg"],
    { stdio: "inherit", shell: process.platform === "win32" });
  child.on("exit", (code) => code === 0 ? resolve() : reject(new Error("wrangler exit " + code)));
});

console.log("");
console.log("✓ 完成！下一步在 D1 註冊：");
console.log("");
console.log(`  wrangler d1 execute DB --remote --command "\\`);
console.log(`    INSERT INTO tracks (id,title,category,r2_key,uploaded_by,source_prompt) VALUES (\\`);
console.log(`      '${trackId}','${title.replace(/'/g, "''")}','${category}','${r2Key}',\\`);
console.log(`      (SELECT id FROM users WHERE is_admin=1 LIMIT 1),\\`);
console.log(`      '${prompt.replace(/'/g, "''").replace(/\n/g, " ")}');"`);
console.log("");
console.log("或登入 /admin.html 用同樣 ID 重新上傳一次（會把 D1 row 建好）。");
