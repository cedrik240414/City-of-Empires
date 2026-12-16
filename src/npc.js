// KI-Figuren: Zivilisten, Polizisten, Soldaten, Gangmitglieder
import * as THREE from 'three';
import { G } from './state.js';
import { Character, randomOutfit } from './character.js';
import { WEAPONS } from './weapons.js';
import { Combat } from './combat.js';
import { blockRect, N, P, groundY, inBase, BASE, SW } from './layout.js';
import { clamp, damp, dampAngle, rand, pick, wrapAngle } from './util.js';

const _v = new THREE.Vector3();

export class NPC {
  constructor(role, x, z, opts = {}) {
    this.role = role;
    const outfit = opts.outfit || randomOutfit(role === 'gang' ? 'civilian' : role);
    if (role === 'gang') { outfit.shirt = pick(['#6a1a8a', '#1a1a1a', '#8a1a1a']); outfit.hat = 'cap'; outfit.hair = 'cap'; outfit.female = false; }
    this.char = new Character(outfit, { lite: !!opts.lite });
    this.char.brain = this;
    this.char.root.position.set(x, groundY(x, z), z);
    this.char.yaw = rand(-Math.PI, Math.PI);
    this.state = 'walk'; this.timer = rand(2, 8);
    this.walkSpeed = rand(1.1, 1.6);
    this.target = new THREE.Vector3(x, 0, z);
    this.hostile = role === 'gang' && opts.hostile;
    this.fireCd = rand(0.5, 1.5); this.burst = 0; this.clip = 0; this.stuckT = 0;
    this.health = role === 'soldier' ? 140 : role === 'police' ? 110 : 100;
    this.char.health = this.health; this.char.maxHealth = this.health;
    if (role === 'police') { this.char.armor = 30; this.giveWeapon(G.wanted >= 4 ? 'rifle' : G.wanted >= 3 ? 'smg' : 'pistol'); }
    if (role === 'soldier') { this.char.armor = 60; this.giveWeapon(Math.random() < 0.15 ? 'rpg' : 'rifle'); this.patrol = opts.patrol || []; this.pIdx = 0; this.walkSpeed = 1.4; }
    if (role === 'gang') this.giveWeapon(pick(['pistol', 'smg', 'pistol']));
    if (role === 'civilian' && opts.ring) this.setRing(opts.ring.bi, opts.ring.bj, x, z);
    this.vehicle = null;
  }
  giveWeapon(id) { this.weaponId = id; this.char.setWeapon(id); this.clip = WEAPONS[id].mag; }
  get pos() { return this.char.root.position; }

  // ----- Gehweg-Rundweg -----
  setRing(bi, bj, x, z) {
    this.bi = bi; this.bj = bj; const R = blockRect(bi, bj); const o = 2;
    this.corners = [[R.minX + o, R.minZ + o], [R.maxX - o, R.minZ + o], [R.maxX - o, R.maxZ - o], [R.minX + o, R.maxZ - o]];
    this.dirSign = Math.random() < 0.5 ? 1 : -1;
    // nächste Ecke wählen
    let best = 0, bd = 1e9; this.corners.forEach((c, i) => { const d = (c[0] - x) ** 2 + (c[1] - z) ** 2; if (d < bd) { bd = d; best = i; } });
    this.cIdx = best; this.target.set(this.corners[best][0], 0, this.corners[best][1]);
  }
  nextCorner() {
    const prev = this.corners[this.cIdx];
    // gelegentlich Straße überqueren (geradeaus weiter)
    if (Math.random() < 0.3) {
      const nxt = this.corners[(this.cIdx + this.dirSign + 4) % 4];
      const before = this.corners[(this.cIdx - this.dirSign + 4) % 4];
      const dx = Math.sign(prev[0] - before[0]), dz = Math.sign(prev[1] - before[1]);
      const nbi = this.bi + dx, nbj = this.bj + dz;
      if (nbi >= -N && nbi < N && nbj >= -N && nbj < N) {
        const tx = prev[0] + dx * (16 + 4), tz = prev[1] + dz * (16 + 4);
        this.crossing = true; this.target.set(tx, 0, tz);
        this.afterCross = { bi: nbi, bj: nbj };
        return;
      }
    }
    this.cIdx = (this.cIdx + this.dirSign + 4) % 4;
    this.target.set(this.corners[this.cIdx][0], 0, this.corners[this.cIdx][1]);
  }

