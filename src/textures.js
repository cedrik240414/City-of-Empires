// Prozedural erzeugte Texturen (Canvas) – keine externen Assets nötig
import * as THREE from 'three';
import { mulberry32 } from './util.js';

const cache = new Map();
let maxAniso = 8;
export function setMaxAnisotropy(a) { maxAniso = a; }

function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function tex(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = maxAniso;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

function noise(ctx, w, h, amount, seed = 1, alpha = 1) {
  const r = mulberry32(seed);
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
    d[i] += n; d[i + 1] += n; d[i + 2] += n; d[i + 3] = d[i + 3] * alpha;
  }
  ctx.putImageData(img, 0, 0);
}
function blotches(ctx, w, h, count, color, rmin, rmax, seed = 2, alpha = 0.08) {
  const r = mulberry32(seed);
  for (let i = 0; i < count; i++) {
    const x = r() * w, y = r() * h, rad = rmin + r() * (rmax - rmin);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, color.replace('A', alpha)); g.addColorStop(1, color.replace('A', 0));
    ctx.fillStyle = g; ctx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
}

// Höhenbild -> Normal-Map (Sobel)
function normalFromCanvas(src, strength = 2) {
  const w = src.width, h = src.height;
  const sctx = src.getContext('2d');
  const sd = sctx.getImageData(0, 0, w, h).data;
  const c = canvas(w, h); const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h); const d = img.data;
  const H = (x, y) => { x = (x + w) % w; y = (y + h) % h; const i = (y * w + x) * 4; return (sd[i] + sd[i + 1] + sd[i + 2]) / 765; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * strength, ny = -dy * strength, nz = 1;
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4;
    d[i] = (nx * 0.5 + 0.5) * 255; d[i + 1] = (ny * 0.5 + 0.5) * 255; d[i + 2] = (nz * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return tex(c, { srgb: false });
}

// ---------- Straße ----------
function asphaltBase(ctx, w, h, seed) {
  ctx.fillStyle = '#3a3b3d'; ctx.fillRect(0, 0, w, h);
  noise(ctx, w, h, 38, seed);
  blotches(ctx, w, h, 40, 'rgba(20,20,22,A)', 10, 60, seed + 1, 0.25);
  blotches(ctx, w, h, 20, 'rgba(90,90,90,A)', 10, 40, seed + 2, 0.12);
  // Risse
  const r = mulberry32(seed + 9);
  ctx.strokeStyle = 'rgba(15,15,15,0.55)'; ctx.lineWidth = 1.2;
  for (let i = 0; i < 10; i++) {
    let x = r() * w, y = r() * h; ctx.beginPath(); ctx.moveTo(x, y);
    for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 30; y += (r() - 0.5) * 30; ctx.lineTo(x, y); }
    ctx.stroke();
  }
}
// Straßentextur: Länge entlang V (Länge 32 m pro Kachel), Breite 16 m über U
export function roadTexture() {
  return cached('road', () => {
    const w = 512, h = 1024; const c = canvas(w, h); const ctx = c.getContext('2d');
    asphaltBase(ctx, w, h, 11);
    const px = w / 16; // Pixel pro Meter
    // Reifenspuren
    ctx.fillStyle = 'rgba(15,15,15,0.18)';
    for (const lane of [1.75, 5.25, 10.75, 14.25]) {
      ctx.fillRect((lane - 0.9) * px, 0, 0.5 * px, h); ctx.fillRect((lane + 0.4) * px, 0, 0.5 * px, h);
    }
    // Randlinien
    ctx.fillStyle = 'rgba(235,235,225,0.9)';
    ctx.fillRect(0.25 * px, 0, 0.15 * px, h); ctx.fillRect((16 - 0.4) * px, 0, 0.15 * px, h);
    // gestrichelte Spurlinien
    for (const x of [3.5, 12.5]) for (let y = 0; y < h; y += h / 4) ctx.fillRect((x - 0.07) * px, y, 0.14 * px, h / 8);
    // doppelte gelbe Mittellinie
    ctx.fillStyle = 'rgba(230,180,40,0.95)';
    ctx.fillRect((8 - 0.3) * px, 0, 0.14 * px, h); ctx.fillRect((8 + 0.16) * px, 0, 0.14 * px, h);
    noise(ctx, w, h, 20, 5);
    return { map: tex(c), normalMap: normalFromCanvas(c, 1.5) };
  });
}
export function intersectionTexture() {
  return cached('inter', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    asphaltBase(ctx, w, h, 21);
    const px = w / 16;
    ctx.fillStyle = 'rgba(235,235,225,0.88)';
    // Zebrastreifen an allen vier Seiten
    for (let i = 0; i < 8; i++) {
      const o = (1 + i * 1.8) * px;
      ctx.fillRect(o, 0.3 * px, 0.9 * px, 2.6 * px);
      ctx.fillRect(o, h - 2.9 * px, 0.9 * px, 2.6 * px);
      ctx.fillRect(0.3 * px, o, 2.6 * px, 0.9 * px);
      ctx.fillRect(w - 2.9 * px, o, 2.6 * px, 0.9 * px);
    }
    noise(ctx, w, h, 22, 7);
    return { map: tex(c, { repeat: false }), normalMap: normalFromCanvas(c, 1.5) };
  });
}
export function asphaltTexture() {
  return cached('asphalt', () => {
    const c = canvas(512, 512); const ctx = c.getContext('2d'); asphaltBase(ctx, 512, 512, 31);
    return { map: tex(c), normalMap: normalFromCanvas(c, 1.5) };
  });
}
export function sidewalkTexture() {
  return cached('sidewalk', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#9d9a93'; ctx.fillRect(0, 0, w, h);
    noise(ctx, w, h, 30, 3);
    blotches(ctx, w, h, 25, 'rgba(60,60,55,A)', 10, 50, 4, 0.12);
    ctx.strokeStyle = 'rgba(50,50,48,0.7)'; ctx.lineWidth = 3;
    const n = 4; for (let i = 0; i <= n; i++) { const p = i * w / n; ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke(); }
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function plazaTexture() {
  return cached('plaza', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d'); const r = mulberry32(80);
    ctx.fillStyle = '#5a5650'; ctx.fillRect(0, 0, w, h);
    const n = 8, s = w / n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const v = r(); const base = (x + y) % 2 ? [128, 122, 114] : [116, 110, 102];
      ctx.fillStyle = `rgb(${base[0] + v * 18},${base[1] + v * 16},${base[2] + v * 14})`; ctx.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
    }
    blotches(ctx, w, h, 30, 'rgba(40,35,30,A)', 10, 60, 81, 0.12);
    noise(ctx, w, h, 22, 82);
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function grassTexture() {
  return cached('grass', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#4d6b2f'; ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, 60, 'rgba(110,130,50,A)', 20, 80, 8, 0.25);
    blotches(ctx, w, h, 40, 'rgba(40,60,20,A)', 20, 70, 9, 0.3);
    const r = mulberry32(44);
    for (let i = 0; i < 9000; i++) {
      const x = r() * w, y = r() * h; const g = 80 + r() * 90;
      ctx.strokeStyle = `rgba(${g * 0.6},${g},${g * 0.35},0.6)`; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 3, y - 2 - r() * 5); ctx.stroke();
    }
    return { map: tex(c), normalMap: normalFromCanvas(c, 2) };
  });
}
export function sandTexture() {
  return cached('sand', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#d8c39a'; ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, 50, 'rgba(170,140,100,A)', 20, 90, 12, 0.18);
    noise(ctx, w, h, 40, 13);
    return { map: tex(c), normalMap: normalFromCanvas(c, 2.5) };
  });
}
export function dirtTexture() {
  return cached('dirt', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#8a7a5c'; ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, 60, 'rgba(90,75,50,A)', 20, 90, 14, 0.25);
    blotches(ctx, w, h, 40, 'rgba(150,140,110,A)', 10, 60, 15, 0.2);
    noise(ctx, w, h, 45, 16);
    return { map: tex(c), normalMap: normalFromCanvas(c, 2.5) };
  });
}
export function concreteTexture(tint = '#a6a49e', seed = 17) {
  return cached('concrete' + tint, () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = tint; ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, 40, 'rgba(80,80,80,A)', 20, 100, seed, 0.12);
    blotches(ctx, w, h, 20, 'rgba(60,55,45,A)', 5, 25, seed + 1, 0.2);
    noise(ctx, w, h, 25, seed + 2);
    // Fugen
    ctx.strokeStyle = 'rgba(40,40,40,0.4)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.moveTo(w / 2, 0); ctx.lineTo(w / 2, h); ctx.stroke();
    return { map: tex(c), normalMap: normalFromCanvas(c, 2) };
  });
}
export function roofTexture() {
  return cached('roof', () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#5e5c58'; ctx.fillRect(0, 0, w, h); noise(ctx, w, h, 60, 18);
    blotches(ctx, w, h, 20, 'rgba(30,30,30,A)', 10, 50, 19, 0.3);
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function tileRoofTexture() {
  return cached('tileroof', () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#7b3a26'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) for (let x = 0; x < w; x += 24) {
      const off = (y / 16) % 2 ? 12 : 0; const g = ctx.createLinearGradient(0, y, 0, y + 16);
      g.addColorStop(0, '#93492f'); g.addColorStop(1, '#5a2617'); ctx.fillStyle = g;
      ctx.beginPath(); ctx.roundRect(x + off - 12, y, 22, 15, 6); ctx.fill();
    }
    noise(ctx, w, h, 20, 20);
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function brickTexture() {
  return cached('brick', () => {
    const w = 512, h = 512; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#8c8478'; ctx.fillRect(0, 0, w, h);
    const r = mulberry32(21); const bh = 16, bw = 48;
    for (let y = 0; y < h; y += bh) for (let x = -bw; x < w; x += bw) {
      const off = (y / bh) % 2 ? bw / 2 : 0; const v = r();
      ctx.fillStyle = `rgb(${130 + v * 50},${60 + v * 25},${45 + v * 15})`;
      ctx.fillRect(x + off + 1.5, y + 1.5, bw - 3, bh - 3);
    }
    noise(ctx, w, h, 25, 22);
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function metalSidingTexture(color = '#8d969b') {
  return cached('siding' + color, () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = color; ctx.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 16) { const g = ctx.createLinearGradient(x, 0, x + 16, 0); g.addColorStop(0, 'rgba(0,0,0,0.25)'); g.addColorStop(0.5, 'rgba(255,255,255,0.12)'); g.addColorStop(1, 'rgba(0,0,0,0.25)'); ctx.fillStyle = g; ctx.fillRect(x, 0, 16, h); }
    blotches(ctx, w, h, 15, 'rgba(110,70,40,A)', 5, 30, 23, 0.25);
    noise(ctx, w, h, 15, 24);
    return { map: tex(c), normalMap: normalFromCanvas(c, 4) };
  });
}
export function camoTexture(palette = ['#5b6142', '#3f4530', '#7c7552', '#2a2d22']) {
  return cached('camo' + palette.join(), () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = palette[0]; ctx.fillRect(0, 0, w, h);
    const r = mulberry32(25);
    for (let k = 1; k < palette.length; k++) {
      ctx.fillStyle = palette[k];
      for (let i = 0; i < 14; i++) {
        const x = r() * w, y = r() * h; ctx.beginPath();
        for (let a = 0; a < Math.PI * 2; a += 0.6) { const rr = 10 + r() * 22; ctx.lineTo(x + Math.cos(a) * rr * 1.5, y + Math.sin(a) * rr); }
        ctx.fill();
        for (const dx of [-w, w]) { ctx.save(); ctx.translate(dx, 0); ctx.fill(); ctx.restore(); }
      }
    }
    noise(ctx, w, h, 18, 26);
    return { map: tex(c) };
  });
}
export function fenceTexture() {
  return cached('fence', () => {
    const w = 128, h = 128; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h); ctx.strokeStyle = 'rgba(180,185,190,1)'; ctx.lineWidth = 2;
    for (let i = -w; i < w * 2; i += 16) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + h, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(i + h, 0); ctx.lineTo(i, h); ctx.stroke(); }
    return { map: tex(c) };
  });
}
export function woodTexture() {
  return cached('wood', () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#6b4424'; ctx.fillRect(0, 0, w, h);
    const r = mulberry32(27);
    for (let i = 0; i < 80; i++) { ctx.strokeStyle = `rgba(${40 + r() * 40},${20 + r() * 20},10,0.4)`; ctx.lineWidth = 1 + r() * 2; ctx.beginPath(); const y = r() * h; ctx.moveTo(0, y); for (let x = 0; x <= w; x += 16) ctx.lineTo(x, y + Math.sin(x * 0.05 + i) * 3); ctx.stroke(); }
    return { map: tex(c), normalMap: normalFromCanvas(c, 2) };
  });
}
export function barkTexture() {
  return cached('bark', () => {
    const w = 128, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#4b3a2a'; ctx.fillRect(0, 0, w, h);
    const r = mulberry32(28);
    for (let i = 0; i < 60; i++) { ctx.strokeStyle = `rgba(20,14,8,${0.3 + r() * 0.4})`; ctx.lineWidth = 1 + r() * 3; ctx.beginPath(); const x = r() * w; ctx.moveTo(x, 0); for (let y = 0; y <= h; y += 20) ctx.lineTo(x + (r() - 0.5) * 8, y); ctx.stroke(); }
    noise(ctx, w, h, 30, 29);
    return { map: tex(c), normalMap: normalFromCanvas(c, 4) };
  });
}
export function leafTexture() {
  return cached('leaf', () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    ctx.fillStyle = '#2f4a1f'; ctx.fillRect(0, 0, w, h);
    const r = mulberry32(30);
    for (let i = 0; i < 1400; i++) { const g = 60 + r() * 80; ctx.fillStyle = `rgb(${g * 0.55},${g},${g * 0.3})`; ctx.beginPath(); ctx.ellipse(r() * w, r() * h, 2 + r() * 4, 1 + r() * 2, r() * 3, 0, Math.PI * 2); ctx.fill(); }
    return { map: tex(c), normalMap: normalFromCanvas(c, 3) };
  });
}
export function waterNormalTexture() {
  return cached('waternormal', () => {
    const w = 256, h = 256; const c = canvas(w, h); const ctx = c.getContext('2d');
    const img = ctx.createImageData(w, h); const d = img.data;
    const r = mulberry32(31);
    const waves = []; for (let i = 0; i < 12; i++) waves.push({ kx: Math.round((r() - 0.5) * 12), ky: Math.round((r() - 0.5) * 12), p: r() * 6.28, a: 0.5 + r() });
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = 0; for (const wv of waves) v += Math.sin((wv.kx * x / w + wv.ky * y / h) * Math.PI * 2 + wv.p) * wv.a;
      const i = (y * w + x) * 4; const g = 128 + v * 14; d[i] = d[i + 1] = d[i + 2] = g; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return normalFromCanvas(c, 3);
  });
}

