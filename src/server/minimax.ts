// minimax.ts — MiniMax Music 2.6 API client
// 規格驗證：POST {BASE}/v1/music_generation, Bearer Token,
// application/json, 取 output_format=url 避免 hex 過大。
// 回傳 data.audio: hex 或 url，視輸出格式而定。
//
// 參考文件：https://platform.minimaxi.com/docs/guides/music-generation
//   官方 base 為 https://api.minimaxi.com（minimax.io 不再是官方 domain）

export interface GenerateArgs {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt: string;
  lyrics?: string;
  isInstrumental?: boolean;
  /** 若 hex payload 過大可改用 url，預設 url。 */
  outputFormat?: "url" | "hex";
}

export interface GenerateResult {
  audioHex?: string;
  audioUrl?: string;
  durationMs?: number;
  sizeBytes?: number;
  sampleRate?: number;
  traceId?: string;
}

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface ChatArgs {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
}

export interface ChatResult {
  content: string;
  finishReason?: string;
  traceId?: string;
}

interface MinMaxResponse {
  data?: {
    status?: number;
    audio?: string; // hex (when output_format=hex) or url (when url)
  };
  extra_info?: {
    music_duration?: number; // ms
    music_sample_rate?: number;
    music_size?: number;
    music_channel?: number;
    bitrate?: number;
  };
  base_resp?: { status_code: number; status_msg: string };
  trace_id?: string;
}

interface MinimaxChatResponse {
  choices?: Array<{
    finish_reason?: string;
    message?: {
      role?: string;
      content?: string;
    };
  }>;
  base_resp?: { status_code: number; status_msg: string };
  trace_id?: string;
}

function minimaxUrl(baseUrl: string, pathAfterV1: string): string {
  const base = baseUrl.replace(/\/$/, "");
  if (base.endsWith("/v1")) return `${base}${pathAfterV1}`;
  return `${base}/v1${pathAfterV1}`;
}

export async function generateMusic(args: GenerateArgs): Promise<GenerateResult> {
  const { baseUrl, apiKey, model, prompt, lyrics, isInstrumental } = args;
  const outputFormat = args.outputFormat ?? "url";

  const body: Record<string, unknown> = {
    model,
    prompt,
    output_format: outputFormat,
    audio_setting: { sample_rate: 44100, bitrate: 256000, format: "mp3" },
  };
  if (isInstrumental) {
    body.is_instrumental = true;
  } else if (lyrics) {
    body.lyrics = lyrics;
  } else {
    body.lyrics_optimizer = true; // 由模型自動補歌詞
  }

  const url = minimaxUrl(baseUrl, "/music_generation");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  const text = await r.text();
  let parsed: MinMaxResponse;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`MiniMax 回傳非 JSON (HTTP ${r.status}): ${text.slice(0, 200)}`);
  }
  if (!r.ok || (parsed.base_resp && parsed.base_resp.status_code !== 0)) {
    const msg = parsed.base_resp?.status_msg || `HTTP ${r.status}`;
    throw new Error(`${msg} (code=${parsed.base_resp?.status_code ?? "?"})`);
  }

  const audio = parsed.data?.audio;
  if (!audio) throw new Error("MiniMax 回傳沒有 data.audio");

  return {
    audioUrl: outputFormat === "url" ? audio : undefined,
    audioHex: outputFormat === "hex" ? audio : undefined,
    durationMs: parsed.extra_info?.music_duration,
    sizeBytes: parsed.extra_info?.music_size,
    sampleRate: parsed.extra_info?.music_sample_rate,
    traceId: parsed.trace_id,
  };
}

export async function chatCompletion(args: ChatArgs): Promise<ChatResult> {
  const url = minimaxUrl(args.baseUrl, "/chat/completions");
  const r = await fetch(url, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${args.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: args.model,
      messages: args.messages,
      temperature: args.temperature ?? 0.72,
      max_tokens: args.maxTokens ?? 700,
      thinking: { type: "disabled" },
    }),
  });

  const text = await r.text();
  let parsed: MinimaxChatResponse;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error(`MiniMax 回傳非 JSON (HTTP ${r.status}): ${text.slice(0, 200)}`);
  }
  if (!r.ok || (parsed.base_resp && parsed.base_resp.status_code !== 0)) {
    const msg = parsed.base_resp?.status_msg || `HTTP ${r.status}`;
    throw new Error(`${msg} (code=${parsed.base_resp?.status_code ?? "?"})`);
  }

  const choice = parsed.choices?.[0];
  const content = choice?.message?.content?.trim();
  if (!content) throw new Error("MiniMax 回傳沒有 choices[0].message.content");

  return {
    content,
    finishReason: choice?.finish_reason,
    traceId: parsed.trace_id,
  };
}
