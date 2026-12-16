// Waffendefinitionen und detaillierte prozedurale Waffenmodelle
import * as THREE from 'three';
import * as TX from './textures.js';
import { mergeByMaterial } from './merge.js';

export const WEAPONS = {
  fists: { id: 'fists', name: 'Fäuste', melee: true, damage: 12, rate: 0.45, icon: '✊', slot: 0 },
  pistol: {
    id: 'pistol', name: 'P-9 Pistole', slot: 1, damage: 30, rate: 0.17, auto: false, mag: 15, reload: 1.4, spread: 0.02, aimSpread: 0.005, range: 160, pellets: 1, kick: 1, sound: 'pistol', price: 500, ammoPrice: 60, startAmmo: 90,
    pose: { relaxed: { p: [-0.23, -0.5, 0.1], rot: 1.15 }, aim: { p: [-0.06, 0.1, 0.48], rot: 0 }, twoHand: false }, camRecoil: 0.012,
  },
  smg: {
    id: 'smg', name: 'VX-9 Maschinenpistole', slot: 2, damage: 20, rate: 0.068, auto: true, mag: 30, reload: 1.9, spread: 0.04, aimSpread: 0.014, range: 140, pellets: 1, kick: 0.55, sound: 'smg', price: 1800, ammoPrice: 120, startAmmo: 180,
    pose: { relaxed: { p: [-0.07, -0.14, 0.28], rot: 0.6 }, aim: { p: [-0.1, 0.06, 0.3], rot: 0 }, twoHand: true }, camRecoil: 0.006,
  },
  rifle: {
    id: 'rifle', name: 'K-4 Sturmgewehr', slot: 3, damage: 34, rate: 0.1, auto: true, mag: 30, reload: 2.3, spread: 0.035, aimSpread: 0.006, range: 320, pellets: 1, kick: 0.8, sound: 'rifle', price: 3500, ammoPrice: 200, startAmmo: 210,
    pose: { relaxed: { p: [-0.06, -0.14, 0.26], rot: 0.6 }, aim: { p: [-0.1, 0.05, 0.29], rot: 0 }, twoHand: true }, camRecoil: 0.01,
  },
  shotgun: {
    id: 'shotgun', name: 'SG-12 Pump-Schrotflinte', slot: 4, damage: 13, rate: 0.85, auto: false, mag: 8, reload: 2.8, spread: 0.075, aimSpread: 0.055, range: 60, pellets: 9, kick: 2.2, sound: 'shotgun', price: 2200, ammoPrice: 100, startAmmo: 48,
    pose: { relaxed: { p: [-0.06, -0.15, 0.25], rot: 0.6 }, aim: { p: [-0.1, 0.05, 0.3], rot: 0 }, twoHand: true }, camRecoil: 0.04,
  },
  sniper: {
    id: 'sniper', name: 'R-50 Scharfschützengewehr', slot: 5, damage: 180, rate: 1.4, auto: false, mag: 5, reload: 3.0, spread: 0.06, aimSpread: 0.0005, range: 900, pellets: 1, kick: 2.6, sound: 'sniper', price: 6000, ammoPrice: 300, startAmmo: 30, scope: true,
    pose: { relaxed: { p: [-0.06, -0.15, 0.25], rot: 0.6 }, aim: { p: [-0.1, 0.03, 0.3], rot: 0 }, twoHand: true }, camRecoil: 0.05,
  },
  rpg: {
    id: 'rpg', name: 'RW-7 Raketenwerfer', slot: 6, damage: 250, rate: 1.8, auto: false, mag: 1, reload: 2.6, spread: 0.02, aimSpread: 0.002, range: 600, pellets: 1, kick: 2.5, sound: 'rpg', price: 12000, ammoPrice: 800, startAmmo: 8, projectile: 'rocket',
    pose: { relaxed: { p: [-0.12, -0.1, 0.1], rot: 0.45 }, aim: { p: [-0.16, 0.08, 0.12], rot: 0 }, twoHand: true }, camRecoil: 0.05,
  },
  grenade: { id: 'grenade', name: 'Handgranate', slot: 7, thrown: true, damage: 200, rate: 1.0, price: 300, startAmmo: 5, icon: '💣' },
};
export const WEAPON_ORDER = ['fists', 'pistol', 'smg', 'rifle', 'shotgun', 'sniper', 'rpg', 'grenade'];

