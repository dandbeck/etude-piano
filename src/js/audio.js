// Small WebAudio piano-like synth + metronome click.
const Synth = (() => {
  let ctx = null, master = null, comp = null;
  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18; comp.ratio.value = 4;
      master = ctx.createGain(); master.gain.value = 0.8;
      master.connect(comp); comp.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
    loadSamples();
    return ctx;
  }
  const freq = m => 440 * Math.pow(2, (m - 69) / 12);
  // ---- recorded piano (Salamander Grand, see samples.js) ----
  const buffers = new Map(); let loading = null;
  function loadSamples() {
    if (loading || !ctx || !window.PIANO_SAMPLES) return loading;
    loading = Promise.all(Object.entries(window.PIANO_SAMPLES).map(async ([m, b64]) => {
      const bin = atob(b64); const u = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      try { buffers.set(+m, await ctx.decodeAudioData(u.buffer)); } catch (e) { /* skip bad sample */ }
    }));
    return loading;
  }
  function nearest(m) {
    let best = null, bd = 1e9;
    for (const k of buffers.keys()) { const d = Math.abs(k - m); if (d < bd) { bd = d; best = k; } }
    return best;
  }
  // returns a handle with stop(when) so held keys can ring until released
  function sampled(midi, dur, vel, when) {
    const c = ctx; const k = nearest(midi); if (k == null) return null;
    const t = Math.max(c.currentTime, when || c.currentTime);
    const src = c.createBufferSource(); src.buffer = buffers.get(k);
    src.playbackRate.value = Math.pow(2, (midi - k) / 12);
    const g = c.createGain();
    const v = Math.pow(Math.max(0.05, Math.min(1, vel)), 1.4) * 0.9;
    g.gain.setValueAtTime(v, t);
    const lp = c.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.value = 1800 + 9000 * vel; // softer notes sound darker, like a real piano
    src.connect(lp); lp.connect(g); g.connect(master);
    src.start(t);
    const stop = (at) => {
      const s0 = Math.max(c.currentTime, at || c.currentTime);
      g.gain.cancelScheduledValues(s0); g.gain.setValueAtTime(g.gain.value || v, s0);
      g.gain.setTargetAtTime(0.0001, s0, 0.09);
      try { src.stop(s0 + 0.6); } catch (e) { /* already stopped */ }
    };
    if (dur != null) stop(t + Math.max(0.15, dur));
    return { stop };
  }
  // Play one note. dur in seconds (sustain length); when = ctx time (optional).
  function note(midi, dur = 0.6, vel = 0.7, when = 0) {
    const c = ensure(); if (!c) return null;
    if (buffers.size) return sampled(midi, dur, vel, when);
    const t = Math.max(c.currentTime, when || c.currentTime);
    const f = freq(midi);
    const g = c.createGain();
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(12000, f * 7 + 800), t);
    lp.frequency.exponentialRampToValueAtTime(Math.min(8000, f * 2.5 + 300), t + 0.8);
    const amp = 0.22 * vel * (midi < 48 ? 1.25 : midi > 84 ? 0.75 : 1);
    const decay = Math.max(0.5, 3.2 - (midi - 36) * 0.035);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(amp, t + 0.006);
    g.gain.exponentialRampToValueAtTime(amp * 0.45, t + 0.12);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.25, Math.min(dur + 0.25, decay)));
    const stop = t + Math.max(0.3, Math.min(dur + 0.3, decay + 0.05));
    const partials = [[1, 1, 'triangle'], [2, 0.35, 'sine'], [3, 0.12, 'sine'], [1.002, 0.5, 'sine']];
    for (const [mul, lvl, type] of partials) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const og = c.createGain(); og.gain.value = lvl;
      o.connect(og); og.connect(lp); o.start(t); o.stop(stop);
    }
    lp.connect(g); g.connect(master);
    return { stop() {} };
  }
  // key held down: rings until the returned handle is stopped
  function noteOn(midi, vel = 0.7) {
    const c = ensure(); if (!c) return null;
    if (buffers.size) return sampled(midi, null, vel, 0);
    return note(midi, 0.8, vel);
  }
  function click(accent, when = 0) {
    const c = ensure(); if (!c) return;
    const t = Math.max(c.currentTime, when || c.currentTime);
    const o = c.createOscillator(), g = c.createGain();
    o.frequency.value = accent ? 1600 : 1100;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(accent ? 0.25 : 0.15, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + 0.06);
  }
  return { ensure, note, noteOn, ready: () => buffers.size > 0, click, now: () => (ctx ? ctx.currentTime : 0) };
})();
