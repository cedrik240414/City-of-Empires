// Missionen, Marker und Waffenladen
import * as THREE from 'three';
import { G } from './state.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';
import { NPC } from './npc.js';
import { Vehicle } from './vehicles.js';
import { groundY, P, LOCATIONS, BASE } from './layout.js';
import { rand } from './util.js';

function markerMesh(color = 0xffd23a, r = 1.6) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2.2, 32, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
  m.position.y = 1.1; g.add(m);
  const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.85, r, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false })); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 4), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 1.5 })); arrow.rotation.x = Math.PI; arrow.position.y = 3.2; g.add(arrow); g.userData.arrow = arrow;
  return g;
}

const MISSIONS = [
  {
    id: 'm1', title: 'Neu in der Stadt', giver: { x: -1 * P + 60, z: 0 * P + 30 }, reward: 1500,
    intro: 'Marco: „Willkommen in Port Imperia. Erst mal brauchst du ein Auto. Schnapp dir eins und fahr zum Strand – ich warte am Pier."',
    stages: [
      { text: 'Steig in ein Fahrzeug.', check: () => !!G.player.vehicle },
      { text: 'Fahr zum Pier am Strand.', target: { x: 440, z: 120 }, radius: 10 },
    ],
  },
  {
    id: 'm2', title: 'Heiße Ware', giver: { x: 1 * P + 30, z: -2 * P + 14 }, reward: 4000,
    intro: 'Vince: „Ein Sammler zahlt gut für einen Vortex GT. Auf dem Parkplatz steht einer. Bring ihn unbeschädigt ins Lagerhaus im Hafenviertel – in unter 3 Minuten."',
    setup(m) { const v = new Vehicle('sports', 1 * P + 40, -2 * P + 40, 0, 0xd02010); G.scene.add(v.model); G.vehicles.push(v); m.car = v; },
    stages: [
      { text: 'Steig in den roten Vortex GT.', check: (m) => G.player.vehicle === m.car, targetFn: (m) => m.car.pos },
      { text: 'Bring den Wagen zum Lagerhaus (Hafen).', target: { x: -1 * P + 30, z: 3 * P + 60 }, radius: 8, time: 180, check: (m) => G.player.vehicle === m.car, fail: (m) => m.car.destroyed && 'Der Wagen wurde zerstört.' },
    ],
    done(m) { if (m.car.health < m.car.maxHealth * 0.6) { G.hud.notify('Der Wagen ist beschädigt – nur halber Lohn.', 4); return 0.5; } return 1; },
  },
  {
    id: 'm3', title: 'Revierkampf', giver: { x: 2 * P + 50, z: 2 * P + 14 }, reward: 6000,
    intro: 'Rosa: „Die Viper-Gang hat sich im Industriegebiet breitgemacht. Räum auf. Besorg dir vorher besser eine anständige Waffe."',
    setup(m) {
      m.gang = [];
      const cx = 2 * P + 40, cz = 3 * P + 40;
      for (let i = 0; i < 7; i++) { const n = new NPC('gang', cx + rand(-14, 14), cz + rand(-14, 14), { hostile: false }); n.provoke = true; G.npcs.add(n); m.gang.push(n); }
    },
    stages: [
      { text: 'Schalte die Viper-Gang im Industriegebiet aus.', targetFn: (m) => { const a = m.gang.find((n) => !n.char.dead); return a ? a.pos : null; }, check: (m) => m.gang.every((n) => n.char.dead) },
    ],
  },
  {
    id: 'm4', title: 'Operation Eisenfaust', giver: { x: -4 * P + 30, z: -0 * P + 14 }, reward: 15000,
    intro: 'Der Colonel: „In der Militärbasis im Westen steht ein KP-3 Kampfpanzer. Stiehl ihn und bring ihn zum Schrottplatz hinter dem Hafen. Rechne mit heftigem Widerstand."',
    stages: [
      { text: 'Dring in die Militärbasis ein und steig in einen Panzer.', check: () => G.player.vehicle?.kind === 'tank', targetFn: () => G.world.baseSpots.tanks[0] },
      { text: 'Bring den Panzer zum Schrottplatz.', target: { x: -3 * P + 40, z: 3 * P + 40 }, radius: 12, check: () => G.player.vehicle?.kind === 'tank' },
    ],
  },
  {
    id: 'm5', title: 'Luftbrücke', giver: { x: 1 * P + 45, z: 2 * P + 11 }, reward: 20000,
    intro: 'Dr. Weiss: „Wir brauchen dringend einen Hubschrauber. Hol den Kampfhubschrauber aus der Basis und lande ihn auf dem Dach des Krankenhauses."',
    stages: [
      { text: 'Stiehl den Hubschrauber vom Helipad der Militärbasis.', check: () => G.player.vehicle?.kind === 'heli', targetFn: () => G.world.baseSpots.heli },
      { text: 'Lande auf dem Dach des Krankenhauses.', targetFn: () => G.world.helipads?.[0], radius: 10, check: () => G.player.vehicle?.kind === 'heli' && G.player.vehicle.speed < 3 && Math.abs(G.player.vehicle.vel.y) < 1 && G.player.vehicle.pos.y > 20 },
    ],
  },
];