// ---------- Fassaden ----------
// Jede Fassaden-Kachel deckt 4 Fensterachsen x 4 Geschosse ab (tileW x tileH Meter)
export const FACADE_STYLES = {
  glass:     { wall: '#2b3a48', frame: '#1b2329', win: ['#3e4d5a', '#8494a2', '#26313b'], cols: 4, rows: 4, tileW: 12, tileH: 14, mullion: 3, winW: 0.96, winH: 0.9, metal: 0.75 },
  glassGold: { wall: '#4a3b22', frame: '#2a2216', win: ['#8a6d3f', '#c09a5b', '#5c4628'], cols: 4, rows: 4, tileW: 12, tileH: 14, mullion: 3, winW: 0.96, winH: 0.88, metal: 0.7 },
  glassGreen:{ wall: '#20352f', frame: '#14201c', win: ['#3a5550', '#7d9893', '#24372f'], cols: 4, rows: 4, tileW: 12, tileH: 14, mullion: 3, winW: 0.96, winH: 0.9, metal: 0.75 },
  office:    { wall: '#b9b4a8', frame: '#55585a', win: ['#2e3d4c', '#475d72', '#1f2a35'], cols: 4, rows: 4, tileW: 12, tileH: 14, mullion: 4, winW: 0.6, winH: 0.6, metal: 0.2 },
  officeDark:{ wall: '#5f5d5a', frame: '#2c2c2c', win: ['#253543', '#3b5266', '#1a242e'], cols: 4, rows: 4, tileW: 12, tileH: 14, mullion: 4, winW: 0.7, winH: 0.65, metal: 0.2 },
  apartment: { wall: '#c8b79c', frame: '#eeeeea', win: ['#2b3540', '#45525e', '#1f262d'], cols: 4, rows: 4, tileW: 14, tileH: 12, mullion: 5, winW: 0.45, winH: 0.55, metal: 0.05, balcony: true },
  apartment2:{ wall: '#d9d3c8', frame: '#6d6a66', win: ['#2b3540', '#45525e', '#1f262d'], cols: 4, rows: 4, tileW: 14, tileH: 12, mullion: 5, winW: 0.5, winH: 0.55, metal: 0.05 },
  pastel:    { wall: '#e8c6b0', frame: '#ffffff', win: ['#2f4152', '#4b6378', '#22303c'], cols: 4, rows: 4, tileW: 14, tileH: 12, mullion: 5, winW: 0.5, winH: 0.55, metal: 0.05, balcony: true },
  pastelBlue:{ wall: '#b5d3dc', frame: '#ffffff', win: ['#2f4152', '#4b6378', '#22303c'], cols: 4, rows: 4, tileW: 14, tileH: 12, mullion: 5, winW: 0.5, winH: 0.55, metal: 0.05, balcony: true },
  brick:     { wall: 'brick', frame: '#e0ddd4', win: ['#283038', '#3b4652', '#1b2128'], cols: 4, rows: 4, tileW: 14, tileH: 13, mullion: 5, winW: 0.42, winH: 0.6, metal: 0.05 },
  house:     { wall: '#e9e2d0', frame: '#ffffff', win: ['#2b3540', '#45525e', '#1f262d'], cols: 2, rows: 1, tileW: 8, tileH: 3.2, mullion: 4, winW: 0.4, winH: 0.5, metal: 0.05 },
  houseB:    { wall: '#c9d6c3', frame: '#ffffff', win: ['#2b3540', '#45525e', '#1f262d'], cols: 2, rows: 1, tileW: 8, tileH: 3.2, mullion: 4, winW: 0.4, winH: 0.5, metal: 0.05 },
  houseC:    { wall: '#e3c9a2', frame: '#5a3a22', win: ['#2b3540', '#45525e', '#1f262d'], cols: 2, rows: 1, tileW: 8, tileH: 3.2, mullion: 4, winW: 0.4, winH: 0.5, metal: 0.05 },
  barracks:  { wall: '#8b8a6a', frame: '#3b3b2c', win: ['#2b3540', '#45525e', '#1f262d'], cols: 4, rows: 1, tileW: 16, tileH: 3.5, mullion: 4, winW: 0.35, winH: 0.4, metal: 0.05 },
};

