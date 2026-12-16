// Prozedurale Menschenfiguren mit Hierarchie-Skelett, IK-Armen und prozeduralen Animationen
import * as THREE from 'three';
import * as TX from './textures.js';
import { clamp, lerp, damp, rand, pick, wrapAngle } from './util.js';
import { createWeaponModel, WEAPONS } from './weapons.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mergeByMaterial } from './merge.js';

const matCache = new Map();
function mat(key, make) { if (!matCache.has(key)) matCache.set(key, make()); return matCache.get(key); }
function skinMat(tone) { return mat('skin' + tone, () => new THREE.MeshPhysicalMaterial({ map: TX.skinTexture(tone), roughness: 0.55, sheen: 0.4, sheenRoughness: 0.5, sheenColor: new THREE.Color(0xffccbb) })); }
function clothMat(color, kind = 'cotton') {
  return mat('cloth' + color + kind, () => new THREE.MeshStandardMaterial({ map: TX.fabricTexture(color, kind), roughness: kind === 'leather' ? 0.62 : 0.92, metalness: 0 }));
}
function plainMat(color, rough = 0.6, metal = 0) { return mat('plain' + color + rough + metal, () => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal })); }
function camoMat() { return mat('camo', () => new THREE.MeshStandardMaterial({ map: TX.camoTexture().map, roughness: 0.85 })); }

// Offene Jacke mit Hemd im V-Ausschnitt (UV-Raum des Torsos: u=0.5 vorne, v=Höhe)
function jacketTorsoMat(jacket, shirt) {
  return mat('jt' + jacket + shirt, () => {
    const S = 512, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d');
    const jt = TX.fabricTexture(jacket, 'leather').image, st = TX.fabricTexture(shirt).image;
    x.fillStyle = x.createPattern(jt, 'repeat'); x.fillRect(0, 0, S, S);
    const V = (w0, apex) => { x.beginPath(); x.moveTo(S * (0.5 - w0), 0); x.lineTo(S * 0.5, S * (1 - apex)); x.lineTo(S * (0.5 + w0), 0); x.closePath(); };
    // Revers-Schatten / Kante
    x.fillStyle = 'rgba(0,0,0,0.45)'; V(0.082, 0.36); x.fill();
    x.fillStyle = x.createPattern(st, 'repeat'); V(0.07, 0.4); x.fill();
    // Knopfleiste + Falten des Hemds
    x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(S * 0.5 - 1, 0, 2, S * 0.58);
    for (let i = 0; i < 4; i++) { x.fillStyle = 'rgba(0,0,0,0.25)'; x.beginPath(); x.arc(S * 0.5 + 4, S * (0.1 + i * 0.12), 2.5, 0, 7); x.fill(); }
    // Jackennaht, Saum, Reißverschluss-Kante
    x.strokeStyle = 'rgba(255,255,255,0.08)'; x.lineWidth = 2; x.beginPath(); x.moveTo(S * 0.5 + 0.07 * S, 0); x.lineTo(S * 0.5 + 6, S * 0.6); x.lineTo(S * 0.5 + 6, S); x.stroke();
    x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(0, S * 0.94, S, S * 0.06);
    x.fillStyle = 'rgba(0,0,0,0.18)'; for (const u of [0.25, 0.75]) x.fillRect(S * u - 1, 0, 2, S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return new THREE.MeshStandardMaterial({ map: t, roughness: 0.62 });
  });
}

// Geometrie-Cache
const geoCache = new Map();
function geo(key, make) { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); }