  moveToward(tx, tz, speed, dt, face = true) {
    const p = this.pos; const dx = tx - p.x, dz = tz - p.z; const d = Math.hypot(dx, dz);
    const c = this.char;
    if (d < 0.05) { c.speed = damp(c.speed, 0, 8, dt); return d; }
    if (face) c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 7, dt);
    c.speed = damp(c.speed, speed, 5, dt);
    const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
    const mx = face ? fx : dx / d, mz = face ? fz : dz / d;
    p.x += mx * c.speed * dt; p.z += mz * c.speed * dt;
    return d;
  }
  collide(dt) {
    const p = this.pos; const before = _v.copy(p);
    const bx = p.x, bz = p.z;
    const h = G.world.col.resolveCircle(p, 0.3, p.y + 0.1, p.y + 1.7);
    if (h) { this.stuckT += dt; if (this.stuckT > 1.2) { this.char.yaw += rand(1, 2.5); this.stuckT = 0; if (this.state === 'walk' && this.corners) this.nextCorner(); } } else this.stuckT = Math.max(0, this.stuckT - dt);
    p.y = damp(p.y, groundY(p.x, p.z), 20, dt);
  }

  canSee(targetPos, maxD = 80) {
    const e = this.pos.clone().setY(this.pos.y + 1.6); const t = targetPos.clone(); const d = t.clone().sub(e); const dist = d.length();
    if (dist > maxD) return false; d.normalize();
    const h = G.world.col.raycast(e.x, e.y, e.z, d.x, d.y, d.z, dist);
    return !h;
  }

  onDamaged(attacker) {
    if (this.role === 'civilian') { this.flee(attacker?.root?.position || this.pos, 15); if (Math.random() < 0.5) G.audio?.scream(this.pos); }
    else { this.hostile = true; this.state = 'combat'; this.attacker = attacker; }
  }
  flee(from, dur = 12) {
    if (this.role !== 'civilian' || this.char.dead) return;
    if (this.state !== 'flee' && Math.random() < 0.3) G.audio?.scream(this.pos);
    this.state = 'flee'; this.timer = dur; this.fleeFrom = from.clone(); this.crossing = false;
  }
  ejectFromVehicle(v) {
    // aus Auto gezogen
    const c = this.char; G.scene.attach(c.root); c.seated = false; c.root.rotation.set(0, 0, 0);
    const d = v.doorPos(); c.root.position.set(d.x + 0.8 * Math.cos(v.yaw), groundY(d.x, d.z), d.z - 0.8 * Math.sin(v.yaw));
    this.vehicle = null; if (v.ai) v.ai.dead = true; v.ai = null;
    if (this.role === 'civilian') { if (!this.corners) this.reRing(); this.flee(G.player.pos, 15); }
    else { this.state = 'combat'; this.hostile = true; }
    G.characters.includes(c) || G.characters.push(c);
    G.npcs.list.includes(this) || G.npcs.list.push(this);
  }
  reRing() {
    const p = this.pos; let bi = clamp(Math.floor(p.x / P), -N, N - 1), bj = clamp(Math.floor(p.z / P), -N, N - 1);
    this.setRing(bi, bj, p.x, p.z);
  }

  shootAt(target, dt, accuracy = 1) {
    const w = WEAPONS[this.weaponId]; if (!w) return;
    const c = this.char; c.aim = true;
    const tp = target.root.position.clone().add(new THREE.Vector3(0, target.seated ? 1.0 : 1.25, 0));
    const tv = target === G.player.char && G.player.vehicle ? G.player.vehicle.pos.clone().setY(G.player.vehicle.pos.y + 1) : tp;
    const dx = tv.x - this.pos.x, dz = tv.z - this.pos.z;
    c.yaw = dampAngle(c.yaw, Math.atan2(dx, dz), 10, dt);
    const dist = Math.hypot(dx, dz);
    c.pitch = Math.atan2(tv.y - (this.pos.y + 1.45), dist);
    this.fireCd -= dt;
    if (this.reloading > 0) { this.reloading -= dt; if (this.reloading <= 0) this.clip = w.mag; return; }
    if (this.fireCd > 0 || Math.abs(wrapAngle(Math.atan2(dx, dz) - c.yaw)) > 0.25) return;
    if (this.clip <= 0) { this.reloading = w.reload; c.startReload(w.reload); return; }
    // Salven
    if (w.auto) { this.burst--; if (this.burst <= 0) { this.burst = Math.floor(rand(3, 7)); this.fireCd = rand(0.6, 1.4); } else this.fireCd = w.rate * 1.2; }
    else this.fireCd = w.rate + rand(0.3, 0.9);
    this.clip--;
    c.update(0);
    const muzzle = c.muzzleWorld(new THREE.Vector3());
    const tSpeed = target === G.player.char ? (G.player.vehicle ? Math.abs(G.player.vehicle.speed) : target.speed) : 0;
    const spread = (0.03 + dist * 0.0012 + tSpeed * 0.006) * accuracy * (G.difficulty || 1);
    if (w.projectile === 'rocket') {
      const d = tv.clone().sub(muzzle).normalize().add(new THREE.Vector3(rand(-1, 1), rand(-0.5, 0.5), rand(-1, 1)).multiplyScalar(spread * 0.5)).normalize();
      G.effects.rocket(muzzle.clone().addScaledVector(d, 0.4), d, c); G.audio?.shot('rpg', muzzle); this.fireCd = 6; return;
    }
    const d = tv.clone().sub(muzzle).normalize().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(spread)).normalize();
    const hit = Combat.shoot(c, muzzle, d, w, { damageMul: this.role === 'soldier' ? 0.55 : 0.45 });
    G.effects.tracer(muzzle, hit.pos); G.effects.muzzle(muzzle, d, 0.9); G.audio?.shot(w.sound, muzzle);
    c.fireKick(1);
  }

  update(dt) {
    const c = this.char;
    if (c.dead) {
      if (c.launchV) { c.root.position.addScaledVector(c.launchV, dt); c.launchV.y -= 9.8 * dt; const gy = groundY(c.root.position.x, c.root.position.z); if (c.root.position.y < gy) { c.root.position.y = gy; c.launchV = null; } }
      this.deadT = (this.deadT || 0) + dt; c.update(dt); return;
    }
    if (this.vehicle) { c.steer = this.vehicle.steer; c.update(dt); return; }
    const P_ = G.player; const pc = P_.char; const pp = P_.pos;
    const distP = this.pos.distanceTo(pp);
    switch (this.role) {
      case 'civilian': this.updateCivilian(dt, distP); break;
      case 'police': this.updatePolice(dt, distP); break;
      case 'soldier': this.updateSoldier(dt, distP); break;
      case 'gang': this.updateGang(dt, distP); break;
    }
    this.collide(dt);
    c.update(dt);
  }

  updateCivilian(dt, distP) {
    const c = this.char; c.aim = false;
    // Auf gezielte Waffe reagieren
    if (G.player.aiming && distP < 12 && this.state !== 'flee') {
      const toMe = this.pos.clone().sub(G.player.pos).normalize(); const f = G.player.aimDirection().setY(0).normalize();
      if (toMe.dot(f) > 0.9) this.flee(G.player.pos, 10);
    }
    if (this.state === 'flee') {
      this.timer -= dt;
      const away = this.pos.clone().sub(this.fleeFrom).setY(0); if (away.lengthSq() < 0.01) away.set(1, 0, 0); away.normalize();
      const t = this.pos.clone().addScaledVector(away, 10);
      this.moveToward(t.x, t.z, 5.8, dt);
      if (this.timer <= 0) { this.state = 'walk'; this.reRing(); }
      return;
    }
    if (this.state === 'idle') {
      c.speed = damp(c.speed, 0, 6, dt); this.timer -= dt;
      c.lookYaw = Math.sin(G.elapsed * 0.3 + this.char.time) * 0.8;
      if (this.timer <= 0) { this.state = 'walk'; c.lookYaw = 0; }
      return;
    }
    if (!this.corners) this.reRing();
    // Fußgänger warten bei Rot nicht (vereinfacht), aber achten auf Autos
    let speed = this.walkSpeed;
    if (this.crossing) {
      for (const v of G.vehicles) { if (Math.abs(v.speed) > 2 && v.pos.distanceTo(this.pos) < 10) { const rel = this.pos.clone().sub(v.pos); if (rel.dot(v.forward) > 0) speed = 0; } }
    }
    const d = this.moveToward(this.target.x, this.target.z, speed, dt);
    if (d < 0.8) {
      if (this.crossing) { this.crossing = false; this.setRing(this.afterCross.bi, this.afterCross.bj, this.pos.x, this.pos.z); this.nextCorner(); }
      else this.nextCorner();
      if (Math.random() < 0.15) { this.state = 'idle'; this.timer = rand(2, 7); }
    }
  }

  updatePolice(dt, distP) {
    const c = this.char; const pc = G.player.char;
    if (G.wanted <= 0 || pc.dead) {
      c.aim = false;
      // zum Auto zurück / Streife
      this.state = 'calm'; this.timer = (this.timer || 0) + dt; c.speed = damp(c.speed, 0, 5, dt);
      if (this.timer > 15) this.despawn = true;
      return;
    }
    const see = this.canSee(pc.root.position.clone().setY(pc.root.position.y + 1.4), 120);
    if (see) G.police?.seen();
    if (G.wanted === 1 && !G.player.vehicle) {
      // Festnahme versuchen
      c.aim = distP < 15;
      if (distP > 1.6) this.moveToward(G.player.pos.x, G.player.pos.z, distP > 6 ? 5.5 : 2.5, dt);
      else { c.speed = damp(c.speed, 0, 8, dt); c.yaw = dampAngle(c.yaw, Math.atan2(G.player.pos.x - this.pos.x, G.player.pos.z - this.pos.z), 8, dt); G.police?.arrestProgress(dt); }
      return;
    }
    this.combat(dt, distP, see, 1.0, 14);
  }

  combat(dt, distP, see, accuracy, prefDist) {
    const c = this.char; const pc = G.player.char;
    const target = pc;
    if (see) {
      this.lastSeen = G.player.pos.clone(); this.losT = 0;
      // Abstand halten + seitlich ausweichen
      const toP = G.player.pos.clone().sub(this.pos).setY(0); const d = toP.length(); toP.normalize();
      const strafe = new THREE.Vector3(-toP.z, 0, toP.x).multiplyScalar(Math.sin(G.elapsed * 0.7 + this.char.time) > 0 ? 1 : -1);
      let mv = new THREE.Vector3();
      if (d > prefDist + 6) mv.add(toP); else if (d < prefDist - 5) mv.sub(toP);
      mv.addScaledVector(strafe, 0.6);
      if (mv.lengthSq() > 0.01) { mv.normalize(); const sp = d > prefDist + 10 ? 4.5 : 2.2; this.pos.x += mv.x * sp * dt; this.pos.z += mv.z * sp * dt; c.speed = damp(c.speed, sp, 5, dt); }
      else c.speed = damp(c.speed, 0, 5, dt);
      this.shootAt(target, dt, accuracy);
    } else {
      c.aim = false;
      const goal = this.lastSeen || G.player.pos;
      this.moveToward(goal.x, goal.z, 5.2, dt);
      if (this.lastSeen && this.pos.distanceTo(this.lastSeen) < 2) this.lastSeen = G.player.pos.clone();
    }
  }

  updateSoldier(dt, distP) {
    const c = this.char; const pc = G.player.char;
    const hostile = (G.wanted >= 4 || this.hostile) && !pc.dead;
    if (hostile && distP < 160) {
      const see = this.canSee(pc.root.position.clone().setY(pc.root.position.y + 1.4), 160);
      if (see) G.police?.seen();
      this.combat(dt, distP, see, 0.65, 22);
      return;
    }
    c.aim = false;
    // Patrouille
    if (this.patrol && this.patrol.length) {
      const t = this.patrol[this.pIdx];
      const d = this.moveToward(t.x, t.z, this.walkSpeed, dt);
      if (d < 1) { this.pIdx = (this.pIdx + 1) % this.patrol.length; if (Math.random() < 0.4) { this.state = 'idle'; this.idleT = rand(2, 6); } }
      if (this.idleT > 0) { this.idleT -= dt; this.char.speed = 0; }
    } else c.speed = damp(c.speed, 0, 5, dt);
  }

  updateGang(dt, distP) {
    const c = this.char; const pc = G.player.char;
    if (this.hostile && !pc.dead && distP < 90) {
      const see = this.canSee(pc.root.position.clone().setY(pc.root.position.y + 1.4), 90);
      this.combat(dt, distP, see, 1.1, 10);
      return;
    }
    c.aim = false; c.speed = damp(c.speed, 0, 5, dt);
    c.lookYaw = Math.sin(G.elapsed * 0.4 + c.time) * 0.6;
    if (distP < 25 && this.provoke) this.hostile = true;
  }
}

