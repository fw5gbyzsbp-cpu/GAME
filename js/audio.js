'use strict';
/* =========================================================
 *  SES — Web Audio API ile sentezlenmiş efektler (dosya yok)
 * ========================================================= */
const Sfx = (() => {
  let ctx = null, master = null, enabled = true;
  let vacGain = null, vacFilter = null;
  let engGain = null, engOsc = null, engOsc2 = null, engFilter = null;
  let rainGain = null, rainLP = null;
  const last = {};
  let VOL = 0.55, AMB = 0.6, rainLevel = 0, rainInside = false;

  function init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    master = ctx.createGain();
    master.gain.value = enabled ? VOL : 0;
    master.connect(comp).connect(ctx.destination);

    // Sürekli çalan vakum gürültüsü (sesi 0'dan açılıp kapanır)
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    vacFilter = ctx.createBiquadFilter();
    vacFilter.type = 'bandpass'; vacFilter.frequency.value = 800; vacFilter.Q.value = 0.8;
    vacGain = ctx.createGain(); vacGain.gain.value = 0;
    src.connect(vacFilter).connect(vacGain).connect(master);
    src.start();

    // Yağmur: yumuşak "pembe" gürültü (cızırtısız, boğuk ve sakin bir hışırtı)
    const rbuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate), rd = rbuf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < rd.length; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0527;
      rd[i] = (b0 + b1 + b2 + w * 0.1848) * 0.18;
    }
    const rs = ctx.createBufferSource();
    rs.buffer = rbuf; rs.loop = true;
    const rf = ctx.createBiquadFilter(); rf.type = 'highpass'; rf.frequency.value = 250;
    const rl = ctx.createBiquadFilter(); rl.type = 'lowpass'; rl.frequency.value = 2200; rl.Q.value = 0.3;
    rainLP = rl;
    rainGain = ctx.createGain(); rainGain.gain.value = 0;
    rs.connect(rf).connect(rl).connect(rainGain).connect(master);
    rs.start();

    // Motor sesi: iki osilatör + alçak geçiren filtre
    engOsc = ctx.createOscillator(); engOsc.type = 'sawtooth'; engOsc.frequency.value = 40;
    engOsc2 = ctx.createOscillator(); engOsc2.type = 'square'; engOsc2.frequency.value = 20.5;
    engFilter = ctx.createBiquadFilter(); engFilter.type = 'lowpass'; engFilter.frequency.value = 300; engFilter.Q.value = 2;
    engGain = ctx.createGain(); engGain.gain.value = 0;
    const g2 = ctx.createGain(); g2.gain.value = 0.5;
    engOsc.connect(engFilter); engOsc2.connect(g2).connect(engFilter);
    engFilter.connect(engGain).connect(master);
    engOsc.start(); engOsc2.start();
  }

  // Aynı sesin saniyede çok fazla çalmasını engelle
  function throttle(key, ms) {
    const now = performance.now();
    if (last[key] && now - last[key] < ms) return false;
    last[key] = now; return true;
  }

  function tone(freq, dur, type = 'sine', vol = 0.3, freqEnd = null, delay = 0) {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freqEnd) o.frequency.exponentialRampToValueAtTime(freqEnd, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.03);
  }

  function noise(dur, vol, freq, q = 1, type = 'bandpass', delay = 0) {
    if (!ctx || !enabled) return;
    const t = ctx.currentTime + delay;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = ctx.createBufferSource(); s.buffer = buf;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(f).connect(g).connect(master);
    s.start(t);
  }

  const api = {
    init,
    get enabled() { return enabled; },
    setVolume(x) { VOL = 0.55 * x; if (master) master.gain.setTargetAtTime(enabled ? VOL : 0, ctx.currentTime, 0.03); },
    setAmbient(x) { AMB = x; if (rainGain) rainGain.gain.setTargetAtTime(enabled ? rainLevel * (rainInside ? 0.025 : 0.05) * AMB / 0.6 : 0, ctx.currentTime, 0.2); },
    setEnabled(v) {
      enabled = v;
      if (master) master.gain.setTargetAtTime(v ? VOL : 0, ctx.currentTime, 0.03);
    },
    pop(combo = 0) {
      if (!throttle('pop', 28)) return;
      const p = 1 + Math.min(combo, 80) * 0.011;
      tone(380 * p, 0.09, 'sine', 0.22, 950 * p);
      tone(760 * p, 0.05, 'triangle', 0.05);
    },
    metal(combo = 0) {
      if (!throttle('metal', 40)) return;
      const p = 1 + Math.min(combo, 80) * 0.006;
      tone(1750 * p, 0.14, 'triangle', 0.1);
      tone(2630 * p, 0.2, 'sine', 0.07);
      tone(4100 * p, 0.09, 'sine', 0.04);
      noise(0.03, 0.12, 5000, 2, 'highpass');
    },
    glass(combo = 0) {
      if (!throttle('glass', 45)) return;
      const p = 1 + Math.min(combo, 80) * 0.006;
      tone(2300 * p, 0.22, 'sine', 0.1);
      tone(3450 * p, 0.28, 'sine', 0.05, null, 0.015);
    },
    thud() {
      if (!throttle('thud', 50)) return;
      tone(170, 0.14, 'sine', 0.35, 60);
      noise(0.08, 0.2, 500, 1, 'lowpass');
    },
    rare() {
      if (!throttle('rare', 90)) return;
      [880, 1109, 1319, 1760, 2217].forEach((f, i) => tone(f, 0.22, 'triangle', 0.11, null, i * 0.045));
      tone(3520, 0.5, 'sine', 0.04, null, 0.22);
    },
    coin(step = 0) {
      if (!throttle('coin', 45)) return;
      const f = 1400 * Math.pow(1.04, Math.min(step, 30));
      tone(f, 0.08, 'square', 0.03);
      tone(f * 1.5, 0.12, 'sine', 0.07);
    },
    ching() {
      if (!throttle('ching', 120)) return;
      tone(1975, 0.3, 'square', 0.035);
      tone(2637, 0.55, 'sine', 0.14, null, 0.07);
      tone(3951, 0.45, 'sine', 0.06, null, 0.07);
      noise(0.05, 0.08, 7000, 1, 'highpass', 0.07);
    },
    upgrade() {
      if (!throttle('upgrade', 60)) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.18, 'triangle', 0.13, null, i * 0.055));
      tone(1568, 0.35, 'sine', 0.06, null, 0.22);
    },
    combo(m) {
      const base = { 2: 660, 3: 784, 5: 988 }[m] || 660;
      tone(base, 0.12, 'sawtooth', 0.05);
      tone(base * 1.5, 0.2, 'triangle', 0.12, null, 0.06);
      tone(base * 2, 0.3, 'sine', 0.1, null, 0.12);
    },
    error() {
      if (!throttle('error', 250)) return;
      tone(200, 0.16, 'square', 0.06, 130);
    },
    whoosh() {
      noise(0.5, 0.25, 600, 0.7, 'bandpass');
      tone(200, 0.45, 'sine', 0.08, 900);
    },
    drone() {
      if (!throttle('drone', 70)) return;
      tone(900, 0.05, 'sine', 0.05, 1500);
    },
    click() { tone(1200, 0.04, 'sine', 0.06, 800); },
    jump() { tone(300, 0.16, 'triangle', 0.07, 620); },
    land() { tone(140, 0.07, 'sine', 0.06, 90); },
    vacuum(level, tier) {
      if (!vacGain) return;
      const t = ctx.currentTime;
      const g = enabled ? level * (tier >= 2 ? 0.16 : 0.07) : 0;
      vacGain.gain.setTargetAtTime(g, t, 0.06);
      vacFilter.frequency.setTargetAtTime(tier >= 2 ? 650 + level * 1500 : 350 + level * 500, t, 0.08);
    },
    engine(on, ratio, throttle) {
      if (!engGain) return;
      const t = ctx.currentTime;
      const f = 38 + ratio * 85 + Math.abs(throttle) * 8;
      engOsc.frequency.setTargetAtTime(f, t, 0.08);
      engOsc2.frequency.setTargetAtTime(f * 0.505, t, 0.08);
      engFilter.frequency.setTargetAtTime(250 + ratio * 700 + Math.abs(throttle) * 200, t, 0.1);
      engGain.gain.setTargetAtTime(enabled && on ? 0.05 + ratio * 0.06 : 0, t, 0.1);
    },
    skid() { noise(0.28, 0.1, 1700, 4, 'bandpass'); },
    horn(kind = 'classic') {
      if (!throttle('horn', 300)) return;
      switch (kind) {
        case 'train':
          [277, 349, 415].forEach(f => tone(f, 0.9, 'sawtooth', 0.035));
          break;
        case 'tune':
          [523, 659, 784, 659, 523, 784].forEach((f, i) => tone(f, 0.11, 'square', 0.05, null, i * 0.1));
          break;
        case 'duck':
          for (let i = 0; i < 2; i++) { tone(760, 0.13, 'sawtooth', 0.07, 380, i * 0.18); noise(0.1, 0.06, 1200, 3, 'bandpass', i * 0.18); }
          break;
        case 'air':
          [233, 294, 349, 466].forEach(f => tone(f, 1.0, 'sawtooth', 0.045));
          break;
        default:
          tone(370, 0.42, 'square', 0.06);
          tone(466, 0.42, 'square', 0.05);
          tone(185, 0.42, 'sawtooth', 0.03);
      }
    },
    carHorn() {
      if (!throttle('carHorn', 400)) return;
      tone(520, 0.12, 'square', 0.04);
      tone(520, 0.14, 'square', 0.04, null, 0.16);
    },
    crash() {
      noise(0.45, 0.35, 300, 0.8, 'lowpass');
      tone(140, 0.3, 'sine', 0.3, 50);
      noise(0.2, 0.15, 3000, 2, 'bandpass', 0.05);
      tone(1900, 0.25, 'triangle', 0.05, null, 0.08);
    },
    boost() {
      if (!throttle('boost', 300)) return;
      tone(220, 0.5, 'sawtooth', 0.06, 1300);
      noise(0.5, 0.12, 2000, 0.8, 'bandpass');
    },
    fanfare() {
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, 'square', 0.05, null, i * 0.09));
      [1047, 1319, 1568].forEach(f => tone(f, 0.6, 'triangle', 0.07, null, 0.38));
    },
    rain(level) {
      if (!rainGain) return;
      const inside = typeof Home !== 'undefined' && Home.inside;
      rainLevel = level; rainInside = inside;
      rainGain.gain.setTargetAtTime(enabled ? level * (inside ? 0.025 : 0.05) * AMB / 0.6 : 0, ctx.currentTime, 0.6);
      rainLP.frequency.setTargetAtTime(inside ? 700 : 2200, ctx.currentTime, 0.4); // içeride çatıdan boğuk gelir
    },
    thunder(delay = 0.4) {
      noise(0.25, 0.35, 2500, 0.6, 'bandpass', delay);
      noise(2.6, 0.55, 140, 0.7, 'lowpass', delay + 0.05);
      tone(55, 1.8, 'sine', 0.25, 35, delay + 0.05);
    },
    door() {
      noise(0.12, 0.25, 900, 1.2, 'bandpass');
      tone(140, 0.18, 'sine', 0.2, 90, 0.05);
      noise(0.08, 0.2, 300, 1, 'lowpass', 0.22);
    },
    sleep() {
      [523, 440, 392, 330].forEach((f, i) => tone(f, 0.6, 'sine', 0.08, null, i * 0.35));
    },
    coffee() {
      noise(0.6, 0.12, 1800, 2, 'bandpass');
      tone(880, 0.15, 'sine', 0.06, 660, 0.6);
    },
    achievement() {
      [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.2, 'triangle', 0.12, null, i * 0.07));
      [1568, 1976, 2349].forEach(f => tone(f, 0.8, 'sine', 0.06, null, 0.3));
      noise(0.4, 0.06, 8000, 1, 'highpass', 0.3);
    },
    play(kind, combo) {
      switch (kind) {
        case 'metal': return api.metal(combo);
        case 'glass': return api.glass(combo);
        case 'thud': return api.thud();
        case 'rare': return api.rare();
        default: return api.pop(combo);
      }
    },
  };
  return api;
})();