let M = null;
function mats() {
  if (M) return M;
  const wood = TX.woodTexture();
  M = {
    steel: new THREE.MeshStandardMaterial({ color: 0x2a2c2f, metalness: 0.9, roughness: 0.32 }),
    steelWorn: new THREE.MeshStandardMaterial({ color: 0x45484c, metalness: 0.95, roughness: 0.25 }),
    polymer: new THREE.MeshStandardMaterial({ color: 0x1b1c1e, metalness: 0.05, roughness: 0.72 }),
    tan: new THREE.MeshStandardMaterial({ color: 0x8b7757, metalness: 0.1, roughness: 0.7 }),
    olive: new THREE.MeshStandardMaterial({ color: 0x4c5236, metalness: 0.1, roughness: 0.7 }),
    wood: new THREE.MeshStandardMaterial({ map: wood.map, normalMap: wood.normalMap, color: 0xb88a5a, roughness: 0.45, metalness: 0 }),
    lens: new THREE.MeshPhysicalMaterial({ color: 0x223344, metalness: 0.2, roughness: 0.02, clearcoat: 1, transmission: 0.2, transparent: true, opacity: 0.85 }),
    dot: new THREE.MeshBasicMaterial({ color: 0xff2020 }),
    brass: new THREE.MeshStandardMaterial({ color: 0xc9a04a, metalness: 1, roughness: 0.25 }),
    rocket: new THREE.MeshStandardMaterial({ color: 0x55603a, metalness: 0.3, roughness: 0.6 }),
  };
  return M;
}
export function weaponMaterials() { return mats(); }

function box(g, m, w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); mesh.position.set(x, y, z); mesh.rotation.set(rx, ry, rz); mesh.castShadow = true; g.add(mesh); return mesh;
}
function cyl(g, m, r0, r1, len, x, y, z, seg = 12, axis = 'z') {
  const geo = new THREE.CylinderGeometry(r0, r1, len, seg);
  if (axis === 'z') geo.rotateX(Math.PI / 2);
  const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; g.add(mesh); return mesh;
}
function point(g, name, x, y, z) { const o = new THREE.Object3D(); o.position.set(x, y, z); o.name = name; g.add(o); g.userData[name] = o; return o; }

function magazine(g, m, w, h, d, x, y, z, rx = 0, curved = false) {
  const mg = new THREE.Group(); mg.position.set(x, y, z); mg.rotation.x = rx;
  if (curved) {
    for (let i = 0; i < 4; i++) { const s = new THREE.Mesh(new THREE.BoxGeometry(w, h / 4 + 0.004, d), m); s.position.set(0, -i * h / 4, i * i * 0.006); s.rotation.x = i * 0.09; s.castShadow = true; mg.add(s); }
  } else { const s = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); s.position.y = -h / 2 + h / 8; s.castShadow = true; mg.add(s); }
  const base = new THREE.Mesh(new THREE.BoxGeometry(w * 1.15, 0.01, d * 1.08), m); base.position.y = curved ? -h + 0.01 : -h + h / 8; if (curved) base.position.z = 0.055; mg.add(base);
  mg.userData.rest = mg.position.clone();
  g.add(mg); g.userData.mag = mg; return mg;
}