export function facadeTexture(styleName) {
  return cached('facade' + styleName, () => {
    const s = FACADE_STYLES[styleName];
    const W = 512, H = Math.round(512 * s.tileH / s.tileW / (s.rows === 1 ? 1 : 1));
    const c = canvas(W, H), e = canvas(W, H), rgh = canvas(W, H);
    const ctx = c.getContext('2d'), ectx = e.getContext('2d'), rctx = rgh.getContext('2d');
    const r = mulberry32(styleName.length * 77 + styleName.charCodeAt(0));
    // Wand
    if (s.wall === 'brick') { ctx.drawImage(brickTexture().map.image, 0, 0, W, H); }
    else { ctx.fillStyle = s.wall; ctx.fillRect(0, 0, W, H); noise(ctx, W, H, 18, 40); blotches(ctx, W, H, 12, 'rgba(60,60,60,A)', 20, 80, 41, 0.07); }
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
    rctx.fillStyle = '#e0e0e0'; rctx.fillRect(0, 0, W, H);
    const cw = W / s.cols, ch = H / s.rows;
    // Geschossbänder
    if (s.mullion >= 4) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let j = 0; j < s.rows; j++) ctx.fillRect(0, j * ch + ch - 4, W, 4); }
    for (let j = 0; j < s.rows; j++) for (let i = 0; i < s.cols; i++) {
      const ww = cw * s.winW, wh = ch * s.winH; const x = i * cw + (cw - ww) / 2, y = j * ch + (ch - wh) * 0.45;
      // Rahmen
      ctx.fillStyle = s.frame; ctx.fillRect(x - s.mullion, y - s.mullion, ww + s.mullion * 2, wh + s.mullion * 2);
      // Glas mit Himmelsreflexion
      const g = ctx.createLinearGradient(x, y, x + ww * 0.6, y + wh);
      const gl = s.winW > 0.9;
      if (gl) { g.addColorStop(0, s.win[0]); g.addColorStop(1, s.win[2]); } else { g.addColorStop(0, s.win[1]); g.addColorStop(0.5, s.win[0]); g.addColorStop(1, s.win[2]); }
      ctx.fillStyle = g; ctx.fillRect(x, y, ww, wh);
      // Vorhänge / Innenleben
      const k = r();
      if (k < 0.3) { ctx.fillStyle = `rgba(${200 + r() * 55},${190 + r() * 50},${160 + r() * 50},${gl ? 0.08 : 0.35})`; ctx.fillRect(x, y, ww * (0.3 + r() * 0.4), wh); }
      else if (k < 0.5) { ctx.fillStyle = 'rgba(230,230,225,0.25)'; for (let b = 0; b < wh * 0.6; b += 4) ctx.fillRect(x, y + b, ww, 2); }
      // Sprossen
      ctx.fillStyle = s.frame;
      if (s.winW < 0.9) { ctx.fillRect(x + ww / 2 - 1.5, y, 3, wh); }
      else { ctx.fillRect(x, y + wh / 2 - 1, ww, 2); }
      // Glanzlicht
      if (!gl) ctx.fillStyle = 'rgba(255,255,255,0.08)'; else ctx.fillStyle = 'rgba(255,255,255,0)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + ww * 0.4, y); ctx.lineTo(x, y + wh * 0.6); ctx.fill();
      rctx.fillStyle = '#141414'; rctx.fillRect(x, y, ww, wh);
      // Nacht-Beleuchtung
      if (r() < 0.42) {
        const warm = r(); const col = warm < 0.6 ? `rgb(255,${200 + r() * 40},${120 + r() * 60})` : warm < 0.85 ? `rgb(220,235,255)` : `rgb(180,200,255)`;
        const eg = ectx.createRadialGradient(x + ww / 2, y + wh / 2, 2, x + ww / 2, y + wh / 2, Math.max(ww, wh));
        eg.addColorStop(0, col); eg.addColorStop(1, 'rgba(40,30,20,1)');
        ectx.fillStyle = eg; ectx.fillRect(x, y, ww, wh);
        if (k < 0.3) { ectx.fillStyle = 'rgba(0,0,0,0.4)'; ectx.fillRect(x, y, ww * 0.4, wh); }
      }
      // Balkon
      if (s.balcony && j % 1 === 0 && i % 2 === 0) {
        ctx.fillStyle = 'rgba(240,240,240,0.9)'; ctx.fillRect(x - cw * 0.15, y + wh + 2, ww + cw * 0.3, ch * 0.08);
        ctx.fillStyle = 'rgba(200,200,200,0.7)'; for (let b = x - cw * 0.15; b < x + ww + cw * 0.15; b += 6) ctx.fillRect(b, y + wh * 0.7, 2, wh * 0.3);
        ctx.fillRect(x - cw * 0.15, y + wh * 0.7, ww + cw * 0.3, 2);
      }
    }
    // Wasserflecken & Verschmutzung
    for (let i = 0; i < 10; i++) { const x = r() * W; const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(0,0,0,0.0)'); g.addColorStop(1, 'rgba(0,0,0,0.08)'); ctx.fillStyle = g; ctx.fillRect(x, 0, 4 + r() * 14, H); }
    const mapT = tex(c), emiT = tex(e), roughT = tex(rgh, { srgb: false });
    return { map: mapT, emissiveMap: emiT, roughnessMap: roughT, style: s };
  });
}

