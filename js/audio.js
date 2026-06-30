/* ============================================================
   audio.js — Web Audio 合成：木魚 / 磬 音效 + 生成式禪境氛圍音
   window.ZenAudio:
     sfx.woodfish(), sfx.bowl()
     tracks  — [{id,name,category}]
     play(trackId), stop(), setVolume(0..1), isPlaying()
   ============================================================ */
(function () {
  let ctx = null;
  let master = null;
  let sfxBus = null;
  let ambientBus = null;
  let current = null; // { id, stop() }
  let volume = 0.7;

  function ac() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 1;
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.9;
      sfxBus.connect(master);
      ambientBus = ctx.createGain();
      ambientBus.gain.value = volume;
      ambientBus.connect(master);
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  /* ---------- noise buffer (shared) ---------- */
  let noiseBuf = null;
  function getNoise(c) {
    if (!noiseBuf) {
      noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    return noiseBuf;
  }

  /* ============== SFX ============== */
  function woodfish(when) {
    const c = ac();
    const t = when || c.currentTime;
    // tonal knock: quick pitch drop
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(820, t);
    o.frequency.exponentialRampToValueAtTime(540, t + 0.06);
    const g = c.createGain();
    g.gain.setValueAtTime(0.55, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(sfxBus);
    o.start(t); o.stop(t + 0.14);
    // wooden click: noise burst through bandpass
    const n = c.createBufferSource();
    n.buffer = getNoise(c);
    const bp = c.createBandPass ? c.createBandPass() : c.createBiquadFilter();
    bp.type = "bandpass";
    bp.frequency.value = 1600;
    bp.Q.value = 2.5;
    const ng = c.createGain();
    ng.gain.setValueAtTime(0.5, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    n.connect(bp).connect(ng).connect(sfxBus);
    n.start(t); n.stop(t + 0.07);
  }

  function bowl(when, base, gainScale) {
    const c = ac();
    const t = when || c.currentTime;
    const f0 = base || 520;
    const partials = [
      [1, 0.5, 5.5],
      [2.69, 0.22, 4.0],
      [5.4, 0.08, 2.6],
    ];
    partials.forEach(([ratio, amp, dur]) => {
      [0, 1.7].forEach((detune) => {
        const o = c.createOscillator();
        o.type = "sine";
        o.frequency.value = f0 * ratio + detune;
        const g = c.createGain();
        const a = amp * (gainScale || 1) * 0.5;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(a, t + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
        o.connect(g).connect(sfxBus);
        o.start(t); o.stop(t + dur + 0.1);
      });
    });
  }

  /* big low temple bell — used inside ambient tracks (to a bus) */
  function templeBell(c, bus, t, f0) {
    const partials = [
      [1, 0.5, 9], [2.0, 0.18, 7], [2.92, 0.12, 5], [4.1, 0.05, 3.2],
    ];
    partials.forEach(([r, a, d]) => {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = (f0 || 130) * r;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + d + 0.1);
    });
  }

  /* chime — small wind bell */
  function chime(c, bus, t, f) {
    [[1, 0.16, 2.2], [2.76, 0.05, 1.4]].forEach(([r, a, d]) => {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = f * r;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + d + 0.1);
    });
  }

  /* droplet — water blip */
  function droplet(c, bus, t) {
    const f = 700 + Math.random() * 900;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 1.8, t + 0.05);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.08, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
    o.connect(g).connect(bus);
    o.start(t); o.stop(t + 0.2);
  }

  /* ---------- ambient helpers ---------- */
  function noiseLayer(c, bus, { type, freq, q, gain, lfoRate, lfoDepth }) {
    const src = c.createBufferSource();
    src.buffer = getNoise(c);
    src.loop = true;
    const f = c.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q || 0.8;
    const g = c.createGain();
    g.gain.value = gain;
    src.connect(f).connect(g).connect(bus);
    let lfo, lfoG;
    if (lfoRate) {
      lfo = c.createOscillator();
      lfo.frequency.value = lfoRate;
      lfoG = c.createGain();
      lfoG.gain.value = lfoDepth;
      lfo.connect(lfoG).connect(f.frequency);
      lfo.start();
    }
    src.start();
    return () => { try { src.stop(); lfo && lfo.stop(); } catch (e) {} };
  }

  function dronePad(c, bus, freqs, gain) {
    const stops = [];
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 600;
    const g = c.createGain();
    g.gain.value = gain;
    lp.connect(g).connect(bus);
    freqs.forEach((f) => {
      [-1.3, 1.3].forEach((det) => {
        const o = c.createOscillator();
        o.type = "triangle";
        o.frequency.value = f + det;
        const og = c.createGain();
        og.gain.value = 0.5;
        o.connect(og).connect(lp);
        o.start();
        stops.push(() => { try { o.stop(); } catch (e) {} });
      });
    });
    return () => stops.forEach((s) => s());
  }

  function scheduler(fn, minMs, maxMs) {
    let id = null, dead = false;
    const loop = () => {
      if (dead) return;
      fn();
      id = setTimeout(loop, minMs + Math.random() * (maxMs - minMs));
    };
    id = setTimeout(loop, 600 + Math.random() * 1200);
    return () => { dead = true; clearTimeout(id); };
  }

  /* ============== ambient tracks ============== */
  const PENTA = [1046.5, 1174.7, 1318.5, 1568, 1760]; // C6 pentatonic

  const TRACKS = [
    {
      id: "stream", name: "山澗流水", category: "focus",
      start(c, bus) {
        const s1 = noiseLayer(c, bus, { type: "lowpass", freq: 420, gain: 0.55, lfoRate: 0.13, lfoDepth: 160 });
        const s2 = noiseLayer(c, bus, { type: "bandpass", freq: 1500, q: 0.6, gain: 0.10, lfoRate: 0.21, lfoDepth: 500 });
        const s3 = scheduler(() => droplet(c, bus, c.currentTime), 700, 2600);
        const s4 = scheduler(() => bowlToBus(c, bus, 392, 0.18), 24000, 46000);
        return () => { s1(); s2(); s3(); s4(); };
      },
    },
    {
      id: "bell", name: "暮鼓晨鐘", category: "focus",
      start(c, bus) {
        const s1 = dronePad(c, bus, [110, 164.8, 220], 0.07);
        const s2 = noiseLayer(c, bus, { type: "lowpass", freq: 240, gain: 0.18, lfoRate: 0.07, lfoDepth: 70 });
        const s3 = scheduler(() => templeBell(c, bus, c.currentTime, 116 + Math.random() * 18), 11000, 21000);
        return () => { s1(); s2(); s3(); };
      },
    },
    {
      id: "rain", name: "雨打禪房", category: "break",
      start(c, bus) {
        const s1 = noiseLayer(c, bus, { type: "bandpass", freq: 2400, q: 0.4, gain: 0.16, lfoRate: 0.17, lfoDepth: 600 });
        const s2 = noiseLayer(c, bus, { type: "lowpass", freq: 600, gain: 0.3, lfoRate: 0.09, lfoDepth: 120 });
        const s3 = scheduler(() => droplet(c, bus, c.currentTime), 350, 1400);
        const s4 = scheduler(() => bowlToBus(c, bus, 523, 0.14), 26000, 50000);
        return () => { s1(); s2(); s3(); s4(); };
      },
    },
    {
      id: "wind", name: "林間風鈴", category: "break",
      start(c, bus) {
        const s1 = noiseLayer(c, bus, { type: "lowpass", freq: 500, gain: 0.32, lfoRate: 0.05, lfoDepth: 260 });
        const s2 = scheduler(() => {
          const n = 1 + Math.floor(Math.random() * 3);
          for (let i = 0; i < n; i++) {
            chime(c, bus, c.currentTime + i * (0.12 + Math.random() * 0.25),
              PENTA[Math.floor(Math.random() * PENTA.length)]);
          }
        }, 2500, 8000);
        return () => { s1(); s2(); };
      },
    },
  ];

  /* bowl routed to ambient bus (for distant accents) */
  function bowlToBus(c, bus, f0, amp) {
    [[1, amp, 5], [2.69, amp * 0.4, 3.6]].forEach(([r, a, d]) => {
      const o = c.createOscillator();
      o.type = "sine";
      o.frequency.value = f0 * r;
      const g = c.createGain();
      const t = c.currentTime;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(a, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(g).connect(bus);
      o.start(t); o.stop(t + d + 0.1);
    });
  }

  /* ============== public API ============== */
  window.ZenAudio = {
    tracks: TRACKS.map(({ id, name, category }) => ({ id, name, category })),
    sfx: {
      woodfish: () => woodfish(),
      bowl: () => bowl(null, 520, 1),
    },
    play(trackId) {
      const c = ac();
      this.stop();
      const tr = TRACKS.find((t) => t.id === trackId) || TRACKS[0];
      ambientBus.gain.cancelScheduledValues(c.currentTime);
      ambientBus.gain.setValueAtTime(0.0001, c.currentTime);
      ambientBus.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0001), c.currentTime + 1.2);
      current = { id: tr.id, stop: tr.start(c, ambientBus) };
      return tr.id;
    },
    stop() {
      if (current) { current.stop(); current = null; }
    },
    isPlaying() { return !!current; },
    currentId() { return current ? current.id : null; },
    setVolume(v) {
      volume = v;
      if (ambientBus) ambientBus.gain.setTargetAtTime(Math.max(v, 0.0001), ctx.currentTime, 0.1);
    },
    getVolume() { return volume; },
  };
})();
