// Fahndungsstufe, Polizeieinsätze und Verfolgungsjagden
import * as THREE from 'three';
import { G } from './state.js';
import { Vehicle, Heli } from './vehicles.js';
import { NPC } from './npc.js';
import { clamp, rand, wrapAngle, damp, pick } from './util.js';
import { N, P, groundY, inBase } from './layout.js';

const CRIMES = { shooting: [1, 0], assault: [1, 0], murder: [2, 1], killCop: [3, 1], killSoldier: [4, 1], carjack: [1, 0], hitPed: [1, 0], vehicleDamage: [1, 0], explosion: [2, 1], trespass: [4, 0] };

// Verfolgungs-KI für Einsatzfahrzeuge
class PursuitAI {
  constructor(v) { this.v = v; this.stuckT = 0; this.reverseT = 0; this.deployed = false; }
  update(dt) {
    const v = this.v; if (v.destroyed) return;
    const tp = G.player.pos.clone(); const pv = G.player.vehicle;
    if (pv) tp.addScaledVector(pv.vel, 0.6);
    const to = tp.clone().sub(v.pos); const dist = to.length();
    const desired = Math.atan2(to.x, to.z); let diff = wrapAngle(desired - v.yaw);
    v.siren = G.wanted > 0;
    if (G.wanted <= 0) { v.throttle = 0; v.brake = 0.5; return; }
    // Vor Ort aussteigen, wenn Spieler zu Fuß
    if (!pv && dist < 22 && Math.abs(v.speed) < 6) {
      v.throttle = 0; v.brake = 1; v.steerInput = 0;
      if (!this.deployed) { this.deployed = true; G.police.deployOfficers(v); }
      return;
    }
    if (this.deployed && (pv || dist > 60)) { /* Beamte bleiben zu Fuß */ v.throttle = 0; v.brake = 1; return; }
    v.steerInput = clamp(diff * 2.5, -1, 1);
    const target = dist < 15 && pv ? Math.max(8, Math.abs(pv.speed) + 6) : 40;
    v.throttle = Math.abs(diff) > 1.6 && dist < 25 ? -1 : v.speed < target ? 1 : 0;
    v.brake = Math.abs(diff) > 0.9 && v.speed > 18 ? 0.6 : 0;
    v.handbrake = Math.abs(diff) > 1.2 && v.speed > 12;
    if (v.throttle > 0.5 && Math.abs(v.speed) < 1) { this.stuckT += dt; if (this.stuckT > 1.5) { this.reverseT = 1.2; this.stuckT = 0; } } else this.stuckT = 0;
    if (this.reverseT > 0) { this.reverseT -= dt; v.throttle = -1; v.steerInput = -v.steerInput; v.handbrake = false; }
  }
}

// Polizeihubschrauber mit Schützen
class HeliAI {
  constructor(h) { this.h = h; this.fireCd = 2; this.orbit = rand(0, 6); }
  update(dt) {
    const h = this.h; if (h.destroyed) return;
    this.orbit += dt * 0.25;
    const pp = G.player.pos; const tx = pp.x + Math.cos(this.orbit) * 35, tz = pp.z + Math.sin(this.orbit) * 35;
    const ty = Math.max(groundY(tx, tz), G.world.col.heightAt(tx, tz, 999)) + 32;
    const to = new THREE.Vector3(tx - h.pos.x, 0, tz - h.pos.z);
    const yawT = Math.atan2(pp.x - h.pos.x, pp.z - h.pos.z);
    h.steerInput = clamp(wrapAngle(yawT - h.yaw) * 1.5, -1, 1);
    const f = h.forward, r = h.right;
    h.throttle = clamp(to.dot(f) / 20, -1, 1); h.strafeInput = clamp(to.dot(r) / 20, -1, 1);
    h.liftInput = clamp((ty - h.pos.y) / 8, -1, 1);
    // Schütze
    this.fireCd -= dt;
    if (this.fireCd <= 0 && G.wanted >= 3) {
      this.fireCd = 0.18; if (Math.random() < 0.02) this.fireCd = 2;
      const from = h.pos.clone().add(new THREE.Vector3(0, 0.6, 0)).addScaledVector(r, 1.3);
      const tgt = pp.clone().add(new THREE.Vector3(0, 1, 0));
      const d = tgt.clone().sub(from).normalize().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.06)).normalize();
      const shooter = h.driver;
      const hit = G.combat.shoot(shooter, from, d, { range: 200, damage: 14 }, { damageMul: 0.6 });
      G.effects.tracer(from, hit.pos); G.audio?.shot('rifle', from);
    }
  }
}