export class Missions {
  constructor() {
    this.done = new Set(); this.active = null; this.markers = [];
    for (const m of MISSIONS) { const mk = markerMesh(0xffd23a); mk.position.set(m.giver.x, groundY(m.giver.x, m.giver.z), m.giver.z); G.scene.add(mk); this.markers.push({ m, mk }); }
    const shop = LOCATIONS.gunshop; this.shopMarker = markerMesh(0x3aff6a, 1.2); this.shopMarker.position.set(shop.x, groundY(shop.x, shop.z), shop.z); G.scene.add(this.shopMarker);
    this.targetMarker = markerMesh(0xffd23a, 3); this.targetMarker.visible = false; G.scene.add(this.targetMarker);
    this.blip = null; this.shopOpen = false;
  }
  start(m) {
    this.active = { def: m, stage: 0, t: 0, timeLeft: null };
    G.hud.bigMessage(m.title, '', '#ffd23a', 3);
    G.hud.subtitle(m.intro, 9);
    m.setup?.(this.active); G.audio?.mission();
    this.enterStage();
  }
  enterStage() {
    const a = this.active; const s = a.def.stages[a.stage];
    G.hud.objective(s.text);
    a.timeLeft = s.time || null;
  }
  fail(reason) {
    if (!this.active) return;
    G.hud.bigMessage('MISSION GESCHEITERT', reason || '', '#c0141a', 4);
    if (this.active.def.id === 'm3') for (const n of this.active.gang || []) n.hostile = false;
    this.active = null; G.hud.objective(''); this.targetMarker.visible = false; this.blip = null;
  }
  complete() {
    const a = this.active; const mul = a.def.done ? a.def.done(a) : 1; const pay = Math.round(a.def.reward * mul);
    G.money += pay; this.done.add(a.def.id);
    G.hud.bigMessage('MISSION ERFÜLLT', `+$${pay}`, '#3aff6a', 4); G.audio?.mission();
    this.active = null; G.hud.objective(''); this.targetMarker.visible = false; this.blip = null;
    if (this.done.size === MISSIONS.length) setTimeout(() => G.hud.bigMessage('PORT IMPERIA GEHÖRT DIR', 'Alle Missionen abgeschlossen!', '#ffd23a', 6), 4500);
  }
  update(dt) {
    const pp = G.player.pos; const t = G.elapsed;
    for (const { m, mk } of this.markers) {
      mk.visible = !this.done.has(m.id) && !this.active;
      mk.userData.arrow.position.y = 3.2 + Math.sin(t * 3) * 0.2; mk.userData.arrow.rotation.y = t * 2;
      if (mk.visible && !G.player.vehicle && Math.hypot(pp.x - m.giver.x, pp.z - m.giver.z) < 1.8) this.start(m);
    }
    // Waffenladen
    const shop = LOCATIONS.gunshop; this.shopMarker.userData.arrow.rotation.y = t * 2;
    const nearShop = !G.player.vehicle && Math.hypot(pp.x - shop.x, pp.z - shop.z) < 1.8;
    if (nearShop && !this.shopOpen && !this.shopClosedNear) { this.shopOpen = true; G.hud.openShop(); }
    if (!nearShop) this.shopClosedNear = false;
    if (!this.active) return;
    const a = this.active; const s = a.def.stages[a.stage];
    if (s.fail) { const f = s.fail(a); if (f) { this.fail(f); return; } }
    if (a.timeLeft !== null) { a.timeLeft -= dt; G.hud.timer(a.timeLeft); if (a.timeLeft <= 0) { this.fail('Die Zeit ist abgelaufen.'); return; } } else G.hud.timer(null);
    let tgt = s.target || (s.targetFn && s.targetFn(a));
    if (tgt) {
      const y = tgt.y !== undefined ? tgt.y : groundY(tgt.x, tgt.z);
      this.targetMarker.visible = !!s.radius; this.targetMarker.position.set(tgt.x, y, tgt.z);
      this.targetMarker.userData.arrow.position.y = 3.2 + Math.sin(t * 3) * 0.3;
      this.blip = tgt;
    } else { this.targetMarker.visible = false; this.blip = null; }
    let ok = true;
    if (s.radius && tgt) ok = Math.hypot(pp.x - tgt.x, pp.z - tgt.z) < s.radius;
    if (s.check) ok = ok && s.check(a);
    if (ok) { a.stage++; if (a.stage >= a.def.stages.length) this.complete(); else { this.enterStage(); G.audio?.pickup(); } }
  }
  buy(id, ammoOnly) {
    const w = WEAPONS[id]; const pl = G.player;
    const price = ammoOnly ? w.ammoPrice || w.price : w.price;
    if (G.money < price) { G.hud.notify('Nicht genug Geld!', 2); return false; }
    G.money -= price;
    if (ammoOnly) pl.giveWeapon(id, w.thrown ? 3 : w.mag * 2); else { pl.giveWeapon(id, w.startAmmo); if (!w.thrown) pl.selectWeapon(id); }
    G.audio?.cash(); return true;
  }
}
export { WEAPON_ORDER };