// Verjüngte Gliedmaße, hängt von y=0 nach y=-len
function limbGeo(len, r0, r1, seg = 10) {
  return geo(`limb${len}_${r0}_${r1}`, () => {
    const pts = [];
    const n = 6;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r1, -len + r1 - Math.cos(a) * r1)); }
    for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * Math.PI / 2; pts.push(new THREE.Vector2(Math.sin(a) * r0, -Math.cos(a) * r0 * 0.9)); }
    // Lathe erwartet Punkte von unten nach oben
    pts.sort((a, b) => a.y - b.y);
    pts.unshift(new THREE.Vector2(0, -len)); pts.push(new THREE.Vector2(0, r0 * 0.9));
    const g = new THREE.LatheGeometry(pts, seg);
    g.computeVertexNormals();
    return g;
  });
}
// Oberschenkel mit Muskelprofil
function thighGeo(len) {
  return geo('thigh' + len, () => {
    const prof = [[0, -len - 0.01], [0.05, -len], [0.058, -len * 0.88], [0.07, -len * 0.6], [0.085, -len * 0.3], [0.094, -len * 0.08], [0.09, 0.02], [0.06, 0.07], [0, 0.085]];
    const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 14);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { if (p.getZ(i) > 0) p.setZ(i, p.getZ(i) * 1.06); }
    g.computeVertexNormals(); return g;
  });
}
// Unterschenkel mit Wade
function calfGeo(len) {
  return geo('calf' + len, () => {
    const prof = [[0, -len - 0.02], [0.036, -len], [0.04, -len * 0.85], [0.052, -len * 0.55], [0.062, -len * 0.3], [0.058, -len * 0.08], [0.052, 0.02], [0, 0.05]];
    const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 12);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (p.getZ(i) < 0 && y < -len * 0.15 && y > -len * 0.7) p.setZ(i, p.getZ(i) * 1.18); }
    g.computeVertexNormals(); return g;
  });
}
function torsoGeo(kind) {
  return geo('torso' + kind, () => {
    const female = kind === 'f';
    const prof = female
      ? [[0, 0], [0.148, 0.0], [0.132, 0.1], [0.118, 0.2], [0.135, 0.3], [0.156, 0.38], [0.16, 0.44], [0.148, 0.5], [0.115, 0.54], [0.075, 0.57], [0.058, 0.595], [0, 0.6]]
      : [[0, 0], [0.15, 0.0], [0.146, 0.08], [0.143, 0.17], [0.152, 0.26], [0.17, 0.35], [0.182, 0.42], [0.186, 0.47], [0.172, 0.515], [0.135, 0.55], [0.09, 0.575], [0.066, 0.6], [0, 0.605]];
    const curve = new THREE.SplineCurve(prof.map(([x, y]) => new THREE.Vector2(x, y)));
    const g = new THREE.LatheGeometry(curve.getPoints(40), 40);
    // abflachen (Tiefe) und Brust/Rücken formen
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      z *= 0.62;
      if (z > 0 && y > 0.3 && y < 0.5) z *= female ? 1.25 : 1.08; // Brust
      if (z < 0 && y < 0.12) z *= 1.15; // Gesäß
      x *= 1.08;
      // Schulterblätter / Wirbelsäulenrinne
      if (z < 0 && y > 0.3 && y < 0.5) z *= 1.04 - 0.06 * Math.exp(-(x * x) / 0.0008);
      // Nacken-Trapez flacher
      if (y > 0.54) z *= 0.85;
      p.setXYZ(i, x, y, z);
    }
    const uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); let u = Math.atan2(x, z) / (Math.PI * 2) + 0.5; uv.setXY(i, u, p.getY(i) / 0.61); }
    g.computeVertexNormals();
    return g;
  });
}
// Torso in Jacke + sichtbaren Hemd-V-Ausschnitt aufteilen (offene Jacke)
function torsoSplit(kind) {
  return geo('torsoSplit' + kind, () => {
    const g = torsoGeo(kind).toNonIndexed();
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const a = { pos: [], nor: [], uv: [] }, b = { pos: [], nor: [], uv: [] };
    for (let t = 0; t < pos.count; t += 3) {
      let cx = 0, cy = 0, cz = 0;
      for (let k = 0; k < 3; k++) { cx += pos.getX(t + k); cy += pos.getY(t + k); cz += pos.getZ(t + k); }
      cx /= 3; cy /= 3; cz /= 3;
      const inV = cz > 0 && cy > 0.2 && Math.abs(cx) < (cy - 0.2) * 0.2;
      const o = inV ? b : a;
      for (let k = 0; k < 3; k++) { o.pos.push(pos.getX(t + k), pos.getY(t + k), pos.getZ(t + k)); o.nor.push(nor.getX(t + k), nor.getY(t + k), nor.getZ(t + k)); o.uv.push(uv.getX(t + k), uv.getY(t + k)); }
    }
    const mk = (o) => { const r = new THREE.BufferGeometry(); r.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3)); r.setAttribute('normal', new THREE.Float32BufferAttribute(o.nor, 3)); r.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2)); return r; };
    return [mk(a), mk(b)];
  });
}
// Revers der offenen Jacke
function lapelGeo(side) {
  return geo('lapel' + side, () => {
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(side * 0.028, 0.03); sh.lineTo(side * 0.07, 0.3); sh.lineTo(side * 0.045, 0.32); sh.lineTo(0, 0.02);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.006, bevelEnabled: false }); return g;
  });
}
function pelvisGeo() {
  return geo('pelvis', () => { const g = new THREE.SphereGeometry(1, 16, 10); g.scale(0.16, 0.12, 0.11); return g; });
}
function headGeo() {
  return geo('head', () => {
    const g = new THREE.SphereGeometry(0.1, 24, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      y *= 1.16; x *= 0.9; z *= 1.04;
      // Kinn / Kiefer schmaler
      if (y < 0) { const t = -y / 0.118; x *= 1 - t * 0.28; z *= 1 - t * 0.12; if (z > 0) z += t * 0.012; }
      // Hinterkopf
      if (z < 0 && y > -0.02) z *= 1.08;
      // Wangenknochen / Gesichtsebene
      if (z > 0.06 && Math.abs(y) < 0.04) z *= 0.97;
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  });
}
function handGeo(side = 1) {
  return geo('hand' + side, () => {
    const parts = [];
    const palm = new THREE.CapsuleGeometry(0.016, 0.06, 4, 8); palm.scale(1, 1, 2.3); palm.translate(0, -0.05, 0); parts.push(palm);
    const fl = [0.064, 0.072, 0.068, 0.056], fz = [0.026, 0.0085, -0.0085, -0.025];
    for (let i = 0; i < 4; i++) {
      const f = new THREE.CapsuleGeometry(0.0095, fl[i] - 0.019, 3, 6);
      f.translate(0, -fl[i] / 2, 0); f.rotateZ(side * 0.55); // leichte Krümmung zur Handfläche
      f.translate(0, -0.1, fz[i]); parts.push(f);
    }
    const th = new THREE.CapsuleGeometry(0.0105, 0.04, 3, 6); th.translate(0, -0.025, 0); th.rotateX(-0.55); th.rotateZ(side * 0.25);
    th.translate(-side * 0.006, -0.03, 0.03); parts.push(th);
    return mergeSimple(parts);
  });
}
function shoeGeo() {
  return geo('shoe', () => {
    const g = new THREE.CapsuleGeometry(0.055, 0.17, 4, 10); g.rotateX(Math.PI / 2); g.scale(1, 0.75, 1); g.translate(0, -0.035, 0.05);
    return g;
  });
}
function mergeSimple(list) {
  const pos = [], nor = [], uv = [];
  for (let g of list) { g = g.index ? g.toNonIndexed() : g; const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv.array; pos.push(...p); nor.push(...n); uv.push(...u); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return out;
}

export const SKIN_TONES = ['#f1c9a5', '#e0ac85', '#c68863', '#a86d4b', '#8d5a3b', '#6b4229', '#4a2c1c', '#f5d6c0'];
const HAIR_COLORS = ['#1b1410', '#2e2018', '#4a3020', '#6b4a2c', '#a07a48', '#d2b27a', '#7a7a7a', '#b8452a'];
const SHIRT_COLORS = ['#e8e8e8', '#1e1e1e', '#2a4c7a', '#8a2a2a', '#3d6b3d', '#c9a24a', '#5a5a66', '#7a4a8a', '#d06a2a', '#4a8aa0', '#f0d0d0', '#20406a'];
const PANTS_COLORS = ['#2b3a55', '#1c1c1c', '#4a4038', '#6a6a6a', '#2e4a6e', '#8a7a5a', '#3a2e28'];

export function randomOutfit(role = 'civilian') {
  const female = Math.random() < 0.45;
  const o = {
    female, skin: pick(SKIN_TONES), hairColor: pick(HAIR_COLORS),
    hair: female ? pick(['long', 'bun', 'long', 'ponytail', 'short']) : pick(['short', 'short', 'buzz', 'bald', 'cap', 'short']),
    shirt: pick(SHIRT_COLORS), pants: pick(PANTS_COLORS), pantsKind: Math.random() < 0.5 ? 'denim' : 'cotton',
    sleeves: Math.random() < 0.5 ? 'short' : 'long', jacket: Math.random() < 0.3 ? pick(['#2b2b2b', '#4a3428', '#20304a', '#6a6050']) : null,
    shorts: Math.random() < 0.15, shoes: pick(['#111111', '#f0f0f0', '#5a3a22', '#333344']),
    scale: female ? rand(0.9, 0.98) : rand(0.96, 1.06), beard: !female && Math.random() < 0.3, glasses: Math.random() < 0.15,
    role,
  };
  if (role === 'police') Object.assign(o, { shirt: '#1d2a44', pants: '#141a28', pantsKind: 'cotton', sleeves: 'short', jacket: null, shorts: false, shoes: '#0a0a0a', hair: female ? 'bun' : 'short', hat: 'police', vest: '#1a1a1a' });
  if (role === 'soldier') Object.assign(o, { shirt: 'camo', pants: 'camo', sleeves: 'long', jacket: null, shorts: false, shoes: '#2a2218', hair: 'buzz', hat: 'helmet', vest: '#4a4a32', backpack: true, female: false, beard: false, glasses: false, scale: rand(1, 1.06) });
  if (role === 'player') Object.assign(o, { female: false, skin: '#c68863', hairColor: '#1b1410', hair: 'short', shirt: '#e8e8e8', sleeves: 'short', jacket: '#2b2b2b', pants: '#2b3a55', pantsKind: 'denim', shorts: false, shoes: '#f0f0f0', scale: 1.02, beard: true, glasses: false });
  return o;
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();
const DOWN = new THREE.Vector3(0, -1, 0);

export class Character {
  constructor(outfit = randomOutfit(), opts = {}) {
    this.outfit = outfit; this.lite = !!opts.lite;
    this.root = new THREE.Group(); this.root.userData.character = this;
    this.health = 100; this.maxHealth = 100; this.armor = 0;
    this.dead = false; this.deathT = 0;
    this.yaw = 0; this.speed = 0; this.vel = new THREE.Vector3();
    this.phase = Math.random() * 6; this.time = Math.random() * 10;
    this.aim = false; this.aimBlend = 0; this.pitch = 0;
    this.weapon = null; this.weaponModel = null;
    this.recoil = 0; this.reloadT = -1; this.reloadDur = 1.5;
    this.flinch = new THREE.Vector2(); this.flinchV = new THREE.Vector2();
    this.seated = false; this.jumpT = -1; this.airborne = false; this.vy = 0;
    this.lookYaw = 0; this.headLook = 0;
    this.build();
    this.root.scale.setScalar(outfit.scale || 1);
  }

  build() {
    const o = this.outfit;
    const skin = skinMat(o.skin);
    const shirt = o.shirt === 'camo' ? camoMat() : clothMat(o.shirt);
    const top = o.jacket ? clothMat(o.jacket, 'leather') : shirt;
    const pants = o.pants === 'camo' ? camoMat() : clothMat(o.pants, o.pantsKind);
    const shoe = plainMat(o.shoes, 0.5);
    const hairM = mat('hair' + o.hairColor, () => new THREE.MeshStandardMaterial({ color: o.hairColor, roughness: 0.75 }));
    this.parts = [];
    const add = (parent, g, m, x = 0, y = 0, z = 0) => { const ph = new THREE.Object3D(); ph.position.set(x, y, z); parent.add(ph); this.parts.push({ obj: ph, geo: g, mat: m }); return ph; };
    const grp = (parent, x, y, z) => { const g = new THREE.Bone(); g.position.set(x, y, z); parent.add(g); return g; };

    const r = this.root;
    this.hips = grp(r, 0, 0.98, 0);
    add(this.hips, pelvisGeo(), pants, 0, 0, 0);
    // Gürtel
    add(this.hips, geo('belt', () => { const g = new THREE.TorusGeometry(0.15, 0.015, 6, 20); g.rotateX(Math.PI / 2); g.scale(1.06, 1, 0.68); return g; }), plainMat('#1a1410', 0.4, 0.2), 0, 0.075, 0);
    this.spine = grp(this.hips, 0, 0.06, 0);
    const tk = o.female ? 'f' : 'm';
    if (o.jacket) { // offene Jacke: Hemd im V-Ausschnitt, Revers
      add(this.spine, torsoGeo(tk), jacketTorsoMat(o.jacket, o.shirt === 'camo' ? '#4a4a32' : o.shirt));
    }
    if (!o.jacket) add(this.spine, torsoGeo(tk), top);
    if (o.vest) {
      add(this.spine, geo('vest', () => { const g = new THREE.CylinderGeometry(0.19, 0.17, 0.36, 14); g.scale(1.1, 1, 0.75); return g; }), plainMat(o.vest, 0.8), 0, 0.32, 0.005);
      if (o.role === 'police') add(this.spine, geo('badge', () => new THREE.CircleGeometry(0.02, 6)), plainMat('#d8b440', 0.3, 0.9), 0.07, 0.43, 0.15);
      // Taschen
      for (const x of [-0.08, 0, 0.08]) add(this.spine, geo('pouch', () => new THREE.BoxGeometry(0.06, 0.08, 0.04)), plainMat(o.vest, 0.85), x, 0.22, 0.155);
    }
    if (o.backpack) add(this.spine, geo('pack', () => { const g = new THREE.BoxGeometry(0.28, 0.36, 0.14); return g; }), plainMat('#4a4a32', 0.9), 0, 0.32, -0.16);
    this.neck = grp(this.spine, 0, 0.56, 0);
    add(this.neck, geo('neck', () => { const g = new THREE.CylinderGeometry(0.052, 0.062, 0.1, 14); g.scale(1, 1, 1.08); g.translate(0, 0.02, 0.004); return g; }), skin);
    this.head = grp(this.neck, 0, 0.075, 0.012);
    const headMesh = add(this.head, headGeo(), skin, 0, 0.08, 0);
    this.buildFace(skin, hairM);
    // Schultern & Arme
    this.arms = [];
    for (const side of [1, -1]) { // 1 = links (+x), -1 = rechts (-x)
      const sh = grp(this.spine, side * (o.female ? 0.175 : 0.195), 0.475, -0.005);
      add(sh, geo('deltoid', () => { const g = new THREE.SphereGeometry(0.058, 14, 10); g.scale(1, 0.85, 1.05); return g; }), top, -0.012 * side, -0.01, 0);
      const upperLen = 0.29, foreLen = 0.26;
      const sleeveLong = o.sleeves === 'long' || o.jacket;
      add(sh, limbGeo(upperLen, 0.056, 0.044), o.sleeves === 'short' && !o.jacket ? shirt : top);
      if (o.sleeves === 'short' && !o.jacket) add(sh, limbGeo(upperLen * 0.55, 0.054, 0.05), shirt); // Ärmelkante
      if (o.sleeves === 'short' && !o.jacket) { add(sh, limbGeo(upperLen, 0.046, 0.04), skin).scale.set(0.98, 1, 0.98); }
      const elbow = grp(sh, 0, -upperLen, 0);
      add(elbow, limbGeo(foreLen, 0.045, 0.031), sleeveLong ? top : skin);
      const hand = grp(elbow, 0, -foreLen, 0);
      add(hand, handGeo(side), o.role === 'soldier' ? plainMat('#2a2a22', 0.8) : skin, 0, 0, 0);
      this.arms.push({ side, sh, elbow, hand, L1: upperLen, L2: foreLen + 0.055 });
    }
    // Beine
    this.legs = [];
    for (const side of [1, -1]) {
      const th = grp(this.hips, side * 0.088, -0.04, 0);
      const tl = 0.45, sl = 0.45;
      add(th, thighGeo(tl), pants);
      const knee = grp(th, 0, -tl, 0);
      add(knee, calfGeo(sl), o.shorts ? skin : pants);
      if (o.shorts) add(th, limbGeo(tl * 0.8, 0.088, 0.07), pants);
      const foot = grp(knee, 0, -sl, 0);
      add(foot, shoeGeo(), shoe);
      this.legs.push({ side, th, knee, foot });
    }
    // Waffen-Pivot (Schulterhöhe, relativ zum Spine)
    this.aimPivot = new THREE.Object3D(); this.aimPivot.position.set(0, 0.45, 0); this.spine.add(this.aimPivot);
    this.finalizeSkin();
  }

  // Alle Teile starr an ihre Knochen binden und zu einem SkinnedMesh verschmelzen
  finalizeSkin() {
    const root = this.root;
    root.updateMatrixWorld(true);
    const bones = []; root.traverse((o) => { if (o.isBone) bones.push(o); });
    const bIdx = new Map(bones.map((b, i) => [b, i]));
    const byMat = new Map();
    for (const p of this.parts) {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      g.applyMatrix4(p.obj.matrixWorld);
      const n = g.attributes.position.count; const bi = bIdx.get(p.obj.parent) ?? 0;
      const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) { si[i * 4] = bi; sw[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
      if (!byMat.has(p.mat)) byMat.set(p.mat, []); byMat.get(p.mat).push(g);
      p.obj.parent.remove(p.obj);
    }
    const mats = [], geos = [];
    for (const [m, list] of byMat) { mats.push(m); geos.push(mergeGeometries(list, false)); list.forEach((g) => g.dispose()); }
    const geo = mergeGeometries(geos, true); geos.forEach((g) => g.dispose());
    geo.computeBoundingSphere(); geo.boundingSphere.radius += 0.6;
    const mesh = new THREE.SkinnedMesh(geo, mats);
    mesh.castShadow = true; mesh.receiveShadow = !this.lite;
    root.add(mesh); mesh.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(bones);
    mesh.bind(skel, mesh.matrixWorld);
    this.mesh = mesh; this.parts = null;
  }

  buildFace(skin, hairM) {
    const o = this.outfit; const h = this.head; const lite = this.lite;
    const add = (g, m, x, y, z) => { const ph = new THREE.Object3D(); ph.position.set(x, y, z); h.add(ph); this.parts.push({ obj: ph, geo: g, mat: m }); return ph; };
    if (!lite) {
      const eyeW = mat('eyeW', () => new THREE.MeshPhysicalMaterial({ color: 0xf4f0ea, roughness: 0.15, clearcoat: 1 }));
      const iris = mat('iris' + (o.skin > '#a' ? 'b' : 'd'), () => new THREE.MeshPhysicalMaterial({ color: pick(['#3a2a1a', '#4a6a8a', '#3a5a3a', '#2a1a10']), roughness: 0.1, clearcoat: 1 }));
      const brow = mat('brow' + o.hairColor, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(o.hairColor).multiplyScalar(0.8), roughness: 0.9 }));
      for (const s of [1, -1]) {
        add(geo('eye', () => new THREE.SphereGeometry(0.0145, 12, 8)), eyeW, s * 0.034, 0.09, 0.077);
        add(geo('iris', () => new THREE.SphereGeometry(0.0075, 10, 6)), iris, s * 0.034, 0.09, 0.09);
        const b = add(geo('brow', () => new THREE.BoxGeometry(0.03, 0.006, 0.008)), brow, s * 0.035, 0.112, 0.088); b.rotation.z = s * -0.12;
        const ear = add(geo('ear', () => { const g = new THREE.SphereGeometry(0.022, 8, 6); g.scale(0.4, 1, 0.75); return g; }), skin, s * 0.088, 0.075, -0.005);
      }
      const nose = add(geo('nose', () => { const g = new THREE.ConeGeometry(0.014, 0.045, 4); g.rotateX(-Math.PI * 0.5 + 0.35); g.rotateY(Math.PI / 4); return g; }), skin, 0, 0.068, 0.094);
      const lipM = mat('lip' + o.skin, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(o.skin).lerp(new THREE.Color('#a04848'), o.female ? 0.5 : 0.3), roughness: 0.4 }));
      add(geo('lips', () => { const g = new THREE.CapsuleGeometry(0.007, 0.024, 2, 6); g.rotateZ(Math.PI / 2); return g; }), lipM, 0, 0.032, 0.083);
      if (o.beard) add(geo('beard', () => { const g = new THREE.SphereGeometry(0.1, 18, 10, -Math.PI * 0.42, Math.PI * 0.84, Math.PI * 0.6, Math.PI * 0.32); g.scale(0.86, 1.18, 1.04); return g; }), mat('beard' + o.hairColor, () => new THREE.MeshStandardMaterial({ color: new THREE.Color(o.hairColor).multiplyScalar(1.2), roughness: 1 })), 0, 0.082, 0.004);
      if (o.glasses) {
        const gm = plainMat('#111', 0.3, 0.6);
        for (const s of [1, -1]) add(geo('lens', () => { const g = new THREE.TorusGeometry(0.017, 0.003, 4, 12); return g; }), gm, s * 0.034, 0.09, 0.095);
        add(geo('bridge', () => new THREE.BoxGeometry(0.03, 0.003, 0.003)), gm, 0, 0.093, 0.097);
      }
    }
    // Haare
    const hair = o.hair;
    if (hair !== 'bald' && o.hat !== 'helmet') {
      const cap = hair === 'buzz' ? 0.103 : 0.108;
      add(geo('hair' + hair, () => {
        const g = new THREE.SphereGeometry(cap, 24, 14, 0, Math.PI * 2, 0, hair === 'buzz' ? Math.PI * 0.5 : Math.PI * 0.6);
        g.rotateX(-0.42); // Stirn frei, Hinterkopf bedeckt
        g.scale(0.9, 1.15, 1.05);
        const p = g.attributes.position;
        for (let i = 0; i < p.count; i++) { const y = p.getY(i), z = p.getZ(i); if (z > 0.04 && y < 0.05) p.setZ(i, z * 0.9); }
        g.computeVertexNormals();
        return g;
      }), hairM, 0, 0.09, -0.012);
      if (hair === 'long' || hair === 'ponytail') {
        add(geo('hairlong', () => { const g = new THREE.CylinderGeometry(0.095, 0.075, 0.22, 14, 1, true, Math.PI * 0.6, Math.PI * 1.8); g.scale(0.95, 1, 0.9); return g; }), hairM, 0, 0.0, -0.012);
      }
      if (hair === 'bun') add(geo('bun', () => new THREE.SphereGeometry(0.04, 10, 8)), hairM, 0, 0.17, -0.07);
      if (hair === 'ponytail') { const p = add(geo('pony', () => { const g = new THREE.CapsuleGeometry(0.025, 0.12, 4, 8); return g; }), hairM, 0, 0.06, -0.12); p.rotation.x = 0.3; }
    }
    if (hair === 'cap' && !o.hat) o.hat = 'cap';
    if (o.hat === 'cap' || o.hat === 'police') {
      const cm = o.hat === 'police' ? plainMat('#141a28', 0.7) : plainMat(pick(['#a01818', '#1a1a1a', '#203a6a', '#e0e0e0']), 0.8);
      add(geo('capdome', () => { const g = new THREE.SphereGeometry(0.112, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5); g.scale(0.92, 0.9, 1.04); return g; }), cm, 0, 0.115, -0.004);
      const brim = add(geo('brim', () => { const g = new THREE.CylinderGeometry(0.08, 0.08, 0.008, 16, 1, false, -Math.PI / 2, Math.PI); g.scale(1, 1, 0.9); return g; }), cm, 0, 0.118, 0.06);
      brim.rotation.x = 0.12;
      if (o.hat === 'police') add(geo('capbadge', () => new THREE.CircleGeometry(0.012, 6)), plainMat('#d8b440', 0.3, 0.9), 0, 0.16, 0.1);
    }
    if (o.hat === 'helmet') {
      const hm = camoMat();
      add(geo('helmet', () => { const g = new THREE.SphereGeometry(0.125, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.56); g.scale(0.95, 0.95, 1.05); return g; }), hm, 0, 0.1, -0.005);
      add(geo('strap', () => { const g = new THREE.TorusGeometry(0.095, 0.005, 4, 16, Math.PI); g.rotateY(Math.PI / 2); g.rotateX(Math.PI); return g; }), plainMat('#222', 0.8), 0, 0.09, 0.01);
    }
  }


  // ---------- Waffen ----------
  setWeapon(id) {
    if (this.weaponModel) { this.weaponModel.parent?.remove(this.weaponModel); this.weaponModel = null; }
    this.weapon = id && WEAPONS[id] ? WEAPONS[id] : null;
    if (!this.weapon || this.weapon.melee || this.weapon.thrown) return;
    this.weaponModel = createWeaponModel(id);
    this.aimPivot.add(this.weaponModel);
  }
  startReload(dur) { this.reloadT = 0; this.reloadDur = dur; }
  fireKick(amount = 1) { this.recoil = Math.min(1.6, this.recoil + amount); this.muzzleT = 0.05; }
  muzzleWorld(out = new THREE.Vector3()) {
    if (!this.weaponModel) return this.head.getWorldPosition(out);
    return this.weaponModel.userData.muzzle.getWorldPosition(out);
  }
  muzzleDir(out = new THREE.Vector3()) {
    if (!this.weaponModel) return out.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    return out.set(0, 0, 1).applyQuaternion(this.weaponModel.getWorldQuaternion(_q1));
  }

  // ---------- Treffer ----------
  hitReact(dirX, dirZ, amount = 1) {
    // Rumpf wird in Schussrichtung geschoben (Lokalraum)
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    const lx = dirX * c - dirZ * s, lz = dirX * s + dirZ * c;
    this.flinchV.x += lz * 6 * amount; this.flinchV.y += -lx * 6 * amount;
  }
  kill(dirX = 0, dirZ = 1) {
    if (this.dead) return; this.dead = true; this.deathT = 0; this.health = 0;
    // Fällt in Richtung des Treffers
    const c = Math.cos(-this.yaw), s = Math.sin(-this.yaw);
    const lz = dirX * s + dirZ * c;
    this.deathDir = lz >= 0 ? -1 : 1; // -1 rückwärts, 1 vorwärts
    this.deathVariant = Math.floor(Math.random() * 3);
    this.deathSide = Math.random() < 0.5 ? -1 : 1;
    this.aim = false;
  }

  // Strahl gegen vereinfachte Körperform (Kapseln für Kopf / Rumpf / Beine)
  rayHit(o, d, maxT) {
    if (this.dead || !this.root.visible) return null;
    const p = this.root.position; const sc = this.root.scale.x;
    // grober Test gegen vertikalen Zylinder
    const segs = this.seated ? [] : [
      { y0: 1.48 * sc, y1: 1.78 * sc, r: 0.13, part: 'head' },
      { y0: 0.9 * sc, y1: 1.5 * sc, r: 0.24, part: 'body' },
      { y0: 0.0, y1: 0.95 * sc, r: 0.2, part: 'legs' },
    ];
    let best = null;
    for (const s of segs) {
      // Mittelpunkt der Kapsel kann (beim Zielen/Laufen) leicht versetzt sein; wir nehmen die Wurzelposition
      const cx = s.part === 'head' ? this.headCenter().x : p.x, cz = s.part === 'head' ? this.headCenter().z : p.z;
      const ox = o.x - cx, oz = o.z - cz;
      const a = d.x * d.x + d.z * d.z, b = 2 * (ox * d.x + oz * d.z), c = ox * ox + oz * oz - s.r * s.r;
      const disc = b * b - 4 * a * c; if (disc < 0 || a < 1e-9) continue;
      const sq = Math.sqrt(disc); let t = (-b - sq) / (2 * a); if (t < 0) t = (-b + sq) / (2 * a);
      if (t < 0 || t > maxT) continue;
      const y = o.y + d.y * t - p.y;
      if (y < s.y0 || y > s.y1) continue;
      if (!best || t < best.t) best = { t, part: s.part };
    }
    return best;
  }
  headCenter() { if (!this._hc) this._hc = new THREE.Vector3(); return this.head.getWorldPosition(this._hc); }

  // ---------- Animation ----------
  update(dt) {
    this.time += dt;
    const sp = this.speed;
    // Federnde Trefferreaktion
    this.flinchV.x += -this.flinch.x * 60 * dt - this.flinchV.x * 10 * dt;
    this.flinchV.y += -this.flinch.y * 60 * dt - this.flinchV.y * 10 * dt;
    this.flinch.x += this.flinchV.x * dt; this.flinch.y += this.flinchV.y * dt;
    this.root.rotation.y = this.yaw;

    if (this.dead) { this.animateDeath(dt); return; }
    if (this.seated) { this.animateSeated(dt); return; }

    // Gangzyklus
    const run = clamp((sp - 2.2) / 3, 0, 1), sprint = clamp((sp - 5.5) / 2, 0, 1);
    const stepLen = lerp(0.7, 1.25, run) + sprint * 0.35;
    this.phase += dt * Math.PI * sp / stepLen;
    const ph = this.phase;
    const move = clamp(sp / 1.2, 0, 1);
    const thighA = lerp(0.42, 0.75, run) + sprint * 0.2;
    const kneeA = lerp(0.65, 1.35, run) + sprint * 0.2;
    const armA = lerp(0.28, 0.75, run * run) + sprint * 0.25;
    const breathe = Math.sin(this.time * 1.7) * 0.012;

    // Becken
    const bob = move * (lerp(0.025, 0.055, run)) * Math.cos(ph * 2);
    let hipY = 0.98 + bob - move * run * 0.04;
    if (this.crouch) hipY -= 0.3;
    this.hips.position.y = damp(this.hips.position.y, hipY, 20, dt);
    this.hips.rotation.set(0, Math.sin(ph) * 0.12 * move, Math.sin(ph) * 0.045 * move + (1 - move) * Math.sin(this.time * 0.6) * 0.02);
    // Wirbelsäule
    const lean = move * (0.06 + run * 0.18 + sprint * 0.1);
    this.spine.rotation.set(lean + breathe + this.flinch.x * 0.3 + (this.crouch ? 0.25 : 0), -Math.sin(ph) * 0.18 * move + this.flinch.y * 0.2, -Math.sin(ph) * 0.03 * move);
    this.spine.scale.set(1 + breathe * 0.5, 1, 1 + breathe);
    // Beine
    for (const L of this.legs) {
      const p = ph + (L.side > 0 ? 0 : Math.PI);
      let hip = -Math.sin(p) * thighA * move;
      let knee = (Math.max(0, Math.cos(p)) * kneeA + 0.08) * move + (1 - move) * 0.03;
      let foot = (-hip * 0.3 - knee * 0.35) * move + Math.max(0, -Math.cos(p)) * 0.3 * move * run;
      if (this.crouch) { hip -= 0.9; knee += 1.4; foot -= 0.5; }
      if (this.airborne) { hip = -0.6 + (L.side > 0 ? 0.2 : -0.3); knee = 1.0; foot = 0.2; }
      L.th.rotation.set(hip, 0, L.side * 0.02 * (1 - move));
      L.knee.rotation.set(knee, 0, 0);
      L.foot.rotation.set(foot, 0, 0);
    }
    // Kopf
    this.neck.rotation.set(-lean * 0.6, 0, 0);
    this.headLook = damp(this.headLook, clamp(this.lookYaw, -1.1, 1.1), 6, dt);
    this.head.rotation.set(-this.pitch * 0.5 * this.aimBlend + Math.sin(this.time * 0.9) * 0.02, this.headLook + Math.sin(this.time * 0.35) * 0.08 * (1 - move), 0);

    // Arme (Grundanimation)
    for (const A of this.arms) {
      const p = ph + (A.side > 0 ? Math.PI : 0);
      const swing = -Math.sin(p) * armA * move;
      A.sh.rotation.set(-swing * -1 + breathe, 0, A.side * (0.09 + run * 0.05));
      A.elbow.rotation.set(-(0.12 + move * 0.12 + run * run * 1.05) - Math.max(0, Math.sin(p)) * 0.3 * run, 0, 0);
      A.hand.rotation.set(0, 0, 0);
      A.sh.quaternion.setFromEuler(A.sh.rotation); A.elbow.quaternion.setFromEuler(A.elbow.rotation);
    }
    if (this.airborne) for (const A of this.arms) { A.sh.rotation.set(-0.6, 0, A.side * 0.5); A.sh.quaternion.setFromEuler(A.sh.rotation); }

    // Waffenhaltung mit IK
    this.animateWeapon(dt, move, ph);
    this.root.updateMatrixWorld();
  }

  animateWeapon(dt, move, ph) {
    const w = this.weapon;
    const target = this.aim ? 1 : 0;
    this.aimBlend = damp(this.aimBlend, target, 12, dt);
    this.recoil = damp(this.recoil, 0, 14, dt);
    if (!w || w.melee || w.thrown || !this.weaponModel) {
      if (w && w.melee && this.punchT >= 0) this.animatePunch(dt);
      return;
    }
    const pose = w.pose; const ab = this.aimBlend;
    // Nachladen
    let reload = 0;
    if (this.reloadT >= 0) {
      this.reloadT += dt; const t = this.reloadT / this.reloadDur;
      if (t >= 1) this.reloadT = -1; else reload = Math.sin(t * Math.PI);
    }
    const wm = this.weaponModel;
    const rx = lerp(pose.relaxed.rot, pose.aim.rot, ab) - this.pitch * ab;
    // Pivot dreht mit Zielneigung
    this.aimPivot.rotation.set(0, 0, 0);
    // Ausgleich der Rumpfrotation (damit die Waffe in Blickrichtung zeigt)
    this.aimPivot.rotation.y = -this.spine.rotation.y * ab - this.hips.rotation.y * ab;
    const P = _v1.set(lerp(pose.relaxed.p[0], pose.aim.p[0], ab), lerp(pose.relaxed.p[1], pose.aim.p[1], ab), lerp(pose.relaxed.p[2], pose.aim.p[2], ab));
    // Schwenken beim Gehen
    const sway = (1 - ab * 0.8) * move;
    P.y += Math.abs(Math.sin(ph)) * 0.015 * sway; P.x += Math.sin(ph) * 0.01 * sway;
    // Zielen nach oben/unten: Waffe um Schulter rotieren
    const pitchA = this.pitch * ab;
    const cy = Math.cos(pitchA), sy = Math.sin(pitchA);
    const py = P.y * cy + P.z * sy, pz = -P.y * sy + P.z * cy; P.y = py; P.z = pz;
    // Rückstoß
    P.z -= this.recoil * w.kick * 0.06; P.y += this.recoil * w.kick * 0.01;
    // Nachladen: Waffe kippen und senken
    P.y -= reload * 0.08; P.z -= reload * 0.05;
    wm.position.copy(P);
    wm.rotation.set(rx - this.recoil * w.kick * 0.12 + reload * 0.5, 0, reload * 0.6);
    // Magazin bewegen
    const mag = wm.userData.mag; let magOff = 0;
    if (mag && this.reloadT >= 0) {
      const t = this.reloadT / this.reloadDur;
      magOff = t < 0.25 ? t / 0.25 : t < 0.5 ? 1 : t < 0.8 ? 1 - (t - 0.5) / 0.3 : 0;
      mag.position.copy(mag.userData.rest).add(_v3.set(0, -0.35 * magOff, -0.05 * magOff));
      mag.visible = !(t > 0.25 && t < 0.4);
    } else if (mag) { mag.position.copy(mag.userData.rest); mag.visible = true; }
    // Verschluss/Schlitten-Animation
    const slide = wm.userData.slide; if (slide) slide.position.z = slide.userData.rest - Math.min(1, this.recoil * 1.5) * 0.03;
    wm.updateMatrixWorld(true);
    // IK für beide Hände
    const right = this.arms[1], left = this.arms[0];
    const gripR = wm.userData.gripR.getWorldPosition(_v2);
    this.solveArmIK(right, gripR, 1);
    const useLeft = pose.twoHand || ab > 0.3 || this.reloadT >= 0;
    if (useLeft) {
      let gl;
      if (this.reloadT >= 0 && mag && magOff > 0.05) gl = mag.getWorldPosition(_v2);
      else gl = wm.userData.gripL.getWorldPosition(_v2);
      this.solveArmIK(left, gl, pose.twoHand ? 1 : clamp((ab - 0.3) * 3, 0, 1));
    }
  }

  // Zwei-Knochen-IK (Analytisch) im Spine-Raum
  solveArmIK(A, targetWorld, weight) {
    if (weight <= 0.001) return;
    const T = this.spine.worldToLocal(_v3.copy(targetWorld));
    const S = A.sh.position;
    const d = T.clone().sub(S);
    let dist = d.length(); const L1 = A.L1, L2 = A.L2;
    dist = clamp(dist, Math.abs(L1 - L2) + 0.01, L1 + L2 - 0.002);
    const dir = d.normalize();
    const cosA = clamp((L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist), -1, 1);
    const angA = Math.acos(cosA);
    const pole = new THREE.Vector3(A.side * 0.6, -1, -0.4).normalize();
    const n = new THREE.Vector3().crossVectors(dir, pole);
    if (n.lengthSq() < 1e-6) n.set(1, 0, 0); n.normalize();
    const upperDir = dir.clone().applyAxisAngle(n, angA);
    const elbowPos = S.clone().addScaledVector(upperDir, L1);
    const lowerDir = T.clone().sub(elbowPos).normalize();
    _q1.setFromUnitVectors(DOWN, upperDir);
    // Elbogen in Schulter-Lokalraum
    const lowerLocal = lowerDir.applyQuaternion(_q2.copy(_q1).invert());
    const qe = new THREE.Quaternion().setFromUnitVectors(DOWN, lowerLocal);
    A.sh.quaternion.slerp(_q1, weight);
    A.elbow.quaternion.slerp(qe, weight);
  }

  animatePunch(dt) {
    this.punchT += dt; const t = this.punchT / 0.35;
    if (t >= 1) { this.punchT = -1; return; }
    const A = this.arms[this.punchSide > 0 ? 0 : 1];
    const k = t < 0.4 ? t / 0.4 : 1 - (t - 0.4) / 0.6;
    A.sh.rotation.set(-1.5 * k, 0, A.side * 0.1); A.sh.quaternion.setFromEuler(A.sh.rotation);
    A.elbow.rotation.set(-1.6 * (1 - k) - 0.1, 0, 0); A.elbow.quaternion.setFromEuler(A.elbow.rotation);
    this.spine.rotation.y += -A.side * 0.35 * k;
  }
  punch() { this.punchT = 0; this.punchSide = this.punchSide > 0 ? -1 : 1; }

  animateSeated(dt) {
    this.hips.position.set(0, 0.5, 0); this.hips.rotation.set(0, 0, 0);
    this.spine.rotation.set(-0.12, 0, 0);
    for (const L of this.legs) { L.th.rotation.set(-1.45, 0, L.side * 0.08); L.knee.rotation.set(1.35, 0, 0); L.foot.rotation.set(-0.1, 0, 0); }
    const steer = this.steer || 0;
    for (const A of this.arms) {
      A.sh.rotation.set(-1.0 + A.side * steer * 0.25, 0, A.side * 0.18); A.elbow.rotation.set(-0.7, 0, 0);
      A.sh.quaternion.setFromEuler(A.sh.rotation); A.elbow.quaternion.setFromEuler(A.elbow.rotation);
    }
    this.head.rotation.set(0, steer * 0.3, 0);
    if (this.weaponModel) this.weaponModel.visible = false;
  }

  animateDeath(dt) {
    this.deathT += dt;
    const t = clamp(this.deathT / 0.9, 0, 1);
    // Fall mit leichtem Aufprall
    const e = t < 0.75 ? Math.pow(t / 0.75, 2) : 1 - Math.sin((t - 0.75) / 0.25 * Math.PI) * 0.06;
    const dir = this.deathDir; const v = this.deathVariant;
    if (v === 2 && this.deathT < 0.5) {
      // zuerst auf die Knie sacken
      const k = this.deathT / 0.5;
      this.hips.position.y = lerp(0.98, 0.55, k);
      for (const L of this.legs) { L.th.rotation.set(-0.3 * k, 0, 0); L.knee.rotation.set(1.6 * k, 0, 0); }
      this.spine.rotation.set(0.3 * k, 0, 0);
      return;
    }
    const tt = v === 2 ? clamp((this.deathT - 0.5) / 0.6, 0, 1) : e;
    this.hips.position.y = lerp(v === 2 ? 0.55 : 0.98, 0.14, tt);
    this.hips.rotation.set(dir * -1.5 * tt * -1, 0, this.deathSide * 0.25 * tt);
    this.hips.position.z = -dir * 0.6 * tt * -1;
    this.spine.rotation.set(dir * 0.1 * tt, this.deathSide * 0.3 * tt, 0);
    this.neck.rotation.set(0, 0, 0);
    this.head.rotation.set(0.3 * tt * dir, this.deathSide * 0.7 * tt, 0);
    for (const L of this.legs) {
      L.th.rotation.set(lerp(L.th.rotation.x, (L.side === this.deathSide ? -0.35 : 0.1) * dir * -1, tt), 0, L.side * 0.15 * tt);
      L.knee.rotation.set(lerp(L.knee.rotation.x, L.side === this.deathSide ? 0.5 : 0.1, tt), 0, 0);
    }
    for (const A of this.arms) {
      A.sh.rotation.set(-dir * 0.4 * tt * (A.side === this.deathSide ? 2 : 1) * -1, 0, A.side * (0.3 + tt * 1.0)); A.sh.quaternion.setFromEuler(A.sh.rotation);
      A.elbow.rotation.set(-0.3 * tt, 0, 0); A.elbow.quaternion.setFromEuler(A.elbow.rotation);
    }
    if (this.weaponModel && !this.weaponDropped && t > 0.3) this.dropWeapon();
  }
  dropWeapon() {
    this.weaponDropped = true;
    const wm = this.weaponModel; if (!wm) return;
    const pos = wm.getWorldPosition(new THREE.Vector3());
    const scene = this.root.parent; if (!scene) return;
    scene.attach(wm);
    this.droppedWeapon = { model: wm, vy: 1, pos, id: this.weapon?.id };
  }
}
