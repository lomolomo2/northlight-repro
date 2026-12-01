// Northlight — procedural sound: wind, sea, waves washing the floe, stove crackle, gull calls, ice creaks.
// Browsers only allow sound after a gesture, so the page calls start() from the first tap, click or key press.
export function makeAudio() {
  let ctx = null, master, meter, on = false, timer = 0;
  let wind, windF, howl, howlF, sea, seaF, hiss, crack, white, brown;
  const next = { pop: 0, gull: 3, wash: 0.5, creak: 6 };
  const rnd = (a, b) => a + Math.random() * (b - a);

  // 2-channel noise so the bed is wide; the brown one is de-stepped so the loop point does not click
  function noiseBuf(isBrown) {
    const n = ctx.sampleRate * 5 | 0, b = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch); let last = 0;
      for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (isBrown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; }
      if (isBrown) { const step = d[n - 1] - d[0]; for (let i = 0; i < n; i++) d[i] -= step * i / n; }
    }
    return b;
  }
  function bed(buf, type, freq, q, rate = 1) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = rate;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(f).connect(g).connect(master); s.start(0, Math.random() * 4);
    return [g, f];
  }
  function init() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0;
    // gentle glue, then a fast limiter so storms and gull calls never clip
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -20; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.3;
    const limit = ctx.createDynamicsCompressor(); limit.threshold.value = -6; limit.knee.value = 0; limit.ratio.value = 20; limit.attack.value = 0.002; limit.release.value = 0.12;
    const trim = ctx.createGain(); trim.gain.value = 0.9;
    meter = ctx.createAnalyser(); meter.fftSize = 2048;
    master.connect(comp).connect(limit).connect(trim).connect(meter).connect(ctx.destination);
    white = noiseBuf(false); brown = noiseBuf(true);
    [wind, windF] = bed(white, 'bandpass', 420, 0.9);      // body of the wind
    [howl, howlF] = bed(white, 'bandpass', 900, 9, 0.83);  // whistle round the cabin, storms only
    [sea, seaF] = bed(brown, 'lowpass', 500, 0.4);         // open-water rumble
    [hiss] = bed(white, 'highpass', 2600, 0.5, 1.21);      // foam and blown snow
    crack = ctx.createGain(); crack.gain.value = 0; crack.connect(master);
  }
  const pan = v => { if (!ctx.createStereoPanner) return ctx.createGain(); const p = ctx.createStereoPanner(); p.pan.value = v; return p; };
  // one short filtered noise burst with an attack/decay envelope
  function burst(dest, buf, type, freq, q, vol, att, dec, t, where = 0) {
    const s = ctx.createBufferSource(); s.buffer = buf; const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + att); g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
    s.connect(f).connect(g).connect(pan(where)).connect(dest); s.start(t, Math.random() * 3, att + dec + 0.05);
    return f;
  }
  function gull(t, vol) {
    const n = 2 + (Math.random() * 4 | 0), base = rnd(1500, 2000), p = pan(rnd(-0.7, 0.7)); p.connect(master);
    for (let i = 0; i < n; i++) {
      const t0 = t + i * rnd(0.28, 0.34), o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.setValueAtTime(base * 0.8, t0); o.frequency.linearRampToValueAtTime(base * 1.25, t0 + 0.06); o.frequency.exponentialRampToValueAtTime(base * 0.7, t0 + 0.24);
      f.type = 'bandpass'; f.frequency.value = base * 1.6; f.Q.value = 5;
      g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol * (1 - i * 0.12), t0 + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.connect(f).connect(g).connect(p); o.start(t0); o.stop(t0 + 0.3);
    }
  }
  function creak(t, vol) { // the floe groaning: a low, slowly bending tone
    const o = ctx.createOscillator(), g = ctx.createGain(), f0 = rnd(55, 110), d = rnd(0.5, 1.3);
    o.type = 'triangle'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * rnd(0.6, 1.5), t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.08); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(pan(rnd(-0.5, 0.5))).connect(master); o.start(t); o.stop(t + d + 0.05);
    burst(master, white, 'bandpass', rnd(900, 2200), 3, vol * 0.7, 0.004, 0.09, t);
  }
  // must run inside a user-gesture handler: creates/resumes the context (this is what unlocks iOS Safari)
  function start() {
    if (!ctx) init();
    if (ctx.state !== 'running') {
      const r = ctx.resume(); if (r && r.catch) r.catch(() => {});
      const s = ctx.createBufferSource(); s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate); s.connect(ctx.destination); s.start(0); // old-iOS unlock
    }
    clearTimeout(timer); on = true;
    const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(1, t, 0.5);
  }
  function stop() {
    if (!ctx) return;
    on = false; const t = ctx.currentTime; master.gain.cancelScheduledValues(t); master.gain.setTargetAtTime(0, t, 0.1);
    clearTimeout(timer); timer = setTimeout(() => { if (!on) ctx.suspend(); }, 700);
  }
  return {
    get on() { return on; },
    get running() { return !!ctx && ctx.state === 'running'; },
    get ctx() { return ctx; }, get meter() { return meter; }, // read-only, for level checks
    start, stop,
    toggle() { on ? stop() : start(); return on; },
    // wx: weather; nearCabin 0..1; nearSea 0..1
    update(t, wx, nearCabin, nearSea) {
      if (!ctx || !on || ctx.state !== 'running') return;
      const now = ctx.currentTime, set = (p, v, lag = 0.3) => p.setTargetAtTime(v, now, lag);
      const gust = 0.75 + 0.25 * Math.sin(t * 0.43) * Math.sin(t * 0.19 + 1) + 0.12 * Math.sin(t * 1.7), w = wx.wind, wave = wx.wave;
      set(wind.gain, (0.10 + w * 0.9) * gust); set(windF.frequency, 300 + w * 420 + 170 * gust, 0.4);
      set(howl.gain, Math.max(0, w - 0.35) * 0.55 * gust * gust); set(howlF.frequency, 640 + 420 * gust + 120 * Math.sin(t * 0.9), 0.5);
      const swell = 0.72 + 0.28 * Math.sin(t * 0.55);
      set(sea.gain, (0.10 + wave * 0.42) * swell * (0.55 + 0.45 * nearSea), 0.4); set(seaF.frequency, 300 + wave * 520 * swell, 0.5);
      set(hiss.gain, (0.004 + wave * 0.02 + wx.snow * w * 0.03) * gust);
      set(crack.gain, nearCabin * 0.9);
      if (t > next.pop) { burst(crack, white, 'bandpass', rnd(1500, 5500), 2, rnd(0.15, 0.75), 0.002, rnd(0.02, 0.07), now + 0.01, rnd(-0.3, 0.3)); next.pop = t + 0.03 + Math.pow(Math.random(), 2) * 0.5; }
      if (t > next.wash) { // a wave breaking along the floe edge
        const v = (0.07 + wave * 0.5) * (0.5 + 0.5 * nearSea) * rnd(0.6, 1), f = burst(master, white, 'bandpass', rnd(500, 900), 0.7, v, rnd(0.5, 1.1), rnd(1.6, 2.8), now + 0.02, rnd(-0.8, 0.8));
        f.frequency.exponentialRampToValueAtTime(rnd(1600, 2600), now + 2.2);
        next.wash = t + rnd(2.2, 5.5) / (0.7 + wave);
      }
      if (t > next.gull) { gull(now + 0.05, rnd(0.10, 0.2) * (1 - 0.6 * w)); next.gull = t + rnd(5, 16) * (1 + w); }
      if (t > next.creak) { if (Math.random() < 0.25 + wx.crack * 0.75) creak(now + 0.05, rnd(0.08, 0.2) * (0.5 + wx.crack)); next.creak = t + rnd(4, 13) / (0.5 + wx.crack); }
    },
  };
}