export function createWeaponModel(id) {
  const m = mats(); const g = new THREE.Group(); g.name = 'weapon_' + id;
  switch (id) {
    case 'pistol': {
      const slide = new THREE.Group(); slide.position.z = 0; g.add(slide); slide.userData.rest = 0; g.userData.slide = slide;
      box(slide, m.steel, 0.029, 0.032, 0.19, 0, 0.073, 0.045);
      for (let i = 0; i < 6; i++) box(slide, m.steelWorn, 0.031, 0.026, 0.003, 0, 0.073, -0.035 + i * 0.006);
      box(slide, m.polymer, 0.012, 0.01, 0.025, 0.012, 0.08, 0.06); // Auswurffenster
      box(slide, m.steel, 0.006, 0.008, 0.006, 0, 0.093, 0.135); // Korn
      box(slide, m.steel, 0.022, 0.008, 0.008, 0, 0.093, -0.04); // Kimme
      cyl(slide, m.steelWorn, 0.0075, 0.0075, 0.01, 0, 0.07, 0.141);
      box(g, m.polymer, 0.027, 0.024, 0.17, 0, 0.047, 0.04);
      box(g, m.polymer, 0.02, 0.008, 0.05, 0, 0.032, 0.1); // Schiene
      const tg = new THREE.Mesh(new THREE.TorusGeometry(0.022, 0.004, 6, 14, Math.PI), m.polymer); tg.rotation.set(0, Math.PI / 2, Math.PI); tg.position.set(0, 0.035, 0.035); g.add(tg);
      box(g, m.steel, 0.005, 0.02, 0.006, 0, 0.025, 0.03, 0.3);
      box(g, m.polymer, 0.03, 0.11, 0.048, 0, -0.005, -0.012, -0.22);
      for (let i = 0; i < 5; i++) box(g, m.steelWorn, 0.032, 0.003, 0.04, 0, -0.04 + i * 0.016, -0.01 - i * 0.0035, -0.22);
      magazine(g, m.steel, 0.024, 0.11, 0.04, 0, 0.04, -0.02, -0.22);
      point(g, 'muzzle', 0, 0.07, 0.15); point(g, 'gripR', 0, 0.0, -0.01); point(g, 'gripL', 0.012, -0.01, 0.0); point(g, 'eject', 0.02, 0.08, 0.06);
      break;
    }
    case 'smg': {
      box(g, m.polymer, 0.042, 0.055, 0.24, 0, 0.065, 0.06);
      box(g, m.steel, 0.036, 0.012, 0.2, 0, 0.1, 0.06); // Schiene
      for (let i = 0; i < 9; i++) box(g, m.steelWorn, 0.038, 0.004, 0.008, 0, 0.108, -0.02 + i * 0.022);
      cyl(g, m.steel, 0.012, 0.012, 0.1, 0, 0.07, 0.22);
      cyl(g, m.steelWorn, 0.016, 0.016, 0.05, 0, 0.07, 0.29, 8);
      box(g, m.polymer, 0.028, 0.08, 0.035, 0, -0.01, -0.005, -0.25);
      box(g, m.polymer, 0.026, 0.07, 0.03, 0, 0.0, 0.17, -0.1); // Vordergriff
      magazine(g, m.steel, 0.022, 0.15, 0.03, 0, 0.04, 0.075, 0.05);
      box(g, m.steel, 0.012, 0.04, 0.012, 0, 0.065, -0.1); box(g, m.steel, 0.01, 0.01, 0.16, 0.017, 0.07, -0.16); box(g, m.steel, 0.01, 0.01, 0.16, -0.017, 0.07, -0.16);
      box(g, m.polymer, 0.04, 0.06, 0.015, 0, 0.055, -0.24);
      cyl(g, m.steel, 0.014, 0.014, 0.05, 0, 0.125, 0.04); // Rotpunkt
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.004, 8), m.dot); dot.position.set(0, 0.125, 0.012); dot.rotation.y = Math.PI; g.add(dot);
      point(g, 'muzzle', 0, 0.07, 0.32); point(g, 'gripR', 0, -0.01, -0.01); point(g, 'gripL', 0.0, -0.01, 0.17); point(g, 'eject', 0.025, 0.07, 0.06);
      break;
    }
    case 'rifle': {
      box(g, m.tan, 0.044, 0.05, 0.26, 0, 0.072, 0.05);            // Oberes Gehäuse
      box(g, m.tan, 0.04, 0.045, 0.17, 0, 0.03, 0.03);             // Unteres Gehäuse
      box(g, m.steel, 0.026, 0.01, 0.42, 0, 0.102, 0.18);          // Picatinny-Schiene
      for (let i = 0; i < 22; i++) box(g, m.steelWorn, 0.028, 0.004, 0.008, 0, 0.109, -0.02 + i * 0.019);
      const hg = cyl(g, m.tan, 0.028, 0.028, 0.32, 0, 0.074, 0.34, 8); // Handschutz
      for (let i = 0; i < 6; i++) box(g, m.polymer, 0.006, 0.02, 0.03, 0.028, 0.074, 0.22 + i * 0.045); // M-LOK Schlitze
      for (let i = 0; i < 6; i++) box(g, m.polymer, 0.006, 0.02, 0.03, -0.028, 0.074, 0.22 + i * 0.045);
      cyl(g, m.steel, 0.009, 0.009, 0.16, 0, 0.074, 0.57);         // Lauf
      cyl(g, m.steel, 0.014, 0.014, 0.06, 0, 0.074, 0.67, 8);       // Mündungsbremse
      for (let i = 0; i < 3; i++) box(g, m.polymer, 0.03, 0.003, 0.006, 0, 0.074 + 0.01, 0.65 + i * 0.015);
      // Optik (Rotpunkt-Visier mit Gehäuse)
      cyl(g, m.steel, 0.018, 0.018, 0.075, 0, 0.13, 0.08, 14);
      box(g, m.steel, 0.025, 0.02, 0.04, 0, 0.113, 0.08);
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.016, 16), m.lens); lens.position.set(0, 0.13, 0.118); g.add(lens);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.003, 8), m.dot); dot.position.set(0, 0.13, 0.044); dot.rotation.y = Math.PI; g.add(dot);
      // Schaft
      cyl(g, m.steel, 0.015, 0.015, 0.2, 0, 0.065, -0.17, 10);
      box(g, m.tan, 0.042, 0.09, 0.17, 0, 0.05, -0.25);
      box(g, m.polymer, 0.044, 0.1, 0.012, 0, 0.045, -0.335);
      box(g, m.polymer, 0.03, 0.09, 0.04, 0, -0.02, -0.02, -0.3);   // Pistolengriff
      box(g, m.steel, 0.008, 0.018, 0.04, 0.024, 0.075, -0.06);      // Ladehebel
      const tg = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 6, 12, Math.PI), m.tan); tg.rotation.set(0, Math.PI / 2, Math.PI); tg.position.set(0, 0.012, 0.035); g.add(tg);
      magazine(g, m.polymer, 0.026, 0.17, 0.065, 0, 0.02, 0.085, 0.12, true);
      box(g, m.polymer, 0.024, 0.06, 0.03, 0, 0.03, 0.22, 0.15); // Vordergriff
      point(g, 'muzzle', 0, 0.074, 0.7); point(g, 'gripR', 0, -0.01, -0.012); point(g, 'gripL', 0.0, 0.0, 0.22); point(g, 'eject', 0.025, 0.075, 0.07);
      break;
    }
    case 'shotgun': {
      box(g, m.steel, 0.044, 0.06, 0.22, 0, 0.065, 0.06);
      cyl(g, m.steel, 0.012, 0.012, 0.56, 0, 0.083, 0.45);
      cyl(g, m.steel, 0.011, 0.011, 0.48, 0, 0.055, 0.41);
      const pump = new THREE.Group(); pump.position.set(0, 0.052, 0.33); g.add(pump); g.userData.pump = pump; pump.userData.rest = 0.33;
      const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.17, 12), m.wood); pm.rotation.x = Math.PI / 2; pm.castShadow = true; pump.add(pm);
      for (let i = 0; i < 7; i++) { const rr = new THREE.Mesh(new THREE.TorusGeometry(0.0245, 0.002, 4, 12), m.polymer); rr.position.z = -0.06 + i * 0.02; pump.add(rr); }
      box(g, m.steel, 0.006, 0.01, 0.006, 0, 0.1, 0.72);
      box(g, m.wood, 0.036, 0.075, 0.07, 0, 0.02, -0.03, -0.45);
      box(g, m.wood, 0.04, 0.07, 0.26, 0, 0.035, -0.2, 0.12);
      box(g, m.polymer, 0.042, 0.09, 0.015, 0, 0.012, -0.33, 0.12);
      const tg = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.003, 6, 12, Math.PI), m.steel); tg.rotation.set(0, Math.PI / 2, Math.PI); tg.position.set(0, 0.03, 0.03); g.add(tg);
      g.add(point(g, 'gripL', 0, 0, 0)); pump.add(g.userData.gripL); g.userData.gripL.position.set(0, -0.03, 0);
      point(g, 'muzzle', 0, 0.083, 0.74); point(g, 'gripR', 0, -0.01, -0.03); point(g, 'eject', 0.025, 0.07, 0.07);
      break;
    }
    case 'sniper': {
      box(g, m.olive, 0.05, 0.06, 0.42, 0, 0.04, 0.08);            // Schaft/Chassis
      box(g, m.olive, 0.045, 0.1, 0.24, 0, 0.04, -0.24, 0.06);
      box(g, m.olive, 0.03, 0.035, 0.14, 0, 0.1, -0.22);          // Wangenauflage
      box(g, m.polymer, 0.046, 0.12, 0.015, 0, 0.03, -0.365, 0.06);
      box(g, m.steel, 0.04, 0.045, 0.2, 0, 0.085, 0.04);           // Verschluss
      cyl(g, m.steel, 0.012, 0.01, 0.62, 0, 0.085, 0.55, 12);      // Lauf
      cyl(g, m.steelWorn, 0.018, 0.018, 0.08, 0, 0.085, 0.89, 8);   // Mündungsbremse
      const bolt = cyl(g, m.steelWorn, 0.006, 0.006, 0.06, 0.035, 0.085, -0.03, 6, 'x'); bolt.rotation.z = Math.PI / 2;
      const knob = new THREE.Mesh(new THREE.SphereGeometry(0.01, 8, 6), m.steelWorn); knob.position.set(0.065, 0.085, -0.03); g.add(knob);
      // Zielfernrohr
      cyl(g, m.steel, 0.02, 0.02, 0.3, 0, 0.145, 0.05, 16);
      cyl(g, m.steel, 0.028, 0.02, 0.07, 0, 0.145, 0.22, 16);
      cyl(g, m.steel, 0.02, 0.026, 0.06, 0, 0.145, -0.12, 16);
      cyl(g, m.steel, 0.012, 0.012, 0.03, 0, 0.17, 0.05, 10, 'y');
      cyl(g, m.steel, 0.012, 0.012, 0.03, 0.025, 0.145, 0.05, 10, 'x').rotation.z = Math.PI / 2;
      const lens = new THREE.Mesh(new THREE.CircleGeometry(0.026, 16), m.lens); lens.position.set(0, 0.145, 0.256); g.add(lens);
      for (const z of [-0.02, 0.12]) box(g, m.steel, 0.03, 0.04, 0.02, 0, 0.115, z);
      box(g, m.polymer, 0.03, 0.09, 0.04, 0, -0.03, -0.06, -0.3);
      magazine(g, m.steel, 0.03, 0.07, 0.08, 0, 0.01, 0.06, 0);
      // Zweibein (eingeklappt)
      box(g, m.steel, 0.008, 0.008, 0.18, 0.015, 0.01, 0.35); box(g, m.steel, 0.008, 0.008, 0.18, -0.015, 0.01, 0.35);
      point(g, 'muzzle', 0, 0.085, 0.94); point(g, 'gripR', 0, -0.02, -0.06); point(g, 'gripL', 0, 0.0, 0.25); point(g, 'eject', 0.03, 0.09, 0.05);
      break;
    }
    case 'rpg': {
      cyl(g, m.olive, 0.045, 0.045, 1.0, 0, 0.08, 0.05, 16);
      cyl(g, m.olive, 0.06, 0.045, 0.12, 0, 0.08, -0.48, 16);
      const war = new THREE.Group(); war.position.set(0, 0.08, 0.55); g.add(war); g.userData.warhead = war;
      const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.045, 0.12, 14), m.rocket); c1.rotation.x = Math.PI / 2; war.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.22, 14), m.rocket); c2.rotation.x = Math.PI / 2; c2.position.z = 0.17; war.add(c2);
      box(g, m.polymer, 0.03, 0.09, 0.04, 0, -0.02, 0.0, -0.2);
      box(g, m.polymer, 0.03, 0.09, 0.04, 0, -0.02, 0.28, -0.1);
      box(g, m.steel, 0.04, 0.06, 0.1, -0.06, 0.13, 0.15); // Visier
      point(g, 'muzzle', 0, 0.08, 0.6); point(g, 'gripR', 0, -0.02, 0); point(g, 'gripL', 0, -0.02, 0.28); point(g, 'eject', 0, 0.08, -0.5);
      break;
    }
    default: {
      point(g, 'muzzle', 0, 0, 0.1); point(g, 'gripR', 0, 0, 0); point(g, 'gripL', 0, 0, 0);
    }
  }
  mergeByMaterial(g, [g.userData.mag, g.userData.slide, g.userData.pump, g.userData.warhead].filter(Boolean));
  return g;
}

// Pickup-Modell für die Welt (Waffe dreht sich über Boden)
export function createPickupModel(id) {
  if (id === 'grenade') { const g = new THREE.Group(); const b = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mats().olive); b.scale.y = 1.25; g.add(b); return g; }
  return createWeaponModel(id);
}
