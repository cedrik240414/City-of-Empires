// Straßenverkehr: KI-Autos folgen Fahrspuren, halten an Ampeln, weichen Hindernissen aus
import * as THREE from 'three';
import { G } from './state.js';
import { Vehicle, CAR_TYPES } from './vehicles.js';
import { NPC } from './npc.js';
import { N, P, LANES } from './layout.js';
import { clamp, rand, pick, wrapAngle, damp } from './util.js';

const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]]; // +x, +z, -x, -z
const RIGHT = [[0, 1], [-1, 0], [0, -1], [1, 0]];
const AXIS = ['X', 'Z', 'X', 'Z'];
const TYPES = ['sedan', 'sedan', 'sedan', 'suv', 'suv', 'taxi', 'sports', 'van'];

export class DriveAI {
  constructor(v, i, j, dir, lane) {
    this.v = v; this.i = i; this.j = j; this.dir = dir; this.lane = lane;
    this.wps = []; this.cruise = rand(10, 14); this.panic = 0; this.stuckT = 0; this.reverseT = 0; this.hornT = 0;
    this.planSegment(true);
  }
  laneOff(dir) { return LANES[this.lane]; }
  // Wegpunkte für ein Straßensegment + Abbiegen hinzufügen
  planSegment(first) {
    const d = DIRS[this.dir], r = RIGHT[this.dir], off = this.laneOff();
    const ax = this.i * P, az = this.j * P; const bx = ax + d[0] * P, bz = az + d[1] * P;
    const s = new THREE.Vector3(ax + d[0] * 10 + r[0] * off, 0, az + d[1] * 10 + r[1] * off);
    const e = new THREE.Vector3(bx - d[0] * 10 + r[0] * off, 0, bz - d[1] * 10 + r[1] * off);
    if (!first) this.wps.push({ p: s });
    for (let k = 1; k <= 3; k++) this.wps.push({ p: s.clone().lerp(e, k / 4) });
    this.wps.push({ p: e, stop: AXIS[this.dir] });
    // nächste Richtung wählen
    const ni = this.i + d[0], nj = this.j + d[1];
    const opts = [];
    for (const [nd, w] of [[this.dir, 3], [(this.dir + 1) % 4, 1.5], [(this.dir + 3) % 4, 1.5]]) {
      const dd = DIRS[nd]; const ti = ni + dd[0], tj = nj + dd[1];
      if (ti >= -N && ti <= N && tj >= -N && tj <= N) opts.push([nd, w]);
    }
    if (!opts.length) opts.push([(this.dir + 2) % 4, 1]);
    let tot = opts.reduce((a, o) => a + o[1], 0), rr = Math.random() * tot, nd = opts[0][0];
    for (const o of opts) { rr -= o[1]; if (rr <= 0) { nd = o[0]; break; } }
    // Kurve
    const nd_ = DIRS[nd], nr = RIGHT[nd];
    const ns = new THREE.Vector3(ni * P + nd_[0] * 10 + nr[0] * off, 0, nj * P + nd_[1] * 10 + nr[1] * off);
    let ctrl;
    if (nd === this.dir) ctrl = e.clone().lerp(ns, 0.5);
    else if (d[0] !== 0) ctrl = new THREE.Vector3(ns.x, 0, e.z); else ctrl = new THREE.Vector3(e.x, 0, ns.z);
    if (nd === (this.dir + 2) % 4) ctrl = new THREE.Vector3(ni * P, 0, nj * P);
    for (let k = 1; k < 4; k++) { const t = k / 4; const a = e.clone().lerp(ctrl, t), b = ctrl.clone().lerp(ns, t); this.wps.push({ p: a.lerp(b, t), turn: nd !== this.dir }); }
    this.i = ni; this.j = nj; this.dir = nd;
  }
  update(dt) {
    const v = this.v; if (v.destroyed) return;
    if (this.wps.length < 6) this.planSegment(false);
    // Erreichte Wegpunkte entfernen
    while (this.wps.length) {
      const w = this.wps[0]; const to = w.p.clone().sub(v.pos).setY(0);
      if (to.length() < 3.5 || (to.dot(v.forward) < 0 && to.length() < 8)) { this.wps.shift(); } else break;
    }
    // Ziel: Vorausschau
    let tgt = this.wps[0].p; for (const w of this.wps) { if (w.p.distanceTo(v.pos) > 7) { tgt = w.p; break; } }
    const desired = Math.atan2(tgt.x - v.pos.x, tgt.z - v.pos.z);
    const diff = wrapAngle(desired - v.yaw);
    let speed = this.cruise;
    if (this.wps.slice(0, 4).some((w) => w.turn)) speed = Math.min(speed, 6.5);
    // Ampel
    const sw = this.wps.find((w) => w.stop);
    if (sw) {
      const dist = sw.p.distanceTo(v.pos); const st = G.world.lightState(sw.stop);
      if (st !== 'green' && dist < 30 && dist > 2.5) speed = Math.min(speed, Math.max(0, (dist - 3) * 0.8));
      if (dist < 3) sw.stop = null;
    }
    // Hindernisse voraus
    const f = v.forward; let block = 99;
    for (const o of G.vehicles) {
      if (o === v || (o.kind === 'heli' && o.pos.y > v.pos.y + 3)) continue;
      const rel = o.pos.clone().sub(v.pos); const ahead = rel.dot(f); if (ahead < 0 || ahead > 25) continue;
      const lat = Math.abs(rel.x * f.z - rel.z * f.x); if (lat < 2.4) block = Math.min(block, ahead - v.halfLen - o.halfLen);
    }
    for (const c of G.characters) {
      if (c.dead || c.seated || !c.root.visible) continue;
      const rel = c.root.position.clone().sub(v.pos); const ahead = rel.dot(f); if (ahead < 0 || ahead > 16) continue;
      const lat = Math.abs(rel.x * f.z - rel.z * f.x); if (lat < 1.8) { block = Math.min(block, ahead - v.halfLen); if (c.isPlayer && ahead < 10) { this.hornT += dt; if (this.hornT > 1.5) { G.audio?.horn(v.pos); this.hornT = -3; } } }
    }
    if (block < 25) speed = Math.min(speed, Math.max(0, (block - 2.5) * 0.9));
    if (this.panic > 0) { this.panic -= dt; speed = Math.max(speed, block > 12 ? 17 : speed); }
    // Steuerung
    const vf = v.speed;
    v.steerInput = clamp(diff * 2.2, -1, 1);
    if (vf < speed - 0.5) { v.throttle = clamp((speed - vf) / 4, 0.2, 1); v.brake = 0; }
    else if (vf > speed + 0.8) { v.throttle = 0; v.brake = clamp((vf - speed) / 5, 0.2, 1); }
    else { v.throttle = 0.1; v.brake = 0; }
    if (speed < 0.3 && vf < 0.5) { v.throttle = 0; v.brake = 1; }
    v.handbrake = false;
    // Festgefahren?
    if (v.throttle > 0.3 && Math.abs(vf) < 0.5) { this.stuckT += dt; if (this.stuckT > 3) { this.reverseT = 1.5; this.stuckT = 0; } } else this.stuckT = 0;
    if (this.reverseT > 0) { this.reverseT -= dt; v.throttle = -0.7; v.brake = 0; v.steerInput = -v.steerInput; }
  }
}

