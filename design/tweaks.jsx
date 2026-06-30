/* tweaks.jsx — Tweaks 面板（React），橋接到 vanilla ZenApp */
const TWEAK_DEFAULTS = /*EDITMODE-BEGIN*/{
  "buddhaStyle": "墨筆白描",
  "cinnabar": "#B3402A",
  "matcha": "#7A8B6F",
  "gold": "#C9A227",
  "font": "Noto Serif TC",
  "animIntensity": 100,
  "quotesOn": true,
  "dark": false
}/*EDITMODE-END*/;

const BUDDHA_STYLE_MAP = { "墨筆白描": "ink", "圓潤貼紙": "sticker", "剪紙平塗": "papercut" };

function BTTweaks() {
  const [t, setTweak] = useTweaks(TWEAK_DEFAULTS);

  React.useEffect(() => {
    if (window.ZenApp) {
      window.ZenApp.applyTweaks({
        ...t,
        buddhaStyle: BUDDHA_STYLE_MAP[t.buddhaStyle] || "ink",
      });
    }
  }, [t]);

  React.useEffect(() => {
    const onToggle = () => setTweak("dark", !t.dark);
    window.addEventListener("bt:toggleDark", onToggle);
    return () => window.removeEventListener("bt:toggleDark", onToggle);
  }, [t.dark]);

  return (
    <TweaksPanel>
      <TweakSection label="佛像" />
      <TweakRadio label="畫風" value={t.buddhaStyle}
        options={["墨筆白描", "圓潤貼紙", "剪紙平塗"]}
        onChange={(v) => setTweak("buddhaStyle", v)} />
      <TweakSlider label="動效強度" value={t.animIntensity} min={0} max={100} step={5} unit="%"
        onChange={(v) => setTweak("animIntensity", v)} />

      <TweakSection label="色彩" />
      <TweakColor label="朱砂（專注）" value={t.cinnabar}
        options={["#B3402A", "#A0301F", "#C75B3B", "#8E2F33"]}
        onChange={(v) => setTweak("cinnabar", v)} />
      <TweakColor label="抹茶（休息）" value={t.matcha}
        options={["#7A8B6F", "#5F7464", "#8C9B73", "#6E8B7B"]}
        onChange={(v) => setTweak("matcha", v)} />
      <TweakColor label="金（功德）" value={t.gold}
        options={["#C9A227", "#D4AF37", "#B8902C", "#A9853B"]}
        onChange={(v) => setTweak("gold", v)} />

      <TweakSection label="字體與介面" />
      <TweakRadio label="標題字體" value={t.font}
        options={["Noto Serif TC", "LXGW 文楷", "系統明體"]}
        onChange={(v) => setTweak("font", v)} />
      <TweakToggle label="禪語輪播" value={t.quotesOn}
        onChange={(v) => setTweak("quotesOn", v)} />
      <TweakToggle label="墨夜（暗色）" value={t.dark}
        onChange={(v) => setTweak("dark", v)} />
    </TweaksPanel>
  );
}

(function mount() {
  const host = document.createElement("div");
  host.id = "tweaks-root";
  document.body.appendChild(host);
  ReactDOM.createRoot(host).render(<BTTweaks />);
})();
