// src/client/shortcuts.ts — 鍵盤快捷鍵
//   Space → 開始／暫停
//   R     → 重置
//   1/2/3 → 切換 focus / short_break / long_break
//   S     → 功德簿
//   T     → 設定
//   M     → 音樂播放／暫停
//   ?     → 快捷鍵說明 modal
//   Esc   → 關閉任何 panel/modal
//
// 輸入框 focus 時不觸發。

import type { Mode } from "./types";

interface ShortcutOptions {
  onToggle: () => void;          // start / pause
  onReset: () => void;
  onMode: (m: Mode) => void;
  onStats: () => void;
  onTweaks: () => void;
  onMusic: () => void;
  onClose: () => void;
  onHelp: () => void;
}

function isTypingTarget(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  const tag = t.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (t.isContentEditable) return true;
  return false;
}

export function bindShortcuts(opts: ShortcutOptions): () => void {
  const handler = (e: KeyboardEvent): void => {
    if (isTypingTarget(e.target)) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    switch (e.key) {
      case " ":
        e.preventDefault();
        opts.onToggle();
        return;
      case "r":
      case "R":
        opts.onReset();
        return;
      case "1":
        opts.onMode("focus");
        return;
      case "2":
        opts.onMode("short_break");
        return;
      case "3":
        opts.onMode("long_break");
        return;
      case "s":
      case "S":
        opts.onStats();
        return;
      case "t":
      case "T":
        opts.onTweaks();
        return;
      case "m":
      case "M":
        opts.onMusic();
        return;
      case "?":
        opts.onHelp();
        return;
      case "Escape":
        opts.onClose();
        return;
    }
  };
  window.addEventListener("keydown", handler);
  return () => window.removeEventListener("keydown", handler);
}

/** Render a small static cheat-sheet that we show in a modal on `?` */
export const SHORTCUT_HELP_HTML = `
<div class="sh-grid">
  <kbd>Space</kbd><span>開始 / 暫停</span>
  <kbd>R</kbd><span>重置計時</span>
  <kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd><span>專注 / 小憩 / 長憩</span>
  <kbd>S</kbd><span>功德簿</span>
  <kbd>T</kbd><span>設定</span>
  <kbd>M</kbd><span>音樂播放 / 暫停</span>
  <kbd>?</kbd><span>本說明</span>
  <kbd>Esc</kbd><span>關閉彈窗</span>
</div>
<p class="sh-note">輸入框 focus 時自動暫停快捷鍵。</p>
`;
