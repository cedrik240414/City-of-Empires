// Aufsammelbare Gegenstände
import * as THREE from 'three';
import { G } from './state.js';
import { WEAPONS } from './weapons.js';
import { createPickupModel } from './weapons.js';
import { groundY, P, LOCATIONS } from './layout.js';
import { rand } from './util.js';

let cashGeo, cashMat, healthMat, armorMat, glowMat;
function initMats() {
  if (cashGeo) return;
  cashGeo = new THREE.BoxGeometry(0.16, 0.08, 0.07);
  cashMat = new THREE.MeshStandardMaterial({ color: 0x3f8a3a, roughness: 0.7, emissive: 0x0a3a0a, emissiveIntensity: 0.5 });
  healthMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4, emissive: 0xff2020, emissiveIntensity: 0.4 });
  armorMat = new THREE.MeshStandardMaterial({ color: 0x2a4a9a, roughness: 0.6, emissive: 0x1030a0, emissiveIntensity: 0.5 });
  glowMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false, blending: THREE.AdditiveBlending });
}

export class Pickups {
  constructor() {
    initMats(); this.list = [];
    // feste Pickups in der Welt
    const fixed = [
      ['weapon', 'smg', -1 * P + 20, -1 * P + 20], ['weapon', 'shotgun', 3 * P + 30, 3 * P + 40], ['weapon', 'rifle', -3 * P + 40, 3 * P + 60],
      ['weapon', 'sniper', 0 * P + 45, -3 * P + 12], ['weapon', 'grenade', 2 * P + 45, 1 * P + 45], ['weapon', 'rpg', -690, -150],
      ['health', null, LOCATIONS.hospital.x + 4, LOCATIONS.hospital.z + 2], ['armor', null, LOCATIONS.police.x - 6, LOCATIONS.police.z + 2],
      ['health', null, 420, 40], ['armor', null, -560, -140], ['health', null, -2 * P + 45, -2 * P + 45], ['armor', null, 1 * P + 50, -2 * P + 30],
    ];
    for (const [k, id, x, z] of fixed) this.spawn(k, id, new THREE.Vector3(x, groundY(x, z), z), { respawn: 60 });
    for (let i = 0; i < 14; i++) { const x = rand(-340, 340), z = rand(-340, 340); this.spawnCash(new THREE.Vector3(x, groundY(x, z), z), Math.floor(rand(50, 400)), true); }
  }
  spawn(kind, id, pos, opts = {}) {
    const g = new THREE.Group();
    if (kind === 'weapon') { const m = createPickupModel(id); m.scale.setScalar(id === 'grenade' ? 3 : 1.6); g.add(m); }
    else if (kind === 'cash') { for (let i = 0; i < 4; i++) { const b = new THREE.Mesh(cashGeo, cashMat); b.position.set(rand(-0.05, 0.05), i * 0.04, rand(-0.03, 0.03)); b.rotation.y = rand(-0.3, 0.3); g.add(b); } }
    else if (kind === 'health') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.3, 0.2), healthMat); g.add(b); const c1 = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.21), new THREE.MeshBasicMaterial({ color: 0xff0000 })); const c2 = c1.clone(); c2.rotation.z = Math.PI / 2; g.add(c1, c2); }
    else if (kind === 'armor') { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.2, 0.45, 10), armorMat); b.scale.z = 0.6; g.add(b); }
    const glow = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.05, 20), glowMat); glow.position.y = -0.4; g.add(glow);
    g.position.copy(pos).add(new THREE.Vector3(0, 0.6, 0));
    G.scene.add(g);
    const p = { kind, id, g, pos: pos.clone(), opts, amount: opts.amount || 0, active: true, t: Math.random() * 6 };
    this.list.push(p); return p;
  }
  spawnCash(pos, amount, persistent = false) { const p = this.spawn('cash', null, pos, { amount, respawn: persistent ? 120 : 0 }); p.amount = amount; if (!persistent) p.ttl = 60; }
  spawnWeapon(pos, id, dropped) { const p = this.spawn('weapon', id, pos, {}); p.ttl = 60; p.ammo = dropped ? Math.ceil((WEAPONS[id].mag || 2) * 1.5) : null; }
  update(dt) {
    const pc = G.player.char; const pp = pc.root.position;
    for (const p of this.list) {
      p.t += dt;
      if (!p.active) { p.cool -= dt; if (p.cool <= 0) { p.active = true; p.g.visible = true; } continue; }
      p.g.rotation.y += dt * 1.5; p.g.position.y = p.pos.y + 0.6 + Math.sin(p.t * 2) * 0.08;
      if (p.ttl !== undefined) { p.ttl -= dt; if (p.ttl <= 0) { G.scene.remove(p.g); p.dead = true; continue; } }
      if (G.player.vehicle || pc.dead) continue;
      if (p.pos.distanceToSquared(pp) < 1.6 && Math.abs(p.pos.y - pp.y) < 1.5) this.collect(p);
    }
    this.list = this.list.filter((p) => !p.dead);
  }
  collect(p) {
    const pl = G.player; const pc = pl.char;
    if (p.kind === 'cash') { G.money += p.amount; G.hud.notify(`+$${p.amount}`, 1.5, 'money'); G.audio?.cash(); }
    else if (p.kind === 'health') { if (pc.health >= 100) return; pc.health = 100; G.hud.notify('Gesundheit aufgefüllt', 2); G.audio?.pickup(); }
    else if (p.kind === 'armor') { if (pc.armor >= 100) return; pc.armor = 100; G.hud.notify('Schutzweste angelegt', 2); G.audio?.pickup(); }
    else if (p.kind === 'weapon') {
      const w = WEAPONS[p.id]; const ammo = p.ammo || w.startAmmo || w.mag * 3;
      const had = pl.owned.has(p.id); pl.giveWeapon(p.id, ammo);
      G.hud.notify(had ? `${w.name}: +${ammo} Munition` : `${w.name} aufgenommen`, 2.5); G.audio?.pickup();
      if (!had && !w.thrown) pl.selectWeapon(p.id);
    }
    if (p.opts.respawn) { p.active = false; p.g.visible = false; p.cool = p.opts.respawn; }
    else { G.scene.remove(p.g); p.dead = true; }
  }
}