export class Traffic {
  constructor() { this.cars = []; this.target = 22; this.spawnT = 0; }
  spawnCar(minD = 90, maxD = 260, type) {
    const pp = G.player.pos;
    for (let k = 0; k < 12; k++) {
      const i = Math.floor(rand(-N, N + 1)), j = Math.floor(rand(-N, N + 1)); const dir = Math.floor(rand(0, 4));
      const d = DIRS[dir]; const ni = i + d[0], nj = j + d[1]; if (ni < -N || ni > N || nj < -N || nj > N) continue;
      const lane = Math.random() < 0.5 ? 0 : 1; const r = RIGHT[dir];
      const t = rand(0.15, 0.6);
      const x = i * P + d[0] * (10 + t * (P - 20)) + r[0] * LANES[lane], z = j * P + d[1] * (10 + t * (P - 20)) + r[1] * LANES[lane];
      const dist = Math.hypot(x - pp.x, z - pp.z); if (dist < minD || dist > maxD) continue;
      if (G.vehicles.some((v) => v.pos.distanceTo(new THREE.Vector3(x, 0, z)) < 12)) continue;
      const v = new Vehicle(type || pick(TYPES), x, z, Math.atan2(d[0], d[1]));
      v.vel.set(d[0], 0, d[1]).multiplyScalar(8);
      const ai = new DriveAI(v, i, j, dir, lane);
      // Wegpunkte vor der aktuellen Position verwerfen
      ai.wps = ai.wps.filter((w) => w.p.clone().sub(v.pos).dot(v.forward) > 2);
      v.ai = ai;
      this.addDriver(v);
      G.scene.add(v.model); G.vehicles.push(v); this.cars.push(v);
      return v;
    }
    return null;
  }
  addDriver(v, role = 'civilian') {
    const npc = new NPC(role, v.pos.x, v.pos.z, { lite: true });
    npc.vehicle = v; v.driver = npc.char; npc.char.seated = true;
    v.model.userData.body.add(npc.char.root); npc.char.root.position.copy(v.model.userData.seat); npc.char.yaw = 0;
    G.npcs.list.push(npc); G.characters.push(npc.char);
    return npc;
  }
  removeCar(v) {
    G.scene.remove(v.model);
    const i = G.vehicles.indexOf(v); if (i >= 0) G.vehicles.splice(i, 1);
    if (v.driver && v.driver.brain) { const n = v.driver.brain; n.removed = true; const ci = G.characters.indexOf(v.driver); if (ci >= 0) G.characters.splice(ci, 1); }
    v.removed = true;
  }
  update(dt) {
    const pp = G.player.pos;
    this.spawnT -= dt;
    const inCity = Math.abs(pp.x) < 460 && Math.abs(pp.z) < 460;
    const active = this.cars.filter((c) => !c.removed);
    if (this.spawnT <= 0 && active.filter((c) => c.ai).length < this.target && inCity) { this.spawnT = 0.25; this.spawnCar(active.length < 6 ? 50 : 100, 260); }
    for (const v of active) {
      if (v.ai && !v.ai.dead && v.driver) v.ai.update(dt);
      else if (v !== G.player.vehicle) { v.throttle = 0; v.brake = 1; v.steerInput = 0; }
      const d = v.pos.distanceTo(pp);
      if (d > 320 && v !== G.player.vehicle) this.removeCar(v);
      else if (v.destroyed && d > 120) this.removeCar(v);
    }
    this.cars = this.cars.filter((c) => !c.removed);
  }
}