export function shopfrontTexture() {
  return cached('shop', () => {
    const N = 8, W = 2048, H = 256; const c = canvas(W, H), e = canvas(W, H);
    const ctx = c.getContext('2d'), ectx = e.getContext('2d');
    const r = mulberry32(50);
    ectx.fillStyle = '#000'; ectx.fillRect(0, 0, W, H);
    const colors = ['#9e2229', '#1f4f86', '#2d6a3e', '#b8781a', '#1b1b1b', '#7a5236', '#0f6a6a', '#4a4a52'];
    const names = ['CAFÉ ROMA', 'MARKT', 'BAR 21', 'PIZZERIA', 'MODE', 'APOTHEKE', 'BANK', 'KIOSK', 'SUSHI', 'BÄCKEREI', 'TECHNIK', 'HOTEL', 'BURGER', 'FRISEUR', 'DINER', 'SPORT'];
    const shuffle = (arr) => { const o = arr.slice(); for (let i = o.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [o[i], o[j]] = [o[j], o[i]]; } return o; };
    const cols = shuffle(colors), nms = shuffle(names);
    const frames = ['#1c1c1c', '#8a8d90', '#3b2a1c', '#2a2f36'];
    for (let i = 0; i < N; i++) {
      const x = i * W / N, w = W / N; const col = cols[i % cols.length]; const name = nms[i];
      const fr = frames[Math.floor(r() * frames.length)];
      // Mauerwerk / Pfeiler
      ctx.fillStyle = '#8f877b'; ctx.fillRect(x, 0, w, H);
      ctx.fillStyle = '#7d7569'; ctx.fillRect(x, 0, 14, H); ctx.fillRect(x + w - 14, 0, 14, H);
      ctx.fillStyle = '#5d574f'; ctx.fillRect(x, H - 14, w, 14);
      // Schildband
      const darkSign = r() < 0.5;
      ctx.fillStyle = darkSign ? '#151515' : col; ctx.fillRect(x + 18, 12, w - 36, 44);
      ctx.fillStyle = darkSign ? col : '#ffffff'; if (darkSign && col === '#1b1b1b') ctx.fillStyle = '#e8d8a0';
      ctx.font = 'bold 26px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(name, x + w / 2, 35);
      ectx.fillStyle = ctx.fillStyle; ectx.font = 'bold 26px Arial'; ectx.textAlign = 'center'; ectx.textBaseline = 'middle'; ectx.fillText(name, x + w / 2, 35);
      // Schaufenster: Innenraum
      const wx = x + 22, wy = 72, ww = w - 44, wh = H - 90;
      const back = `hsl(${r() * 50 + 20},${15 + r() * 20}%,${55 + r() * 20}%)`;
      ctx.fillStyle = back; ctx.fillRect(wx, wy, ww, wh);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(wx, wy + wh * 0.75, ww, wh * 0.25); // Boden
      for (let k = 0; k < 3; k++) { const sy = wy + 30 + k * 34; ctx.fillStyle = 'rgba(60,50,40,0.7)'; ctx.fillRect(wx + 6, sy, ww - 12, 4); for (let q = 0; q < 8; q++) { ctx.fillStyle = `hsl(${r() * 360},${40 + r() * 40}%,${35 + r() * 35}%)`; const pw = 6 + r() * 12; ctx.fillRect(wx + 10 + r() * (ww - 30), sy - 8 - r() * 14, pw, 8 + r() * 14); } }
      // Spiegelung auf Glas
      const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh); g.addColorStop(0, 'rgba(170,190,210,0.45)'); g.addColorStop(0.45, 'rgba(40,50,60,0.25)'); g.addColorStop(1, 'rgba(120,140,160,0.35)');
      ctx.fillStyle = g; ctx.fillRect(wx, wy, ww, wh);
      // Tür
      const dx = wx + ww * (r() < 0.5 ? 0.12 : 0.62), dw = ww * 0.26;
      ctx.fillStyle = 'rgba(20,24,28,0.75)'; ctx.fillRect(dx, wy + 6, dw, wh - 6);
      ctx.fillStyle = '#c8c8c8'; ctx.fillRect(dx + dw - 10, wy + wh * 0.5, 3, 28);
      // Rahmen
      ctx.strokeStyle = fr; ctx.lineWidth = 6; ctx.strokeRect(wx, wy, ww, wh); ctx.lineWidth = 4; ctx.strokeRect(dx, wy + 4, dw, wh - 4);
      // Nachts: warmes Innenlicht
      const eg = ectx.createLinearGradient(0, wy, 0, wy + wh); eg.addColorStop(0, '#ffe2b0'); eg.addColorStop(1, '#6a4a28');
      ectx.fillStyle = eg; ectx.fillRect(wx + 3, wy + 3, ww - 6, wh - 6); ectx.fillStyle = '#000'; ectx.fillRect(dx, wy + 6, dw, wh - 6);
      // Markise (nicht überall)
      if (r() < 0.5) { for (let s2 = 0; s2 < w - 36; s2 += 18) { ctx.fillStyle = (s2 / 18) % 2 ? col : '#e8e4da'; ctx.fillRect(x + 18 + s2, 58, 18, 10); } }
    }
    noise(ctx, W, H, 10, 51);
    blotches(ctx, W, H, 40, 'rgba(40,35,30,A)', 10, 50, 52, 0.08);
    return { map: tex(c), emissiveMap: tex(e) };
  });
}