// ---------------- Verwaltung ----------------
export class NPCManager {
  constructor() { this.list = []; this.spawnT = 0; this.targetCivs = 32; this.soldiersSpawned = false; }
  add(npc) { this.list.push(npc); G.scene.add(npc.char.root); G.characters.push(npc.char); return npc; }
  remove(npc) {
    G.scene.remove(npc.char.root);
    const i = G.characters.indexOf(npc.char); if (i >= 0) G.characters.splice(i, 1);
    if (npc.char.droppedWeapon) G.scene.remove(npc.char.droppedWeapon.model);
    npc.removed = true;
  }
  alertArea(pos, radius, source) {
    for (const n of this.list) {
      if (n.char.dead || n.vehicle) continue;
      const d = n.pos.distanceTo(pos); if (d > radius) continue;
      if (n.role === 'civilian') n.flee(pos, rand(10, 18));
      if (n.role === 'gang' && d < radius * 0.6 && source === G.player.char) n.hostile = true;
      if (n.role === 'soldier' && source === G.player.char && inBase(pos.x, pos.z)) n.hostile = true;
    }
    // Autofahrer geben Gas / bleiben stehen
    for (const v of G.vehicles) if (v.ai && v.pos.distanceTo(pos) < radius * 0.6) v.ai.panic = 8;
  }
  randomSidewalkPos(minD, maxD) {
    const pp = G.player.pos;
    for (let k = 0; k < 20; k++) {
      const bi = Math.floor(rand(-N, N)), bj = Math.floor(rand(-N, N)); const R = blockRect(bi, bj);
      const side = Math.floor(rand(0, 4)); const t = rand(0, 1); let x, z;
      if (side === 0) { x = R.minX + 2; z = R.minZ + t * (R.maxZ - R.minZ); }
      else if (side === 1) { x = R.maxX - 2; z = R.minZ + t * (R.maxZ - R.minZ); }
      else if (side === 2) { z = R.minZ + 2; x = R.minX + t * (R.maxX - R.minX); }
      else { z = R.maxZ - 2; x = R.minX + t * (R.maxX - R.minX); }
      const d = Math.hypot(x - pp.x, z - pp.z);
      if (d > minD && d < maxD) return { x, z, bi, bj };
    }
    return null;
  }
  spawnCivilian(minD = 40, maxD = 140) {
    const s = this.randomSidewalkPos(minD, maxD); if (!s) return;
    const n = new NPC('civilian', s.x, s.z, { ring: s });
    this.add(n);
  }
  spawnSoldiers() {
    const spots = G.world.baseSpots;
    for (let i = 0; i < 14; i++) {
      const s = spots.soldiers[i];
      const patrol = [s, { x: s.x + rand(-30, 30), z: s.z + rand(-30, 30) }, { x: s.x + rand(-30, 30), z: s.z + rand(-30, 30) }].map((p) => ({ x: clamp(p.x, BASE.minX + 5, BASE.maxX - 5), z: clamp(p.z, BASE.minZ + 5, BASE.maxZ - 5) }));
      this.add(new NPC('soldier', s.x, s.z, { patrol }));
    }
    // Wachen am Tor und auf Türmen
    this.add(new NPC('soldier', BASE.maxX + 5, -9, { patrol: [{ x: BASE.maxX + 5, z: -9 }] }));
    this.add(new NPC('soldier', BASE.maxX + 5, 9, { patrol: [{ x: BASE.maxX + 5, z: 9 }] }));
    for (const t of G.world.towers) { const n = new NPC('soldier', t.x, t.z, { patrol: [] }); n.char.root.position.y = t.y; n.onTower = t.y; this.add(n); }
    this.soldiersSpawned = true;
  }
  update(dt) {
    const pp = G.player.pos;
    // Zivilisten auffüllen
    const civs = this.list.filter((n) => n.role === 'civilian' && !n.removed);
    this.spawnT -= dt;
    const inCity = Math.abs(pp.x) < 420 && Math.abs(pp.z) < 420;
    if (this.spawnT <= 0 && civs.length < this.targetCivs && inCity) { this.spawnT = 0.15; this.spawnCivilian(civs.length < 10 ? 15 : 50, 140); }
    // Strandbesucher
    if (pp.x > 300 && civs.length < this.targetCivs && Math.random() < dt * 2) {
      const x = rand(380, 440), z = pp.z + rand(-120, 120); const n = new NPC('civilian', x, z); n.corners = [[x, z], [x + rand(-10, 10), z + rand(-30, 30)], [x + rand(-10, 10), z + rand(-30, 30)], [x, z + rand(-30, 30)]]; n.cIdx = 0; n.dirSign = 1; n.nextCorner = function () { this.cIdx = (this.cIdx + 1) % 4; this.target.set(this.corners[this.cIdx][0], 0, this.corners[this.cIdx][1]); }; this.add(n);
    }
    // Soldaten bei Annäherung an die Basis
    const nearBase = pp.x < BASE.maxX + 260;
    if (nearBase && !this.soldiersSpawned) this.spawnSoldiers();
    if (!nearBase && this.soldiersSpawned && pp.x > BASE.maxX + 400) { for (const n of this.list) if (n.role === 'soldier') this.remove(n); this.soldiersSpawned = false; }
    // Update & Aufräumen
    for (const n of this.list) {
      if (n.removed) continue;
      const d = n.pos.distanceTo(pp);
      if (n.onTower !== undefined && !n.char.dead) { n.char.root.position.y = n.onTower; if (!n.hostile && G.wanted < 4) { n.char.aim = false; n.char.speed = 0; n.char.update(dt); continue; } const see = n.canSee(G.player.char.root.position.clone().setY(G.player.char.root.position.y + 1.4), 160); if (see) n.shootAt(G.player.char, dt, 0.7); n.char.update(dt); continue; }
      // LOD: weit entfernte Figuren seltener animieren
      if (d > 90 && !n.vehicle) { n.lodT = (n.lodT || 0) + dt; if (n.lodT < 0.1) { continue; } const t = n.lodT; n.lodT = 0; n.update(t); }
      else n.update(dt);
      if (n.role === 'civilian' && !n.vehicle && d > 170) this.remove(n);
      else if (n.char.dead && n.deadT > 30 && d > 30) this.remove(n);
      else if (n.char.dead && d > 150) this.remove(n);
      else if (n.despawn && d > 60) this.remove(n);
      else if (n.role === 'police' && d > 250) this.remove(n);
    }
    this.list = this.list.filter((n) => !n.removed);
    // fallengelassene Waffen -> Pickup
    for (const n of this.list) { const dw = n.char.droppedWeapon; if (dw && !dw.done) { dw.done = true; G.scene.remove(dw.model); if (dw.id && n.role !== 'civilian') G.pickups?.spawnWeapon(dw.pos.clone().setY(groundY(dw.pos.x, dw.pos.z)), dw.id, true); } }
  }
}
