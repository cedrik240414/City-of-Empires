// Fahrzeuge: Modelle + Physik (Autos, Panzer, Hubschrauber)
import * as THREE from 'three';
import * as TX from './textures.js';
import { G } from './state.js';
import { clamp, lerp, damp, rand, pick, wrapAngle } from './util.js';
import { groundY } from './layout.js';
import { mergeByMaterial } from './merge.js';

export const CAR_TYPES = {
  sedan:  { name: 'Imperia Sedan', L: 4.7, W: 1.85, H: 1.45, wb: 2.8, wr: 0.34, maxSpeed: 52, accel: 8.5, brake: 16, grip: 9, mass: 1500, health: 1000, colors: [0x9a1b1b, 0x1d2f55, 0xdddddd, 0x1a1a1a, 0x6c6f72, 0x2f4a32, 0x8a7a5a, 0xb8b8b8] },
  sports: { name: 'Vortex GT', L: 4.5, W: 1.98, H: 1.2, wb: 2.68, wr: 0.35, maxSpeed: 82, accel: 15, brake: 22, grip: 13, mass: 1350, health: 850, colors: [0xd02010, 0xf0b000, 0x111111, 0x1a4aa0, 0xf2f2f2, 0x1a8a5a] },
  suv:    { name: 'Atlas SUV', L: 4.9, W: 2.0, H: 1.82, wb: 2.9, wr: 0.4, maxSpeed: 47, accel: 7.5, brake: 15, grip: 8.5, mass: 2200, health: 1300, colors: [0x1a1a1a, 0xeeeeee, 0x3a3f44, 0x23364f, 0x5a1a1a] },
  taxi:   { name: 'Taxi', L: 4.7, W: 1.85, H: 1.45, wb: 2.8, wr: 0.34, maxSpeed: 50, accel: 8, brake: 16, grip: 9, mass: 1500, health: 1000, colors: [0xf2c200] },
  police: { name: 'Polizei Interceptor', L: 4.8, W: 1.9, H: 1.5, wb: 2.85, wr: 0.35, maxSpeed: 62, accel: 11, brake: 20, grip: 10.5, mass: 1700, health: 1400, colors: [0x0c0c0c] },
  van:    { name: 'Kurier-Transporter', L: 5.3, W: 2.05, H: 2.3, wb: 3.3, wr: 0.38, maxSpeed: 40, accel: 6, brake: 12, grip: 7.5, mass: 2600, health: 1400, colors: [0xffffff, 0xd8d8d8, 0x2a4a7a] },
  jeep:   { name: 'Militär-Geländewagen', L: 4.6, W: 2.1, H: 1.9, wb: 2.9, wr: 0.44, maxSpeed: 44, accel: 9, brake: 16, grip: 10, mass: 2400, health: 2000, colors: [0x4f5536], military: true },
};

let MAT = null;
function mats() {
  if (MAT) return MAT;
  MAT = {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x0b1218, metalness: 0.1, roughness: 0.04, transparent: true, opacity: 0.72, clearcoat: 1, envMapIntensity: 1.5 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xdddddd, metalness: 1, roughness: 0.12 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.9 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.55, metalness: 0.2 }),
    rim: new THREE.MeshStandardMaterial({ color: 0xb8bcc0, metalness: 0.95, roughness: 0.22 }),
    darkRim: new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.35 }),
    interior: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.85 }),
    head: new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfff4dd, emissiveIntensity: 0.2, roughness: 0.05, metalness: 0.3 }),
    tail: new THREE.MeshStandardMaterial({ color: 0x550000, emissive: 0xff0a00, emissiveIntensity: 0.3, roughness: 0.15 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x777777, metalness: 0.9, roughness: 0.5 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x001040, emissive: 0x0050ff, emissiveIntensity: 0 }),
    red: new THREE.MeshStandardMaterial({ color: 0x400000, emissive: 0xff1010, emissiveIntensity: 0 }),
    taxiSign: new THREE.MeshStandardMaterial({ map: TX.textTexture('TAXI', { w: 128, h: 48, bg: '#f2c200', fg: '#111', font: 'bold 34px Arial' }), emissive: 0xffdd55, emissiveIntensity: 0.2 }),
    livery: new THREE.MeshStandardMaterial({ map: TX.policeLiveryTexture(), roughness: 0.3, metalness: 0.3, transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }),
    camo: new THREE.MeshStandardMaterial({ map: TX.camoTexture().map, roughness: 0.8 }),
    tread: (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#222'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#3a3a3a'; for (let i = 0; i < 64; i += 16) x.fillRect(0, i, 64, 9); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return new THREE.MeshStandardMaterial({ map: t, roughness: 0.8, metalness: 0.5 }); })(),
  };
  return MAT;
}
export function vehicleMaterials() { return mats(); }
const paintCache = new Map();
function paint(color, military) {
  const k = color + (military ? 'm' : '');
  if (!paintCache.has(k)) paintCache.set(k, military
    ? new THREE.MeshStandardMaterial({ map: TX.camoTexture(['#4f5536', '#3c4128', '#6b6646', '#2b2d20']).map, roughness: 0.85, metalness: 0.1 })
    : new THREE.MeshPhysicalMaterial({ color, metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06 }));
  return paintCache.get(k);
}

// Seitenprofil -> extrudierter Körper (x = vorne, y = oben), Breite in z, danach gedreht
function extrudeProfile(pts, width, bevel = 0.06, holes = []) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) { const p = pts[i]; if (p.arc) s.absarc(p.arc[0], p.arc[1], p.arc[2], Math.PI, 0, true); else s.lineTo(p[0], p[1]); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: width - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 14 });
  g.translate(0, 0, -(width - bevel * 2) / 2);
  g.rotateY(-Math.PI / 2); // Profil-x -> Welt-z(vorne)
  g.computeVertexNormals();
  return g;
}

