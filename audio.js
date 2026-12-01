// Northlight — procedural sound: wind, sea, stove crackle, gull calls. Starts on first toggle.
export function makeAudio() {
  let ctx = null, master, wind, windF, sea, seaF, crack, on = false, nextGull = 4, nextPop = 0;
  const noiseBuf = (c, brown) => {
    const b = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
    return b;
  };
  const loop = (buf, filterType, freq, q) => {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const f = ctx.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start();
    return [g, f];
  };
  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
    const white = noiseBuf(ctx, false), brown = noiseBuf(ctx, true);
    [wind, windF] = loop(white, 'bandpass', 420, 1.4); [sea, seaF] = loop(brown, 'lowpass', 500, 0.3);
    crack = ctx.createGain(); crack.gain.value = 0; crack.connect(master); crack.buf = white;
  }
  function pop(t) {
    const s = ctx.createBufferSource(); s.buffer = crack.buf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 4000; f.Q.value = 2;
    const g = ctx.createGain(), v = 0.15 + Math.random() * 0.6; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.02 + Math.random() * 0.05);
    s.connect(f).connect(g).connect(crack); s.start(t, Math.random() * 3, 0.1);
  }
  function gull(t, vol) {
    const n = 2 + (Math.random() * 4 | 0), base = 1500 + Math.random() * 500;
    for (let i = 0; i < n; i++) {
      const t0 = t + i * (0.28 + Math.random() * 0.06), o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 0.8, t0); o.frequency.linearRampToValueAtTime(base * 1.25, t0 + 0.06); o.frequency.exponentialRampToValueAtTime(base * 0.7, t0 + 0.24);
      f.type = 'bandpass'; f.frequency.value = base * 1.6; f.Q.value = 5;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol * (1 - i * 0.12), t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.connect(f).connect(g).connect(master); o.start(t0); o.stop(t0 + 0.3);
    }
  }
  return {
    get on() { return on; },
    toggle() {
      if (!ctx) init();
      on = !on; if (on) ctx.resume();
      master.gain.setTargetAtTime(on ? 0.8 : 0, ctx.currentTime, 0.25);
      return on;
    },
    // wx: weather; nearCabin 0..1; nearSea 0..1
    update(t, wx, nearCabin, nearSea) {
      if (!ctx || !on) return;
      const now = ctx.currentTime, gust = 0.75 + 0.25 * Math.sin(t * 0.43) * Math.sin(t * 0.19 + 1) + 0.12 * Math.sin(t * 1.7);
      wind.gain.setTargetAtTime((0.03 + wx.wind * 0.42) * gust, now, 0.3); windF.frequency.setTargetAtTime(280 + wx.wind * 520 + 160 * gust, now, 0.4);
      const swell = 0.7 + 0.3 * Math.sin(t * 0.55);
      sea.gain.setTargetAtTime((0.10 + wx.wave * 0.45) * swell * (0.5 + 0.5 * nearSea), now, 0.4); seaF.frequency.setTargetAtTime(320 + wx.wave * 700 * swell, now, 0.5);
      crack.gain.setTargetAtTime(nearCabin * 0.5, now, 0.3);
      if (t > nextPop) { pop(now + 0.01); nextPop = t + 0.03 + Math.pow(Math.random(), 2) * 0.5; }
      if (t > nextGull) { gull(now + 0.05, 0.05 + Math.random() * 0.07); nextGull = t + 5 + Math.random() * 14; }
    },
  };
}