// ---------- Weiteres ----------
export function softCircleTexture() {
  return cached('softcircle', () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.4, 'rgba(255,255,255,0.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    return tex(c, { repeat: false });
  });
}
export function smokeTexture() {
  return cached('smoke', () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d');
    const r = mulberry32(60);
    for (let i = 0; i < 30; i++) {
      const x = 64 + (r() - 0.5) * 50, y = 64 + (r() - 0.5) * 50, rad = 15 + r() * 30;
      const g = ctx.createRadialGradient(x, y, 0, x, y, rad); g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    }
    return tex(c, { repeat: false });
  });
}
export function muzzleFlashTexture() {
  return cached('muzzle', () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d');
    ctx.translate(64, 64);
    for (let i = 0; i < 7; i++) {
      ctx.rotate(Math.PI * 2 / 7 + 0.2);
      const g = ctx.createLinearGradient(0, 0, 60, 0); g.addColorStop(0, 'rgba(255,240,200,1)'); g.addColorStop(0.4, 'rgba(255,170,60,0.8)'); g.addColorStop(1, 'rgba(255,80,0,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(60, 0); ctx.lineTo(0, 6); ctx.fill();
    }
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 26); g.addColorStop(0, 'rgba(255,255,230,1)'); g.addColorStop(1, 'rgba(255,160,40,0)');
    ctx.fillStyle = g; ctx.fillRect(-30, -30, 60, 60);
    return tex(c, { repeat: false });
  });
}
export function bulletHoleTexture() {
  return cached('hole', () => {
    const c = canvas(64, 64); const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
    g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(0.18, 'rgba(10,10,10,0.95)'); g.addColorStop(0.3, 'rgba(60,55,50,0.6)'); g.addColorStop(1, 'rgba(60,55,50,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
    return tex(c, { repeat: false });
  });
}
export function bloodTexture() {
  return cached('blood', () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d'); const r = mulberry32(61);
    ctx.fillStyle = 'rgba(90,0,0,0.9)';
    for (let i = 0; i < 18; i++) { ctx.beginPath(); ctx.arc(64 + (r() - 0.5) * 60 * r(), 64 + (r() - 0.5) * 60 * r(), 4 + r() * 18, 0, Math.PI * 2); ctx.fill(); }
    return tex(c, { repeat: false });
  });
}
export function skinTexture(tone) {
  return cached('skin' + tone, () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d');
    ctx.fillStyle = tone; ctx.fillRect(0, 0, 128, 128);
    blotches(ctx, 128, 128, 20, 'rgba(150,60,50,A)', 5, 20, 70, 0.06);
    noise(ctx, 128, 128, 8, 71);
    return tex(c);
  });
}
export function fabricTexture(color, kind = 'cotton') {
  return cached('fabric' + color + kind, () => {
    const c = canvas(128, 128); const ctx = c.getContext('2d');
    ctx.fillStyle = color; ctx.fillRect(0, 0, 128, 128);
    if (kind === 'denim') { ctx.strokeStyle = 'rgba(255,255,255,0.08)'; for (let i = -128; i < 256; i += 3) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 128, 128); ctx.stroke(); } blotches(ctx, 128, 128, 10, 'rgba(255,255,255,A)', 10, 40, 72, 0.08); }
    else if (kind === 'leather') { blotches(ctx, 128, 128, 30, 'rgba(0,0,0,A)', 5, 20, 73, 0.15); blotches(ctx, 128, 128, 10, 'rgba(255,255,255,A)', 5, 25, 74, 0.05); }
    else { ctx.strokeStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < 128; i += 2) { ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(128, i); ctx.stroke(); } }
    noise(ctx, 128, 128, 14, 75);
    return tex(c);
  });
}
export function plateTexture(text) {
  const c = canvas(128, 32); const ctx = c.getContext('2d');
  ctx.fillStyle = '#f4f4ee'; ctx.fillRect(0, 0, 128, 32); ctx.strokeStyle = '#222'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, 126, 30);
  ctx.fillStyle = '#1b3a8f'; ctx.fillRect(2, 2, 14, 28);
  ctx.fillStyle = '#111'; ctx.font = 'bold 20px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 70, 17);
  return tex(c, { repeat: false });
}
export function textTexture(text, { w = 256, h = 64, bg = '#000', fg = '#fff', font = 'bold 36px Arial' } = {}) {
  const c = canvas(w, h); const ctx = c.getContext('2d');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h); ctx.fillStyle = fg; ctx.font = font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, w / 2, h / 2);
  return tex(c, { repeat: false });
}
export function policeLiveryTexture() {
  return cached('police', () => {
    const c = canvas(512, 128); const ctx = c.getContext('2d');
    ctx.fillStyle = '#f2f2f2'; ctx.fillRect(0, 0, 512, 128);
    ctx.fillStyle = '#14285a'; ctx.fillRect(0, 70, 512, 58);
    ctx.fillStyle = '#d7b32a'; ctx.fillRect(0, 64, 512, 6);
    ctx.fillStyle = '#14285a'; ctx.font = 'bold 44px Arial'; ctx.textAlign = 'center'; ctx.fillText('POLIZEI', 256, 48);
    return tex(c, { repeat: false });
  });
}