function wheelMesh(r, w, rimMat, military) {
  const g = new THREE.Group();
  const prof = [];
  const n = 10;
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; prof.push(new THREE.Vector2(r - w * 0.18 + Math.cos(a) * w * 0.18 * 1.0, Math.sin(a) * w / 2)); }
  prof.unshift(new THREE.Vector2(r * 0.66, -w / 2)); prof.push(new THREE.Vector2(r * 0.66, w / 2));
  const tg = new THREE.LatheGeometry(prof, 24); tg.rotateZ(Math.PI / 2);
  const tire = new THREE.Mesh(tg, mats().rubber); tire.castShadow = true; g.add(tire);
  const rim = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.66, r * 0.66, w * 0.82, 20), rimMat); rim.rotation.z = Math.PI / 2; g.add(rim);
  const face = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 0.9, 10), mats().chrome); face.rotation.z = Math.PI / 2; g.add(face);
  const spokes = military ? 0 : 5;
  for (let i = 0; i < spokes; i++) { const sp = new THREE.Mesh(new THREE.BoxGeometry(w * 0.88, r * 0.12, r * 1.15), rimMat); sp.rotation.x = i / spokes * Math.PI; g.add(sp); }
  const dark = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w * 0.84, 20), mats().trim); dark.rotation.z = Math.PI / 2; g.add(dark);
  dark.scale.set(1, 0.98, 1);
  return g;
}