export class Police {
  constructor() { this.units = []; this.heat = 0; this.unseenT = 0; this.spawnT = 0; this.arrestT = 0; this.lastSeenT = 0; this.flash = false; }
  reset() { for (const u of this.units) this.removeUnit(u); this.units = []; G.wanted = 0; this.unseenT = 0; this.arrestT = 0; }
  crime(type, pos) {
    const c = CRIMES[type]; if (!c) return;
    const [min, add] = c;
    // Zeugen: Polizei in der Nähe oder Zivilisten
    let witnessed = type === 'trespass' || type === 'killSoldier' || type === 'explosion';
    for (const n of G.npcs.list) {
      if (n.char.dead) continue; const d = n.pos.distanceTo(pos);
      if ((n.role === 'police' && d < 80) || (n.role === 'civilian' && d < 30) || (n.role === 'soldier' && d < 120)) { witnessed = true; break; }
    }
    for (const u of this.units) if (u.vehicle && !u.vehicle.destroyed && u.vehicle.pos.distanceTo(pos) < 80) witnessed = true;
    if (!witnessed && type !== 'shooting') return;
    if (!witnessed && type === 'shooting' && Math.random() < 0.85) return;
    const before = G.wanted;
    G.wanted = clamp(Math.max(G.wanted, min) + (G.wanted > 0 ? add : 0) * (Math.random() < 0.5 ? 1 : 0), 0, 5);
    if (type === 'killCop' || type === 'killSoldier') G.wanted = clamp(Math.max(G.wanted, min) + (Math.random() < 0.4 ? 1 : 0), 0, 5);
    if (G.wanted > before) { G.hud.notify(['', 'Die Polizei sucht dich.', 'Fahndung verstärkt!', 'SEK-Einheiten im Anmarsch!', 'Das Militär wurde alarmiert!', 'Höchste Fahndungsstufe!'][G.wanted], 3); this.spawnT = Math.min(this.spawnT, 1); }
    this.unseenT = 0;
  }
  seen() { this.unseenT = 0; this.lastSeenT = G.elapsed; }
  arrestProgress(dt) {
    if (G.player.vehicle || G.player.char.dead) return;
    this.arrestT += dt;
    if (this.arrestT > 2.5) { this.arrestT = 0; G.player.busted(); this.reset(); }
  }
  deployOfficers(v) {
    for (const side of [1, -1]) {
      const p = v.pos.clone().add(new THREE.Vector3(side * 2 * Math.cos(v.yaw), 0, -side * 2 * Math.sin(v.yaw)));
      const n = new NPC(v.military ? 'soldier' : 'police', p.x, p.z);
      n.hostile = true; n.state = 'combat';
      G.npcs.add(n); this.units.push({ npc: n });
    }
    if (v.driver && v.driver.brain) { const d = v.driver.brain; d.ejectFromVehicle(v); d.hostile = true; d.state = 'combat'; }
  }
  spawnUnit() {
    const pp = G.player.pos;
    // auf einer Straße in 90–160 m Entfernung
    for (let k = 0; k < 15; k++) {
      let x, z;
      if (Math.random() < 0.5) { x = Math.round(rand(-N, N)) * P + rand(-3, 3); z = pp.z + rand(-160, 160); }
      else { z = Math.round(rand(-N, N)) * P + rand(-3, 3); x = pp.x + rand(-160, 160); }
      if (Math.abs(x) > N * P + 6 || Math.abs(z) > N * P + 6) { if (!(x < -N * P && Math.abs(z) < 6)) continue; }
      const d = Math.hypot(x - pp.x, z - pp.z); if (d < 80 || d > 170) continue;
      if (G.vehicles.some((v) => v.pos.distanceTo(new THREE.Vector3(x, 0, z)) < 8)) continue;
      const military = G.wanted >= 4 && Math.random() < 0.5;
      const v = new Vehicle(military ? 'jeep' : 'police', x, z, Math.atan2(pp.x - x, pp.z - z));
      v.military = military; v.ai = null; v.pursuit = new PursuitAI(v);
      G.scene.add(v.model); G.vehicles.push(v);
      const npc = G.traffic.addDriver(v, military ? 'soldier' : 'police');
      this.units.push({ vehicle: v, npc });
      return;
    }
  }
  spawnHeli() {
    const pp = G.player.pos;
    const h = new Heli(pp.x + rand(-150, 150), pp.z + rand(-150, 150), 0, false, 60);
    h.T.name = 'Polizeihubschrauber'; h.heliAI = new HeliAI(h);
    G.scene.add(h.model); G.vehicles.push(h);
    // Pilot (unsichtbar)
    const pilot = new NPC('police', h.pos.x, h.pos.z, { lite: true }); pilot.vehicle = h; h.driver = pilot.char; pilot.char.root.visible = false;
    G.npcs.list.push(pilot); G.characters.push(pilot.char);
    this.units.push({ vehicle: h, npc: pilot, heli: true });
    // Suchscheinwerfer
    if (!this.spot) { this.spot = new THREE.SpotLight(0xeef4ff, 0, 160, 0.22, 0.4, 1.2); G.scene.add(this.spot, this.spot.target); }
  }
  removeUnit(u) {
    if (u.vehicle) { G.scene.remove(u.vehicle.model); const i = G.vehicles.indexOf(u.vehicle); if (i >= 0) G.vehicles.splice(i, 1); }
    if (u.npc) G.npcs.remove(u.npc);
  }
  update(dt) {
    const pp = G.player.pos;
    // Polizeikontakt prüfen (Sichtlinie bei Einheiten in der Nähe)
    if (G.wanted > 0) {
      for (const u of this.units) {
        if (u.vehicle && !u.vehicle.destroyed && u.vehicle.pos.distanceTo(pp) < (u.heli ? 140 : 60)) this.seen();
      }
      this.unseenT += dt;
      const coolDown = 12 + G.wanted * 6;
      this.flash = this.unseenT > 4;
      if (this.unseenT > coolDown) { G.wanted--; this.unseenT = 0; if (G.wanted === 0) G.hud.notify('Fahndung eingestellt.', 3); }
      // Einheiten nachschicken
      const desired = Math.min(8, G.wanted * 2); const cars = this.units.filter((u) => u.vehicle && !u.heli && !u.vehicle.destroyed).length;
      this.spawnT -= dt;
      const inCityish = pp.x > -480 || G.wanted >= 4;
      if (this.spawnT <= 0 && cars < desired && inCityish) { this.spawnT = rand(3, 7) / G.wanted; this.spawnUnit(); }
      if (G.wanted >= 3 && !this.units.some((u) => u.heli && !u.vehicle.destroyed)) this.spawnHeli();
    } else { this.flash = false; }
    this.arrestT = Math.max(0, this.arrestT - dt * 0.5);
    // KI
    for (const u of this.units) {
      if (u.vehicle?.pursuit) u.vehicle.pursuit.update(dt);
      if (u.vehicle?.heliAI) {
        if (G.wanted > 0) u.vehicle.heliAI.update(dt); else { u.vehicle.liftInput = 1; u.vehicle.throttle = 1; }
      }
    }
    // Suchscheinwerfer des Hubschraubers
    const heli = this.units.find((u) => u.heli && !u.vehicle.destroyed);
    if (this.spot) {
      if (heli) { this.spot.position.copy(heli.vehicle.pos); this.spot.target.position.copy(pp); this.spot.intensity = 600 * (G.night || 0) + 50; }
      else this.spot.intensity = 0;
    }
    // Aufräumen
    for (const u of this.units) {
      const far = (u.vehicle ? u.vehicle.pos : u.npc?.pos)?.distanceTo(pp) ?? 999;
      if ((G.wanted === 0 && far > 120) || far > 350 || u.npc?.removed && !u.vehicle) { this.removeUnit(u); u.dead = true; }
    }
    this.units = this.units.filter((u) => !u.dead);
  }
}
