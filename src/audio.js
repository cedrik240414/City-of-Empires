// Prozedurale Audio-Engine (WebAudio) – alle Sounds werden synthetisch erzeugt
import { G } from './state.js';
import { clamp, rand } from './util.js';

export class Audio {
  constructor() { this.ready = false; this.volume = 0.8; }
  init() {
    if (this.ready) return;
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    this.master = ctx.createGain(); this.master.gain.value = this.volume;
    this.comp = ctx.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 5;
    this.master.connect(this.comp).connect(ctx.destination);
    // Hall
    this.reverb = ctx.createConvolver(); this.reverb.buffer = this.impulse(2.4, 2.5);
    this.revGain = ctx.createGain(); this.revGain.gain.value = 0.35; this.reverb.connect(this.revGain).connect(this.master);
    // Rauschpuffer
    const len = ctx.sampleRate * 2; const nb = ctx.createBuffer(1, len, ctx.sampleRate); const d = nb.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noise = nb;
    // Braunes Rauschen für Wind/Stadt
    const bb = ctx.createBuffer(1, len, ctx.sampleRate); const bd = bb.getChannelData(0); let last = 0;
    for (let i = 0; i < len; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; bd[i] = last * 3.5; }
    this.brown = bb;
    this.setupLoops();
    this.ready = true;
  }
  impulse(sec, decay) {
    const ctx = this.ctx; const len = ctx.sampleRate * sec; const b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay) * (i < ctx.sampleRate * 0.01 ? i / (ctx.sampleRate * 0.01) : 1); }
    return b;
  }
  // Positionsabhängige Ausgabe (Lautstärke + Stereo)
  out(pos, vol = 1, maxDist = 250) {
    const ctx = this.ctx; const g = ctx.createGain(); const p = ctx.createStereoPanner();
    let v = vol, pan = 0;
    if (pos && G.camera) {
      const cam = G.camera; const dx = pos.x - cam.position.x, dy = pos.y - cam.position.y, dz = pos.z - cam.position.z;
      const dist = Math.hypot(dx, dy, dz); v = vol * clamp(1 / (1 + dist * dist / 180) , 0, 1) * clamp(1 - dist / maxDist, 0, 1);
      const yaw = G.camYaw || 0; const rx = -Math.cos(yaw), rz = Math.sin(yaw); // rechts-Vektor der Kamera
      pan = clamp((dx * rx + dz * rz) / Math.max(dist, 1), -1, 1) * 0.8;
    }
    g.gain.value = v; p.pan.value = pan; g.connect(p); p.connect(this.master);
    const send = this.ctx.createGain(); send.gain.value = Math.min(1, v * 1.5 + (pos ? 0.15 : 0)); g.connect(send); send.connect(this.reverb);
    return { node: g, vol: v };
  }
  noiseSrc(rate = 1) { const s = this.ctx.createBufferSource(); s.buffer = this.noise; s.playbackRate.value = rate; s.loop = true; return s; }
  env(gainNode, t, a, peak, dec) { const g = gainNode.gain; g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(peak, t + a); g.exponentialRampToValueAtTime(0.0001, t + a + dec); }

  shot(type, pos) {
    if (!this.ready) return;
    const P = {
      pistol: { f: 1800, q: 0.8, dec: 0.18, thump: 120, vol: 0.9, crack: 1 },
      smg: { f: 2200, q: 0.9, dec: 0.12, thump: 140, vol: 0.75, crack: 0.8 },
      rifle: { f: 1400, q: 0.7, dec: 0.28, thump: 90, vol: 1.1, crack: 1.3 },
      shotgun: { f: 900, q: 0.6, dec: 0.45, thump: 65, vol: 1.3, crack: 1 },
      sniper: { f: 1100, q: 0.6, dec: 0.7, thump: 55, vol: 1.5, crack: 1.6 },
      rpg: { f: 600, q: 0.5, dec: 0.9, thump: 50, vol: 1.1, crack: 0.3 },
      tank: { f: 300, q: 0.5, dec: 1.4, thump: 35, vol: 1.8, crack: 0.5 },
    }[type] || { f: 1500, q: 0.7, dec: 0.2, thump: 100, vol: 1, crack: 1 };
    const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, P.vol, 600); if (o.vol < 0.001) return;
    const n = this.noiseSrc(rand(0.9, 1.1)); const bp = ctx.createBiquadFilter(); bp.type = 'lowpass'; bp.frequency.setValueAtTime(P.f * 4, t); bp.frequency.exponentialRampToValueAtTime(P.f * 0.4, t + P.dec);
    const ng = ctx.createGain(); this.env(ng, t, 0.002, 1.0, P.dec); n.connect(bp).connect(ng).connect(o.node); n.start(t); n.stop(t + P.dec + 0.1);
    // Knall
    const c = this.noiseSrc(2); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500; const cg = ctx.createGain(); this.env(cg, t, 0.001, 0.8 * P.crack, 0.03); c.connect(hp).connect(cg).connect(o.node); c.start(t); c.stop(t + 0.06);
    // Tiefer Druck
    const os = ctx.createOscillator(); os.type = 'sine'; os.frequency.setValueAtTime(P.thump * 2, t); os.frequency.exponentialRampToValueAtTime(P.thump * 0.5, t + P.dec * 0.6);
    const og = ctx.createGain(); this.env(og, t, 0.002, 1.2, P.dec * 0.7); os.connect(og).connect(o.node); os.start(t); os.stop(t + P.dec);
  }
  explosion(pos) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 2.2, 1200);
    const n = this.noiseSrc(0.6); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(3000, t); lp.frequency.exponentialRampToValueAtTime(150, t + 1.8);
    const g = ctx.createGain(); this.env(g, t, 0.005, 1.5, 2.2); n.connect(lp).connect(g).connect(o.node); n.start(t); n.stop(t + 2.4);
    const os = ctx.createOscillator(); os.frequency.setValueAtTime(90, t); os.frequency.exponentialRampToValueAtTime(25, t + 1.2); const og = ctx.createGain(); this.env(og, t, 0.005, 2, 1.3); os.connect(og).connect(o.node); os.start(t); os.stop(t + 1.4);
    // Nachrieseln (Trümmer)
    for (let i = 0; i < 6; i++) setTimeout(() => this.clink(pos, 0.3), 400 + Math.random() * 1200);
  }
  crash(pos, impact = 10) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, clamp(impact / 20, 0.2, 1.4));
    const n = this.noiseSrc(0.8); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    const g = ctx.createGain(); this.env(g, t, 0.003, 1, 0.35); n.connect(bp).connect(g).connect(o.node); n.start(t); n.stop(t + 0.5);
    for (let i = 0; i < 4; i++) { const os = ctx.createOscillator(); os.type = 'square'; os.frequency.value = rand(300, 1600); const og = ctx.createGain(); this.env(og, t + i * 0.03, 0.002, 0.08, rand(0.1, 0.4)); os.connect(og).connect(o.node); os.start(t + i * 0.03); os.stop(t + 0.6); }
  }
  ricochet(pos, metal = false) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.35);
    const os = ctx.createOscillator(); os.type = 'sine'; const f = metal ? rand(2500, 4000) : rand(1800, 3200); os.frequency.setValueAtTime(f, t); os.frequency.exponentialRampToValueAtTime(f * 0.5, t + 0.25);
    const g = ctx.createGain(); this.env(g, t, 0.002, 0.3, 0.25); os.connect(g).connect(o.node); os.start(t); os.stop(t + 0.3);
  }
  whiz(pos) {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, 0.25);
    const n = this.noiseSrc(1.5); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(5000, t); bp.frequency.exponentialRampToValueAtTime(1500, t + 0.15); bp.Q.value = 3;
    const g = ctx.createGain(); this.env(g, t, 0.02, 0.8, 0.12); n.connect(bp).connect(g).connect(o.node); n.start(t); n.stop(t + 0.2);
  }
  click(vol = 0.2) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, vol); const os = ctx.createOscillator(); os.type = 'square'; os.frequency.value = 2200; const g = ctx.createGain(); this.env(g, t, 0.001, 0.4, 0.03); os.connect(g).connect(o.node); os.start(t); os.stop(t + 0.05); }
  reload(dur) { if (!this.ready) return; this.click(0.25); setTimeout(() => this.click(0.3), dur * 400); setTimeout(() => { this.click(0.35); setTimeout(() => this.click(0.3), 90); }, dur * 850); }
  casing(pos) { if (!this.ready || Math.random() < 0.5) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.12, 30); const os = ctx.createOscillator(); os.frequency.value = rand(3500, 6000); const g = ctx.createGain(); this.env(g, t, 0.001, 0.5, 0.08); os.connect(g).connect(o.node); os.start(t); os.stop(t + 0.1); }
  clink(pos, vol = 0.3) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, vol, 100); const os = ctx.createOscillator(); os.type = 'triangle'; os.frequency.value = rand(600, 2000); const g = ctx.createGain(); this.env(g, t, 0.001, 0.4, 0.15); os.connect(g).connect(o.node); os.start(t); os.stop(t + 0.2); }
  footstep(pos, run, surface = 'hard') {
    if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, run ? 0.16 : 0.09, 40);
    const n = this.noiseSrc(rand(0.7, 1.1)); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = surface === 'sand' ? 500 : surface === 'grass' ? 800 : rand(1000, 1600); bp.Q.value = 1.2;
    const g = ctx.createGain(); this.env(g, t, 0.003, 1, surface === 'hard' ? 0.06 : 0.12); n.connect(bp).connect(g).connect(o.node); n.start(t); n.stop(t + 0.15);
  }
  punch(pos) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.6); const n = this.noiseSrc(0.5); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 600; const g = ctx.createGain(); this.env(g, t, 0.002, 1, 0.1); n.connect(lp).connect(g).connect(o.node); n.start(t); n.stop(t + 0.15); }
  impactFlesh(pos) { this.punch(pos); }
  hurt() { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, 0.3); const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(180, t); os.frequency.exponentialRampToValueAtTime(110, t + 0.2); const lp = ctx.createBiquadFilter(); lp.frequency.value = 900; const g = ctx.createGain(); this.env(g, t, 0.01, 0.5, 0.2); os.connect(lp).connect(g).connect(o.node); os.start(t); os.stop(t + 0.3); }
  death(pos, female) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.4, 80); const os = ctx.createOscillator(); os.type = 'sawtooth'; const f = female ? 320 : 170; os.frequency.setValueAtTime(f, t); os.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.6); const lp = ctx.createBiquadFilter(); lp.frequency.value = 1100; lp.Q.value = 4; const g = ctx.createGain(); this.env(g, t, 0.02, 0.6, 0.6); os.connect(lp).connect(g).connect(o.node); os.start(t); os.stop(t + 0.7); }
  scream(pos) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.25, 70); const os = ctx.createOscillator(); os.type = 'sawtooth'; const f = rand(380, 520); os.frequency.setValueAtTime(f, t); os.frequency.linearRampToValueAtTime(f * 1.2, t + 0.3); os.frequency.linearRampToValueAtTime(f * 0.9, t + 0.8); const lfo = ctx.createOscillator(); lfo.frequency.value = 6; const lg = ctx.createGain(); lg.gain.value = 20; lfo.connect(lg).connect(os.frequency); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1500; bp.Q.value = 2; const g = ctx.createGain(); this.env(g, t, 0.05, 0.5, 0.8); os.connect(bp).connect(g).connect(o.node); os.start(t); lfo.start(t); os.stop(t + 0.9); lfo.stop(t + 0.9); }
  pickup() { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, 0.25); for (let i = 0; i < 2; i++) { const os = ctx.createOscillator(); os.type = 'sine'; os.frequency.value = [880, 1320][i]; const g = ctx.createGain(); this.env(g, t + i * 0.08, 0.005, 0.5, 0.15); os.connect(g).connect(o.node); os.start(t + i * 0.08); os.stop(t + 0.3); } }
  cash() { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, 0.25); for (let i = 0; i < 3; i++) { const os = ctx.createOscillator(); os.type = 'triangle'; os.frequency.value = [1046, 1318, 1568][i]; const g = ctx.createGain(); this.env(g, t + i * 0.06, 0.005, 0.5, 0.2); os.connect(g).connect(o.node); os.start(t + i * 0.06); os.stop(t + 0.5); } }
  mission() { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(null, 0.35); [523, 659, 784, 1046].forEach((f, i) => { const os = ctx.createOscillator(); os.type = 'triangle'; os.frequency.value = f; const g = ctx.createGain(); this.env(g, t + i * 0.12, 0.01, 0.5, 0.5); os.connect(g).connect(o.node); os.start(t + i * 0.12); os.stop(t + i * 0.12 + 0.7); }); }
  horn(pos) { if (!this.ready) return; const ctx = this.ctx, t = ctx.currentTime; const o = this.out(pos, 0.35, 120); for (const f of [400, 500]) { const os = ctx.createOscillator(); os.type = 'square'; os.frequency.value = f; const lp = ctx.createBiquadFilter(); lp.frequency.value = 1500; const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.25, t + 0.02); g.gain.setValueAtTime(0.25, t + 0.4); g.gain.linearRampToValueAtTime(0.0001, t + 0.45); os.connect(lp).connect(g).connect(o.node); os.start(t); os.stop(t + 0.5); } }

  // Dauerhafte Schleifen: Motor, Sirene, Rotor, Stadt
  setupLoops() {
    const ctx = this.ctx;
    // Motor: zwei Sägezähne + Rauschen
    this.eng = { g: ctx.createGain(), o1: ctx.createOscillator(), o2: ctx.createOscillator(), lp: ctx.createBiquadFilter(), n: this.noiseSrc(0.5), ng: ctx.createGain() };
    const e = this.eng; e.o1.type = 'sawtooth'; e.o2.type = 'square'; e.lp.type = 'lowpass'; e.lp.frequency.value = 600; e.lp.Q.value = 2;
    e.g.gain.value = 0; e.ng.gain.value = 0.15;
    e.o1.connect(e.lp); e.o2.connect(e.lp); e.n.connect(e.ng).connect(e.lp); e.lp.connect(e.g).connect(this.master);
    e.o1.start(); e.o2.start(); e.n.start();
    // Reifenquietschen
    this.skid = { n: this.noiseSrc(1), bp: ctx.createBiquadFilter(), g: ctx.createGain() };
    this.skid.bp.type = 'bandpass'; this.skid.bp.frequency.value = 2200; this.skid.bp.Q.value = 8; this.skid.g.gain.value = 0;
    this.skid.n.connect(this.skid.bp).connect(this.skid.g).connect(this.master); this.skid.n.start();
    // Sirene
    this.sir = { o: ctx.createOscillator(), g: ctx.createGain(), lp: ctx.createBiquadFilter() };
    this.sir.o.type = 'sawtooth'; this.sir.lp.frequency.value = 1800; this.sir.g.gain.value = 0; this.sir.o.connect(this.sir.lp).connect(this.sir.g).connect(this.master); this.sir.o.start();
    // Rotor
    this.rot = { n: this.noiseSrc(0.4), lp: ctx.createBiquadFilter(), g: ctx.createGain(), am: ctx.createGain(), lfo: ctx.createOscillator(), lg: ctx.createGain() };
    const r = this.rot; r.lp.type = 'lowpass'; r.lp.frequency.value = 400; r.g.gain.value = 0; r.am.gain.value = 0.5; r.lfo.frequency.value = 18; r.lg.gain.value = 0.5;
    r.lfo.connect(r.lg).connect(r.am.gain); r.n.connect(r.lp).connect(r.am).connect(r.g).connect(this.master); r.n.start(); r.lfo.start();
    // Stadt-Atmosphäre / Wind
    const amb = ctx.createBufferSource(); amb.buffer = this.brown; amb.loop = true; const al = ctx.createBiquadFilter(); al.type = 'lowpass'; al.frequency.value = 500; this.ambG = ctx.createGain(); this.ambG.gain.value = 0.12; amb.connect(al).connect(this.ambG).connect(this.master); amb.start();
    // Meeresrauschen
    const sea = this.noiseSrc(0.3); const sl = ctx.createBiquadFilter(); sl.type = 'lowpass'; sl.frequency.value = 700; this.seaG = ctx.createGain(); this.seaG.gain.value = 0; sea.connect(sl).connect(this.seaG).connect(this.master); sea.start();
  }
  update(dt) {
    if (!this.ready) return;
    const t = this.ctx.currentTime; const P = G.player; const v = P?.vehicle;
    const e = this.eng;
    if (v && !v.destroyed && v.kind !== 'heli') {
      const rpm = v.rpm || 0; const base = v.kind === 'tank' ? 30 : v.type === 'sports' ? 55 : 40;
      const f = base + rpm * (v.kind === 'tank' ? 60 : v.type === 'sports' ? 230 : 160);
      e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
      e.lp.frequency.setTargetAtTime(300 + rpm * 1400 + Math.abs(v.throttle) * 400, t, 0.05);
      e.g.gain.setTargetAtTime(0.09 + rpm * 0.08 + Math.abs(v.throttle) * 0.05, t, 0.1);
      this.skid.g.gain.setTargetAtTime(clamp(v.skid || 0, 0, 1) * 0.12 * clamp(Math.abs(v.speed) / 10, 0, 1), t, 0.05);
    } else { e.g.gain.setTargetAtTime(0, t, 0.2); this.skid.g.gain.setTargetAtTime(0, t, 0.1); }
    // Rotor: eigener oder naher Hubschrauber
    let rotV = 0;
    for (const h of G.vehicles) if (h.kind === 'heli' && h.engine > 0.05) { const d = h.pos.distanceTo(G.camera.position); rotV = Math.max(rotV, h.engine * clamp(1 - d / 300, 0, 1) * (h === v ? 0.9 : 0.6)); this.rot.lfo.frequency.setTargetAtTime(6 + h.engine * 12, t, 0.2); }
    this.rot.g.gain.setTargetAtTime(rotV * 0.8, t, 0.2);
    // Sirene: nächster Streifenwagen mit Sirene
    let sv = 0; for (const c of G.vehicles) if (c.siren && !c.destroyed) { const d = c.pos.distanceTo(G.camera.position); sv = Math.max(sv, clamp(1 - d / 220, 0, 1)); }
    const ph = (t * 0.55) % 1; this.sir.o.frequency.setTargetAtTime(ph < 0.5 ? 700 + ph * 1000 : 1200 - (ph - 0.5) * 1000, t, 0.05);
    this.sir.g.gain.setTargetAtTime(sv * sv * 0.07, t, 0.1);
    // Meer
    const cx = G.camera.position.x; this.seaG.gain.setTargetAtTime(clamp((cx - 300) / 150, 0, 1) * (0.05 + Math.sin(t * 0.4) * 0.02), t, 0.3);
    this.ambG.gain.setTargetAtTime(0.06 + clamp(G.camera.position.y / 200, 0, 0.15), t, 0.5);
  }
  setVolume(v) { this.volume = v; if (this.master) this.master.gain.value = v; }
}