export function buildCarModel(type, color) {
  const T = CAR_TYPES[type]; const M = mats();
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body); // Karosserie (federt)
  const L = T.L, W = T.W, H = T.H, l2 = L / 2, wbh = T.wb / 2, wr = T.wr;
  const pm = paint(color, T.military);
  const by = wr * 0.85; // Bodenhöhe
  let cabin, belt;
  const arch = (cx) => ({ arc: [cx, by + 0.02, wr + 0.09] });
  // Profile
  let lower, glass, roofY, aBase, aTop, cTop, cBase;
  if (type === 'sports') {
    belt = 0.82;
    lower = [[-l2, by + 0.1], [-wbh - wr - 0.09, by + 0.02], arch(-wbh), [wbh - wr - 0.09, by + 0.02], arch(wbh), [l2 - 0.05, by + 0.04], [l2, 0.5], [l2 - 0.15, 0.7], [0.75, belt], [-1.3, belt + 0.04], [-l2 + 0.05, 0.85], [-l2, 0.6]];
    aBase = [0.75, belt]; aTop = [-0.05, H]; cTop = [-0.75, H - 0.02]; cBase = [-1.5, belt + 0.03];
  } else if (type === 'suv' || type === 'jeep') {
    belt = 1.15;
    lower = [[-l2, by + 0.12], [-wbh - wr - 0.09, by + 0.02], arch(-wbh), [wbh - wr - 0.09, by + 0.02], arch(wbh), [l2 - 0.05, by + 0.08], [l2, 0.75], [l2 - 0.05, 1.05], [1.1, belt], [-l2 + 0.05, belt], [-l2, 0.9]];
    aBase = [1.1, belt]; aTop = [0.55, H]; cTop = [-l2 + 0.15, H]; cBase = [-l2 + 0.08, belt];
  } else if (type === 'van') {
    belt = 1.2;
    lower = [[-l2, by + 0.15], [-wbh - wr - 0.09, by + 0.02], arch(-wbh), [wbh - wr - 0.09, by + 0.02], arch(wbh), [l2 - 0.05, by + 0.1], [l2, 0.8], [l2 - 0.15, 1.15], [1.6, belt], [-l2, belt + 0.05], [-l2, 0.9]];
    aBase = [1.6, belt]; aTop = [1.0, H]; cTop = [-l2, H]; cBase = [-l2, belt];
  } else {
    belt = 0.98;
    lower = [[-l2, by + 0.12], [-wbh - wr - 0.09, by + 0.02], arch(-wbh), [wbh - wr - 0.09, by + 0.02], arch(wbh), [l2 - 0.05, by + 0.06], [l2, 0.6], [l2 - 0.08, 0.82], [0.95, belt], [-1.55, belt + 0.02], [-l2 + 0.08, 0.98], [-l2, 0.68]];
    aBase = [0.95, belt]; aTop = [0.22, H]; cTop = [-0.85, H]; cBase = [-1.62, belt + 0.02];
  }
  const lowerG = extrudeProfile(lower, W, 0.08);
  const bm = new THREE.Mesh(lowerG, pm); bm.castShadow = true; bm.receiveShadow = true; body.add(bm);
  // Kabine aus Glas
  const cab = [[aBase[0] + 0.02, aBase[1] - 0.02], aTop, cTop, [cBase[0] - 0.02, cBase[1] - 0.02]];
  const glassG = extrudeProfile(cab, W * 0.86, 0.05);
  const gm = new THREE.Mesh(glassG, M.glass); body.add(gm);
  // Dach & Säulen
  const roofLen = aTop[0] - cTop[0];
  const roof = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.06, roofLen + 0.06), pm); roof.position.set(0, H + 0.01, (aTop[0] + cTop[0]) / 2); roof.castShadow = true; body.add(roof);
  const pillar = (p0, p1, x) => {
    const dx = p1[0] - p0[0], dy = p1[1] - p0[1]; const len = Math.hypot(dx, dy);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, len, 0.1), pm);
    m.position.set(x, (p0[1] + p1[1]) / 2, (p0[0] + p1[0]) / 2); m.rotation.x = Math.atan2(dx, dy) * 1; body.add(m); m.castShadow = true;
  };
  for (const s of [1, -1]) {
    const x = s * W * 0.43;
    pillar(aBase, aTop, x); pillar(cBase, cTop, x);
    if (type !== 'sports') { const bx = lerp(aTop[0], cTop[0], 0.45); pillar([bx + 0.05, belt], [bx, H], x); }
    // Spiegel
    const mir = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.08), pm); mir.position.set(s * (W / 2 + 0.08), belt + 0.08, aBase[0] - 0.15); body.add(mir);
    const mg = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.09), M.chrome); mg.position.set(s * (W / 2 + 0.08), belt + 0.08, aBase[0] - 0.195); mg.rotation.y = Math.PI; body.add(mg);
    // Türgriffe & Fugen
    for (const z of [aBase[0] - 0.55, lerp(aTop[0], cTop[0], 0.45) - 0.55]) {
      if (type === 'sports' && z < 0) continue;
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.18), M.chrome); h.position.set(s * (W / 2 + 0.005), belt - 0.12, z); body.add(h);
    }
    const seam = new THREE.Mesh(new THREE.BoxGeometry(0.01, belt - by - 0.15, 0.012), M.trim); seam.position.set(s * (W / 2 + 0.002), (belt + by) / 2, lerp(aTop[0], cTop[0], 0.45) + 0.03); if (type !== 'sports') body.add(seam);
    // Scheinwerfer / Rückleuchten
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.08), M.head); hl.position.set(s * (W / 2 - 0.3), type === 'suv' || type === 'jeep' || type === 'van' ? 0.88 : 0.68, l2 - 0.04); body.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.12, 0.06), M.tail); tl.position.set(s * (W / 2 - 0.28), type === 'van' ? 1.0 : 0.82, -l2 + 0.02); body.add(tl); tl.userData.tail = true;
    // Seitenschweller
    const sk = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, T.wb - wr * 2 - 0.25), M.trim); sk.position.set(s * (W / 2 - 0.02), by + 0.08, 0); body.add(sk);
  }
  // Kühlergrill, Stoßstangen, Kennzeichen
  const grill = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.18, 0.04), M.trim); grill.position.set(0, type === 'suv' || type === 'jeep' ? 0.85 : 0.55, l2 + 0.005); body.add(grill);
  for (let i = 0; i < 4; i++) { const sl = new THREE.Mesh(new THREE.BoxGeometry(W * 0.48, 0.012, 0.02), M.chrome); sl.position.set(0, grill.position.y - 0.06 + i * 0.04, l2 + 0.02); body.add(sl); }
  const plateT = TX.plateTexture('CE ' + Math.floor(rand(100, 999)) + String.fromCharCode(65 + Math.floor(rand(0, 26))));
  const plateM = new THREE.MeshStandardMaterial({ map: plateT, roughness: 0.4 });
  for (const z of [l2 + 0.03, -l2 - 0.03]) { const pl = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.12), plateM); pl.position.set(0, 0.42, z); if (z < 0) pl.rotation.y = Math.PI; body.add(pl); }
  const bumpF = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.16, 0.12), T.military ? M.trim : pm); bumpF.position.set(0, by + 0.12, l2 - 0.04); body.add(bumpF);
  const bumpR = new THREE.Mesh(new THREE.BoxGeometry(W * 0.98, 0.16, 0.12), T.military ? M.trim : pm); bumpR.position.set(0, by + 0.12, -l2 + 0.04); body.add(bumpR);
  const ex = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.2, 8), M.chrome); ex.rotation.x = Math.PI / 2; ex.position.set(-W * 0.3, by + 0.05, -l2 - 0.02); body.add(ex);
  // Innenraum
  const dash = new THREE.Mesh(new THREE.BoxGeometry(W * 0.84, 0.18, 0.4), M.interior); dash.position.set(0, belt - 0.05, aBase[0] - 0.25); body.add(dash);
  for (const s of [1, -1]) {
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.12, 0.5), M.interior); seat.position.set(s * W * 0.22, by + 0.35, aBase[0] - 1.05); body.add(seat);
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.65, 0.12), M.interior); back.position.set(s * W * 0.22, by + 0.68, aBase[0] - 1.32); back.rotation.x = -0.15; body.add(back);
    const hr = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.1), M.interior); hr.position.set(s * W * 0.22, by + 1.08, aBase[0] - 1.38); body.add(hr);
  }
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.022, 8, 20), M.trim); sw.position.set(W * 0.22, belt + 0.05, aBase[0] - 0.55); sw.rotation.x = -0.4; body.add(sw);
  root.userData.steeringWheel = sw;
  // Spezialausstattung
  if (type === 'taxi') { const s = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.22, 0.28), M.taxiSign); s.position.set(0, H + 0.14, (aTop[0] + cTop[0]) / 2); body.add(s); }
  if (type === 'police') {
    // Lackierung: Weiße Türen über Folie
    for (const s of [1, -1]) {
      const lv = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 0.55), M.livery); lv.position.set(s * (W / 2 + 0.012), (belt + by) / 2 + 0.06, 0.1); lv.rotation.y = s * Math.PI / 2; body.add(lv);
    }
    const bar = new THREE.Group(); bar.position.set(0, H + 0.06, (aTop[0] + cTop[0]) / 2 + 0.1); body.add(bar);
    const bb = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.3), M.trim); bar.add(bb);
    const lb = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.26), M.blue.clone()); lb.position.set(-0.32, 0.08, 0); bar.add(lb);
    const lr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.11, 0.26), M.red.clone()); lr.position.set(0.32, 0.08, 0); bar.add(lr);
    root.userData.sirenLights = [lb.material, lr.material];
    const pb = new THREE.Mesh(new THREE.BoxGeometry(W * 0.7, 0.3, 0.12), M.trim); pb.position.set(0, by + 0.3, l2 + 0.08); body.add(pb);
  }
  if (type === 'jeep') {
    const rack = new THREE.Mesh(new THREE.BoxGeometry(W * 0.8, 0.06, 1.4), M.trim); rack.position.set(0, H + 0.08, -0.6); body.add(rack);
    const spare = wheelMesh(wr, 0.28, M.darkRim, true); spare.rotation.y = Math.PI / 2; spare.position.set(0, 1.0, -l2 - 0.18); body.add(spare);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 2.2, 4), M.trim); ant.position.set(-W * 0.4, H + 1.1, -l2 + 0.3); ant.rotation.x = -0.25; body.add(ant);
  }
  if (type === 'van') {
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshStandardMaterial({ map: TX.textTexture('IMPERIA LOGISTIK', { w: 512, h: 128, bg: '#ffffff', fg: '#c0141a', font: 'bold 56px Arial' }), transparent: true, polygonOffset: true, polygonOffsetFactor: -2 }));
    for (const s of [1, -1]) { const l = logo.clone(); l.position.set(s * (W / 2 + 0.012), 1.6, -0.6); l.rotation.y = s * Math.PI / 2; body.add(l); }
  }
  // Räder
  const wheels = [];
  const rimM = type === 'sports' ? M.darkRim : T.military ? M.darkRim : M.rim;
  for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) {
    const pivot = new THREE.Group(); pivot.position.set(sx * (W / 2 - 0.16), wr, sz * wbh); root.add(pivot);
    const wm = wheelMesh(wr, type === 'sports' ? 0.3 : 0.24, rimM, T.military); if (sx < 0) wm.rotation.y = Math.PI; pivot.add(wm);
    const spin = new THREE.Group(); pivot.add(spin); spin.add(wm);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(wr * 0.55, wr * 0.55, 0.03, 16), M.disc); disc.rotation.z = Math.PI / 2; disc.position.x = -sx * 0.08; pivot.add(disc);
    wheels.push({ pivot, spin, front: sz > 0, side: sx });
  }
  root.userData.body = body; root.userData.wheels = wheels;
  root.userData.tailMat = null;
  // eigene Rücklicht-Materialien (Bremslicht)
  const tailM = M.tail.clone(); body.traverse((o) => { if (o.userData.tail) o.material = tailM; }); root.userData.tailMat = tailM;
  mergeByMaterial(body, [sw]);
  for (const w of wheels) mergeByMaterial(w.spin);
  root.userData.seat = new THREE.Vector3(W * 0.22, by + 0.05, aBase[0] - 1.05);
  root.userData.doorSide = new THREE.Vector3(W / 2 + 0.6, 0, aBase[0] - 1.0);
  return root;
}

// ---------------- Fahrzeug-Basisklasse ----------------
let VID = 0;
export class Vehicle {
  constructor(type, x, z, yaw = 0, color) {
    this.id = VID++; this.kind = 'car'; this.type = type; this.T = CAR_TYPES[type] || {};
    this.pos = new THREE.Vector3(x, groundY(x, z), z); this.yaw = yaw;
    this.vel = new THREE.Vector3(); this.angVel = 0; this.steer = 0; this.speed = 0;
    this.throttle = 0; this.brake = 0; this.handbrake = false;
    this.health = this.T.health || 1000; this.maxHealth = this.health;
    this.destroyed = false; this.burnT = -1;
    this.driver = null; this.ai = null; this.siren = false;
    this.pitch = 0; this.roll = 0; this.pitchV = 0; this.rollV = 0; this.lastVf = 0; this.lastVr = 0;
    this.radius = (this.T.W || 2) / 2 + 0.05; this.halfLen = (this.T.L || 4.5) / 2;
    this.wheelRot = 0; this.rpm = 0; this.gear = 1; this.skid = 0; this.locked = false;
    if (type in CAR_TYPES) {
      this.color = color ?? pick(this.T.colors);
      this.model = buildCarModel(type, this.color);
      this.model.userData.vehicle = this;
      this.model.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
    }
  }
  get forward() { return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw)); }
  get right() { return new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw)); }
  // Punkte für Kollisionskreise (vorne, Mitte, hinten)
  circles() {
    const f = this.forward; const o = this.halfLen - this.radius;
    return [this.pos.clone().addScaledVector(f, o), this.pos.clone(), this.pos.clone().addScaledVector(f, -o)];
  }
  doorPos() {
    const s = this.model.userData.doorSide;
    return new THREE.Vector3(s.x, 0, s.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).add(this.pos);
  }
  seatWorld() { return this.model.userData.seat.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).add(this.pos); }

  update(dt) {
    if (this.destroyed) { this.vel.multiplyScalar(Math.exp(-2 * dt)); this.pos.addScaledVector(this.vel, dt); this.syncModel(dt); return; }
    const T = this.T;
    const f = this.forward, r = this.right;
    let vf = this.vel.dot(f), vr = this.vel.dot(r);
    const thr = this.throttle, brk = this.brake;
    // Antrieb
    if (thr > 0) {
      if (vf < -0.5) vf += T.brake * thr * dt;
      else vf += T.accel * thr * dt * Math.max(0.05, 1 - Math.pow(Math.max(0, vf) / T.maxSpeed, 2));
    } else if (thr < 0) {
      if (vf > 0.5) vf += T.brake * thr * dt;
      else vf = Math.max(-T.maxSpeed * 0.3, vf + T.accel * 0.6 * thr * dt);
    }
    if (brk > 0) vf = Math.sign(vf) * Math.max(0, Math.abs(vf) - T.brake * brk * dt);
    if (this.handbrake) vf = Math.sign(vf) * Math.max(0, Math.abs(vf) - T.brake * 0.45 * dt);
    // Widerstand
    vf -= vf * Math.abs(vf) * 0.0011 * dt * 10 + Math.sign(vf) * Math.min(Math.abs(vf), 0.35 * dt) * (thr === 0 ? 2.5 : 0.5);
    // Seitenführung
    const grip = this.handbrake ? T.grip * 0.18 : T.grip;
    const slip = Math.abs(vr);
    this.skid = clamp((slip - 2.5) / 6, 0, 1) + (this.handbrake && Math.abs(vf) > 8 ? 0.5 : 0) + (brk > 0.5 && Math.abs(vf) > 12 ? 0.4 : 0);
    vr = damp(vr, 0, grip * (slip > 8 ? 0.6 : 1), dt);
    // Lenkung (Fahrradmodell)
    const maxSteer = lerp(0.62, 0.16, clamp(Math.abs(vf) / 45, 0, 1));
    this.steer = damp(this.steer, (this.steerInput || 0) * maxSteer, 8, dt);
    const yawRate = (vf / T.wb) * Math.tan(this.steer) * (this.handbrake ? 1.25 : 1);
    this.angVel = damp(this.angVel, yawRate, this.handbrake ? 4 : 10, dt);
    this.yaw += this.angVel * dt;
    // Neue Richtungen nach dem Drehen
    const f2 = this.forward, r2 = this.right;
    this.vel.copy(f2).multiplyScalar(vf).addScaledVector(r2, vr);
    this.pos.addScaledVector(this.vel, dt);
    // Federung: Nick- und Wankbewegung aus Beschleunigungen
    const af = (vf - this.lastVf) / Math.max(dt, 1e-4), ar = this.angVel * vf;
    this.lastVf = vf;
    const tp = clamp(-af * 0.006, -0.06, 0.06), tr = clamp(ar * 0.004, -0.07, 0.07);
    this.pitchV += ((tp - this.pitch) * 90 - this.pitchV * 11) * dt; this.pitch += this.pitchV * dt;
    this.rollV += ((tr - this.roll) * 80 - this.rollV * 10) * dt; this.roll += this.rollV * dt;
    this.speed = vf;
    this.wheelRot += vf / (T.wr || 0.35) * dt;
    // Motor (für Sound)
    const gears = [0, 12, 22, 33, 46, 62, 90];
    let g = 1; while (g < 6 && Math.abs(vf) > gears[g]) g++;
    this.gear = g;
    const lo = gears[g - 1], hi = gears[g];
    this.rpm = damp(this.rpm, 0.2 + 0.8 * clamp((Math.abs(vf) - lo) / (hi - lo), 0, 1) * (thr !== 0 ? 1 : 0.7) + (thr > 0 && Math.abs(vf) < 1 ? 0.3 : 0), 8, dt);
    this.collide(dt);
    // Bodenhöhe
    const gy = groundY(this.pos.x, this.pos.z);
    this.pos.y = damp(this.pos.y, gy, 15, dt);
    if (gy < -0.9) { this.damage(200 * dt * 5, null); }
    // Schaden-Effekte
    if (this.health < this.maxHealth * 0.35 && Math.random() < dt * 8) G.effects?.smoke(this.pos.clone().addScaledVector(f2, this.halfLen - 0.6).setY(this.pos.y + 1.0), this.health < this.maxHealth * 0.15 ? 0x222222 : 0x999999, 1.2);
    if (this.burnT >= 0) {
      this.burnT += dt; if (Math.random() < dt * 30) G.effects?.fire(this.pos.clone().addScaledVector(f2, this.halfLen - 0.8).setY(this.pos.y + 1.1));
      if (this.burnT > 4.5) this.explode();
    }
    this.syncModel(dt);
  }

  collide(dt) {
    const col = G.world.col;
    const cs = this.circles();
    let hitN = null, maxPen = 0;
    for (const c of cs) {
      const before = c.clone();
      const h = col.resolveCircle(c, this.radius, this.pos.y + 0.2, this.pos.y + 1.5);
      if (h) { const pen = before.distanceTo(c); if (pen > maxPen) { maxPen = pen; hitN = h; } this.pos.add(c.sub(before)); }
    }
    if (hitN) {
      const n = new THREE.Vector3(hitN.x, 0, hitN.z);
      const vn = this.vel.dot(n);
      if (vn < 0) {
        this.vel.addScaledVector(n, -vn * 1.35);
        this.vel.multiplyScalar(0.85);
        const impact = -vn;
        if (impact > 6) { this.damage(impact * impact * 0.9, null); G.audio?.crash(this.pos, impact); G.effects?.sparks(this.pos.clone().setY(this.pos.y + 0.5), 10); if (this === G.player?.vehicle) G.cameraShake = Math.min(1, impact / 30); }
        this.angVel += (Math.random() - 0.5) * impact * 0.05;
      }
    }
  }

  damage(amount, attacker) {
    if (this.destroyed) return;
    this.health -= amount;
    if (attacker === G.player && this.driver && this.driver !== G.player) G.police?.crime('vehicleDamage', this.pos);
    if (this.health <= 0 && this.burnT < 0) { this.health = 0; this.burnT = 0; }
  }
  explode() {
    if (this.destroyed) return;
    this.destroyed = true; this.burnT = -1;
    G.effects?.explosion(this.pos.clone().setY(this.pos.y + 0.8), 9, 300, this.lastAttacker);
    this.vel.y = 0; this.vel.x += rand(-2, 2); this.vel.z += rand(-2, 2);
    this.wreckJump = 0.8;
    // verkohlt
    this.model.traverse((o) => { if (o.isMesh && o.material && !o.material.userData?.burnt) { const m = o.material.clone(); if (m.color) m.color.multiplyScalar(0.12); if (m.emissive) m.emissiveIntensity = 0; m.map = null; m.userData = { burnt: true }; o.material = m; } });
    if (this.driver) this.driver.onVehicleExploded?.(this);
    this.fireT = 12;
  }

  syncModel(dt) {
    const m = this.model; if (!m) return;
    if (this.wreckJump > 0) { this.wreckJump -= dt; this.pos.y += this.wreckJump * dt * 10; }
    if (this.fireT > 0) { this.fireT -= dt; if (Math.random() < dt * 25) G.effects?.fire(this.pos.clone().setY(this.pos.y + 1 + Math.random()), 1.4); }
    m.position.copy(this.pos);
    m.rotation.set(0, this.yaw, 0);
    const body = m.userData.body;
    if (body) { body.rotation.set(this.pitch, 0, this.roll); body.position.y = Math.sin(G.elapsed * 13 + this.id) * 0.004 * clamp(Math.abs(this.speed) / 10, 0, 1); }
    for (const w of m.userData.wheels || []) {
      if (w.front) w.pivot.rotation.y = this.steer;
      w.spin.rotation.x = this.wheelRot;
    }
    if (m.userData.steeringWheel) m.userData.steeringWheel.rotation.z = -this.steer * 3;
    if (m.userData.tailMat) m.userData.tailMat.emissiveIntensity = (this.brake > 0 || (this.throttle < 0 && this.speed > 0.5)) ? 4 : 0.3 + (G.night || 0) * 1.2;
    if (m.userData.sirenLights) {
      const on = this.siren; const t = G.elapsed * 8;
      m.userData.sirenLights[0].emissiveIntensity = on && Math.sin(t) > 0 ? 8 : 0;
      m.userData.sirenLights[1].emissiveIntensity = on && Math.sin(t) <= 0 ? 8 : 0;
    }
  }
}

// ---------------- Panzer ----------------
export class Tank extends Vehicle {
  constructor(x, z, yaw = 0) {
    super('tank', x, z, yaw);
    this.kind = 'tank'; this.T = { name: 'Kampfpanzer KP-3', maxSpeed: 17, accel: 5, brake: 10, grip: 20, wb: 4, wr: 0.4, L: 7.5, W: 3.6, health: 4000 };
    this.health = this.maxHealth = 4000; this.radius = 1.8; this.halfLen = 3.7;
    this.turretYaw = 0; this.gunPitch = 0; this.reload = 0; this.treadL = 0; this.treadR = 0;
    this.model = this.buildModel(); this.model.userData.vehicle = this;
  }
  buildModel() {
    const M = mats(); const root = new THREE.Group(); const body = new THREE.Group(); root.add(body); root.userData.body = body;
    const camo = paint(0, true);
    const hullG = extrudeProfile([[-3.6, 0.55], [3.2, 0.55], [3.75, 1.1], [3.3, 1.55], [-3.5, 1.6], [-3.7, 1.2]], 3.3, 0.08);
    const hull = new THREE.Mesh(hullG, camo); hull.castShadow = hull.receiveShadow = true; body.add(hull);
    // Ketten
    this.treads = [];
    for (const s of [1, -1]) {
      const tg = new THREE.BoxGeometry(0.62, 0.85, 7.3);
      const tm = M.tread.clone(); tm.map = M.tread.map.clone(); tm.map.repeat.set(1, 14); tm.map.needsUpdate = true;
      const t = new THREE.Mesh(tg, tm); t.position.set(s * 1.55, 0.45, 0); t.castShadow = true; body.add(t); this.treads.push(tm.map);
      for (let i = 0; i < 7; i++) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.66, 16), M.darkRim); w.rotation.z = Math.PI / 2; w.position.set(s * 1.55, 0.4, -2.9 + i * 0.97); body.add(w); }
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.55, 6.8), camo); skirt.position.set(s * 1.9, 0.85, 0.1); body.add(skirt);
    }
    // Turm
    const turret = new THREE.Group(); turret.position.set(0, 1.6, -0.3); body.add(turret); this.turret = turret;
    const tG = extrudeProfile([[-1.9, 0], [1.5, 0], [2.3, 0.35], [1.6, 0.85], [-1.6, 0.9], [-2.0, 0.5]], 2.6, 0.1);
    const tm = new THREE.Mesh(tG, camo); tm.castShadow = true; turret.add(tm);
    const mantle = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.6, 0.5), camo); mantle.position.set(0, 0.45, 2.2); turret.add(mantle);
    const gun = new THREE.Group(); gun.position.set(0, 0.45, 2.3); turret.add(gun); this.gun = gun;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 5, 12), camo); barrel.rotation.x = Math.PI / 2; barrel.position.z = 2.5; barrel.castShadow = true; gun.add(barrel);
    const evac = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.7, 12), camo); evac.rotation.x = Math.PI / 2; evac.position.z = 2.2; gun.add(evac);
    const tip = new THREE.Object3D(); tip.position.z = 5.05; gun.add(tip); this.gunTip = tip;
    const hatch = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.15, 16), camo); hatch.position.set(-0.6, 0.95, -0.4); turret.add(hatch);
    const mg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 6), M.trim); mg.rotation.x = Math.PI / 2; mg.position.set(-0.6, 1.2, 0.2); turret.add(mg);
    const box1 = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 1.4), camo); box1.position.set(1.4, 0.4, -1.0); turret.add(box1);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 2.5, 4), M.trim); ant.position.set(0.9, 2.0, -1.5); turret.add(ant);
    root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mergeByMaterial(body, [turret]); mergeByMaterial(turret, [gun]); mergeByMaterial(gun);
    root.userData.seat = new THREE.Vector3(0, 1.6, 0); root.userData.doorSide = new THREE.Vector3(2.6, 0, 0);
    root.userData.wheels = [];
    return root;
  }
  update(dt) {
    if (this.destroyed) { this.syncModel(dt); return; }
    const T = this.T; const f = this.forward;
    let vf = this.vel.dot(f);
    vf += (this.throttle || 0) * T.accel * dt;
    if (!this.throttle) vf = damp(vf, 0, 2, dt);
    vf = clamp(vf, -T.maxSpeed * 0.5, T.maxSpeed);
    this.angVel = damp(this.angVel, (this.steerInput || 0) * 0.9, 4, dt);
    this.yaw += this.angVel * dt;
    this.vel.copy(this.forward).multiplyScalar(vf);
    this.pos.addScaledVector(this.vel, dt);
    this.speed = vf; this.steer = 0;
    this.treadL += (vf + this.angVel * 1.5) * dt * 0.25; this.treadR += (vf - this.angVel * 1.5) * dt * 0.25;
    this.treads[0].offset.y = -this.treadL; this.treads[1].offset.y = -this.treadR;
    this.rpm = damp(this.rpm, 0.3 + Math.abs(vf) / T.maxSpeed * 0.7 + Math.abs(this.angVel) * 0.2, 4, dt);
    // Turm folgt dem Ziel
    if (this.aimYaw !== undefined) {
      const rel = wrapAngle(this.aimYaw - this.yaw - this.turretYaw);
      this.turretYaw += clamp(rel, -1.0 * dt, 1.0 * dt);
      this.gunPitch = damp(this.gunPitch, clamp(this.aimPitch || 0, -0.12, 0.35), 4, dt);
    }
    this.turret.rotation.y = this.turretYaw; this.gun.rotation.x = -this.gunPitch;
    this.reload = Math.max(0, this.reload - dt);
    this.pitchV += ((0 - this.pitch) * 60 - this.pitchV * 6) * dt; this.pitch += this.pitchV * dt;
    this.collide(dt);
    this.pos.y = damp(this.pos.y, groundY(this.pos.x, this.pos.z), 10, dt);
    if (this.burnT >= 0) { this.burnT += dt; if (Math.random() < dt * 30) G.effects?.fire(this.pos.clone().setY(this.pos.y + 2)); if (this.burnT > 4) this.explode(); }
    if (this.health < this.maxHealth * 0.3 && Math.random() < dt * 6) G.effects?.smoke(this.pos.clone().setY(this.pos.y + 2.4), 0x333333, 2);
    this.syncModel(dt);
  }
  fire() {
    if (this.reload > 0 || this.destroyed) return false;
    this.reload = 2.2;
    const p = this.gunTip.getWorldPosition(new THREE.Vector3());
    const d = new THREE.Vector3(0, 0, 1).applyQuaternion(this.gunTip.getWorldQuaternion(new THREE.Quaternion()));
    G.effects.shell(p, d, this.driver);
    G.effects.muzzle(p, d, 3);
    G.audio?.shot('tank', p);
    this.pitchV -= 1.2; G.cameraShake = 0.7;
    return true;
  }
}

// ---------------- Hubschrauber ----------------
export class Heli extends Vehicle {
  constructor(x, z, yaw = 0, military = true, y) {
    super('heli', x, z, yaw);
    this.kind = 'heli'; this.military = military;
    this.T = { name: military ? 'Kampfhubschrauber AH-9' : 'Rettungshubschrauber', maxSpeed: 60, wb: 3, wr: 0.3, L: 12, W: 2.4, health: 1600 };
    this.health = this.maxHealth = 1600; this.radius = 1.4; this.halfLen = 4.5;
    this.rotor = 0; this.engine = 0; this.vy = 0; this.tiltX = 0; this.tiltZ = 0; this.rocketT = 0; this.gunT = 0;
    if (y !== undefined) this.pos.y = y;
    this.model = this.buildModel(); this.model.userData.vehicle = this;
  }
  buildModel() {
    const M = mats(); const root = new THREE.Group(); const body = new THREE.Group(); root.add(body); root.userData.body = body;
    const pm = this.military ? paint(0, true) : paint(0xd02020);
    const fus = new THREE.Mesh(new THREE.CapsuleGeometry(1.0, 3.2, 8, 16), pm); fus.rotation.x = Math.PI / 2; fus.scale.set(1, 1, 0.95); fus.position.set(0, 1.5, 0); body.add(fus);
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1.0, 20, 14, 0, Math.PI * 2, 0, Math.PI / 2), M.glass); glass.rotation.x = Math.PI / 2; glass.scale.set(0.92, 1.1, 0.9); glass.position.set(0, 1.65, 1.9); body.add(glass);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.45, 5.6, 12), pm); boom.rotation.x = Math.PI / 2; boom.position.set(0, 1.7, -4.4); body.add(boom);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.5, 0.9), pm); fin.position.set(0, 2.4, -7.0); fin.rotation.x = -0.3; body.add(fin);
    const stab = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.06, 0.5), pm); stab.position.set(0, 1.8, -6.4); body.add(stab);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 0.6, 10), M.trim); mast.position.set(0, 2.75, 0.1); body.add(mast);
    const eng = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.5, 2.2), pm); eng.position.set(0, 2.45, -0.3); body.add(eng);
    for (const s of [1, -1]) {
      const skid = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), M.trim); skid.rotation.x = Math.PI / 2; skid.position.set(s * 1.1, 0.06, 0.2); body.add(skid);
      for (const z of [-0.8, 1.2]) { const st = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.9, 6), M.trim); st.position.set(s * 0.95, 0.45, z); st.rotation.z = s * 0.35; body.add(st); }
      if (this.military) {
        const wing = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.6), pm); wing.position.set(s * 1.4, 1.3, 0); body.add(wing);
        const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 1.4, 12), M.trim); pod.rotation.x = Math.PI / 2; pod.position.set(s * 1.85, 1.1, 0.1); body.add(pod);
      }
    }
    if (!this.military) { const cross = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), new THREE.MeshStandardMaterial({ map: TX.textTexture('+', { w: 64, h: 64, bg: '#ffffff', fg: '#d02020', font: 'bold 60px Arial' }) })); for (const s of [1, -1]) { const c = cross.clone(); c.position.set(s * 1.0, 1.6, -0.5); c.rotation.y = s * Math.PI / 2; body.add(c); } }
    const rotor = new THREE.Group(); rotor.position.set(0, 3.1, 0.1); body.add(rotor); this.rotorG = rotor;
    for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.04, 5.6), M.trim); b.position.z = 2.8; const p = new THREE.Group(); p.rotation.y = i * Math.PI / 2; p.add(b); rotor.add(p); }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 10), M.trim); rotor.add(hub);
    const blur = new THREE.Mesh(new THREE.CircleGeometry(5.6, 32), new THREE.MeshBasicMaterial({ color: 0x111111, transparent: true, opacity: 0, depthWrite: false })); blur.rotation.x = -Math.PI / 2; rotor.add(blur); this.blur = blur;
    const trotor = new THREE.Group(); trotor.position.set(0.15, 2.45, -7.1); body.add(trotor); this.tailRotor = trotor;
    for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.3, 0.12), M.trim); b.rotation.x = i * Math.PI / 2; trotor.add(b); }
    root.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mergeByMaterial(body, [rotor, trotor]);
    root.userData.seat = new THREE.Vector3(0.35, 1.1, 1.3); root.userData.doorSide = new THREE.Vector3(2.0, 0, 1.0); root.userData.wheels = [];
    return root;
  }
  update(dt) {
    if (this.destroyed) {
      if (this.pos.y > groundY(this.pos.x, this.pos.z) + 0.1) { this.vel.y -= 9.8 * dt; this.pos.addScaledVector(this.vel, dt); this.yaw += dt * 3; }
      this.syncModel(dt); return;
    }
    const occupied = !!this.driver;
    this.engine = damp(this.engine, occupied ? 1 : 0, occupied ? 0.8 : 0.3, dt);
    this.rotor += this.engine * 28 * dt;
    const ground = Math.max(groundY(this.pos.x, this.pos.z), G.world.col.heightAt(this.pos.x, this.pos.z, this.pos.y));
    const onGround = this.pos.y <= ground + 0.05;
    const up = this.liftInput || 0, fwd = this.throttle || 0, strafe = this.strafeInput || 0, yawIn = this.steerInput || 0;
    // Neigung
    this.tiltX = damp(this.tiltX, fwd * 0.32, 3, dt); this.tiltZ = damp(this.tiltZ, strafe * 0.3, 3, dt);
    const power = this.engine > 0.85 ? 1 : 0;
    // vertikal
    const lift = power * (9.81 + up * 7);
    this.vel.y += (lift - 9.81) * dt; this.vel.y = damp(this.vel.y, power ? up * 8 : this.vel.y, 1.5, dt);
    if (!power && !onGround) this.vel.y -= 4 * dt;
    // horizontal
    const f = this.forward, r = this.right;
    if (!onGround || up > 0) {
      this.vel.addScaledVector(f, this.tiltX * 30 * dt * power);
      this.vel.addScaledVector(r, this.tiltZ * 24 * dt * power);
      this.angVel = damp(this.angVel, yawIn * 1.4 * power, 4, dt);
    } else { this.angVel = damp(this.angVel, 0, 6, dt); this.vel.x = damp(this.vel.x, 0, 6, dt); this.vel.z = damp(this.vel.z, 0, 6, dt); }
    this.vel.x = damp(this.vel.x, 0, 0.35, dt); this.vel.z = damp(this.vel.z, 0, 0.35, dt);
    const hs = Math.hypot(this.vel.x, this.vel.z); if (hs > this.T.maxSpeed) { this.vel.x *= this.T.maxSpeed / hs; this.vel.z *= this.T.maxSpeed / hs; }
    this.yaw += this.angVel * dt;
    this.pos.addScaledVector(this.vel, dt);
    this.pos.y = Math.min(this.pos.y, 450);
    // Boden / Dächer
    const g2 = Math.max(groundY(this.pos.x, this.pos.z), G.world.col.heightAt(this.pos.x, this.pos.z, this.pos.y));
    if (this.pos.y < g2) {
      if (this.vel.y < -9) { this.damage(-this.vel.y * 40); G.audio?.crash(this.pos, -this.vel.y); }
      this.pos.y = g2; this.vel.y = Math.max(0, this.vel.y);
    }
    // seitliche Kollision mit Gebäuden
    const before = this.pos.clone();
    const h = G.world.col.resolveCircle(this.pos, 2.5, this.pos.y + 0.5, this.pos.y + 3);
    if (h) { const sp = this.vel.length(); if (sp > 8) { this.damage(sp * 30); G.effects?.sparks(this.pos.clone().setY(this.pos.y + 2), 12); G.audio?.crash(this.pos, sp); } this.vel.multiplyScalar(-0.3); }
    this.speed = hs; this.rpm = this.engine;
    this.rocketT = Math.max(0, this.rocketT - dt); this.gunT = Math.max(0, this.gunT - dt);
    if (this.burnT >= 0) { this.burnT += dt; if (Math.random() < dt * 30) G.effects?.fire(this.pos.clone().setY(this.pos.y + 2)); this.vel.y -= 6 * dt; this.angVel += dt * 2; if (this.burnT > 4 || onGround) this.explode(); }
    if (this.health < this.maxHealth * 0.35 && Math.random() < dt * 8) G.effects?.smoke(this.pos.clone().setY(this.pos.y + 2.5), 0x333333, 1.5);
    // Staub am Boden
    if (this.engine > 0.5 && this.pos.y - ground < 12 && Math.random() < dt * 20) G.effects?.dust(new THREE.Vector3(this.pos.x + rand(-5, 5), ground + 0.2, this.pos.z + rand(-5, 5)));
    this.syncModel(dt);
  }
  syncModel(dt) {
    const m = this.model; m.position.copy(this.pos);
    m.rotation.set(0, this.yaw, 0);
    const body = m.userData.body; body.rotation.set(this.tiltX, 0, this.tiltZ);
    this.rotorG.rotation.y = this.rotor; this.tailRotor.rotation.x = this.rotor * 2.3;
    this.blur.material.opacity = this.engine * 0.18;
    if (this.fireT > 0) { this.fireT -= dt; if (Math.random() < dt * 25) G.effects?.fire(this.pos.clone().setY(this.pos.y + 1.5), 1.4); }
  }
  fireRocket() {
    if (!this.military || this.rocketT > 0) return false; this.rocketT = 0.7;
    const side = (this._side = -(this._side || 1));
    const p = new THREE.Vector3(side * 1.85, 1.1, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw).add(this.pos);
    const d = G.aimDir ? G.aimDir.clone() : this.forward;
    G.effects.rocket(p, d, this.driver);
    G.audio?.shot('rpg', p);
    return true;
  }
}

// Statischer Kampfjet (Dekoration in der Basis)
export function buildJet() {
  const M = mats(); const g = new THREE.Group(); const pm = new THREE.MeshStandardMaterial({ color: 0x6a7078, metalness: 0.5, roughness: 0.45 });
  const fus = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.9, 13, 16), pm); fus.rotation.x = Math.PI / 2; fus.position.y = 1.9; g.add(fus);
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.6, 3, 16), pm); nose.rotation.x = Math.PI / 2; nose.position.set(0, 1.9, 8); g.add(nose);
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(0.6, 16, 10), M.glass); canopy.scale.set(0.8, 0.7, 2.2); canopy.position.set(0, 2.5, 4.5); g.add(canopy);
  const wingS = new THREE.Shape(); wingS.moveTo(0, 2); wingS.lineTo(5.5, -1.5); wingS.lineTo(5.5, -2.5); wingS.lineTo(0, -2.5);
  const wg = new THREE.ExtrudeGeometry(wingS, { depth: 0.12, bevelEnabled: false }); wg.rotateX(Math.PI / 2);
  for (const s of [1, -1]) { const w = new THREE.Mesh(wg, pm); w.scale.x = s; w.position.set(0, 1.8, 0); g.add(w); const t = new THREE.Mesh(wg, pm); t.scale.set(s * 0.45, 1, 0.45); t.position.set(0, 1.9, -5); g.add(t); }
  const fin = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.6, 2.2), pm); fin.position.set(0, 3.3, -5.2); fin.rotation.x = -0.4; g.add(fin);
  for (const [x, z] of [[0, 5], [1.5, -1], [-1.5, -1]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.2, 12), M.rubber); w.rotation.z = Math.PI / 2; w.position.set(x, 0.3, z); g.add(w); const l = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.3, 6), M.trim); l.position.set(x, 0.9, z); g.add(l); }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  mergeByMaterial(g);
  return g;
}
