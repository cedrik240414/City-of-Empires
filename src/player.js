// Spieler: Steuerung zu Fuß und in Fahrzeugen, Waffen, Kamera
import * as THREE from 'three';
import { G } from './state.js';
import { Character, randomOutfit } from './character.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';
import { Combat } from './combat.js';
import { clamp, lerp, damp, dampAngle, wrapAngle, rand } from './util.js';
import { groundY, inBase, LOCATIONS, BOUNDS, onRoad } from './layout.js';

const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Player {
  constructor(scene) {
    this.char = new Character(randomOutfit('player'));
    this.char.isPlayer = true; this.char.health = 100; this.char.armor = 0;
    scene.add(this.char.root);
    const s = LOCATIONS.playerSpawn; this.char.root.position.set(s.x, groundY(s.x, s.z), s.z);
    this.camYaw = Math.PI; this.camPitch = -0.15; this.camDist = 3.8; this.camMode = 0;
    this.vehicle = null; this.enterT = -1;
    this.ammo = {}; this.clip = {};
    this.owned = new Set(['fists', 'pistol']);
    this.giveWeapon('pistol', 60);
    this.weaponId = 'fists'; this.char.setWeapon('fists');
    this.fireCd = 0; this.stepT = 0; this.vy = 0; this.grounded = true;
    this.regenT = 0; this.deadT = -1; this.bustT = 0; this.lastShotT = -10;
    this.camPos = new THREE.Vector3(); this.camTarget = new THREE.Vector3(); this.firstFrame = true;
    this.lastMouseT = 0; this.spread = 0;
  }
  get pos() { return this.vehicle ? this.vehicle.pos : this.char.root.position; }

  giveWeapon(id, ammo) {
    const w = WEAPONS[id]; if (!w) return;
    const fresh = !this.owned.has(id);
    this.owned.add(id);
    if (w.thrown) { this.ammo[id] = (this.ammo[id] || 0) + ammo; return; }
    if (w.melee) return;
    if (fresh) { this.clip[id] = Math.min(w.mag, ammo); this.ammo[id] = ammo - this.clip[id]; }
    else this.ammo[id] = (this.ammo[id] || 0) + ammo;
  }
  selectWeapon(id) {
    if (!this.owned.has(id) || id === this.weaponId) return;
    if (WEAPONS[id].thrown && !(this.ammo[id] > 0)) return;
    this.weaponId = id; this.char.setWeapon(id); this.char.reloadT = -1; this.fireCd = 0.3;
    G.audio?.click(0.2);
  }
  cycleWeapon(dir) {
    const list = WEAPON_ORDER.filter((w) => this.owned.has(w) && (!WEAPONS[w].thrown || this.ammo[w] > 0));
    let i = list.indexOf(this.weaponId); i = (i + dir + list.length) % list.length; this.selectWeapon(list[i]);
  }

  update(dt) {
    const I = G.input; const c = this.char;
    // Maus -> Kamera
    const sens = 0.0022 * I.sens * (this.aiming && WEAPONS[this.weaponId]?.scope ? 0.25 : this.aiming ? 0.6 : 1);
    if (I.mouse.dx || I.mouse.dy) this.lastMouseT = G.elapsed;
    this.camYaw -= I.mouse.dx * sens; this.camPitch -= I.mouse.dy * sens * (I.invertY ? -1 : 1);
    this.camPitch = clamp(this.camPitch, -1.35, 1.2);
    if (I.hit('KeyV')) this.camMode = (this.camMode + 1) % 3;
    this.fireCd = Math.max(0, this.fireCd - dt);

    if (c.dead || this.deadT >= 0) { this.updateDeath(dt); return; }
    if (this.enterT >= 0) { this.updateEntering(dt); return; }
    if (this.vehicle) this.updateVehicle(dt); else this.updateOnFoot(dt);
    // Lebensregeneration bis 60 %
    this.regenT += dt; if (this.regenT > 5 && c.health < 60) c.health = Math.min(60, c.health + dt * 2);
    // Sperrgebiet
    if (inBase(this.pos.x, this.pos.z) && G.wanted < 4) { G.police?.crime('trespass', this.pos); if (!this.baseWarned) { G.hud.notify('⚠ Militärisches Sperrgebiet betreten! Das Militär eröffnet das Feuer.', 5); this.baseWarned = true; } }
    if (!inBase(this.pos.x, this.pos.z)) this.baseWarned = false;
  }

  // ---------------- zu Fuß ----------------
  updateOnFoot(dt) {
    const I = G.input; const c = this.char; const w = WEAPONS[this.weaponId];
    // Waffenwahl
    for (let k = 0; k < WEAPON_ORDER.length; k++) if (I.hit('Digit' + (k + 1))) this.selectWeapon(WEAPON_ORDER[k]);
    if (I.mouse.wheel) this.cycleWeapon(I.mouse.wheel > 0 ? 1 : -1);
    if (I.hit('KeyQ')) this.cycleWeapon(-1);
    const ranged = w && !w.melee && !w.thrown;
    this.aiming = I.mouse.right && !c.airborne;
    c.aim = (this.aiming || (ranged && I.mouse.left) || G.elapsed - this.lastShotT < 0.6) && ranged;
    // Bewegung
    let ix = 0, iz = 0;
    if (I.down('KeyW')) iz += 1; if (I.down('KeyS')) iz -= 1; if (I.down('KeyA')) ix += 1; if (I.down('KeyD')) ix -= 1;
    const stick = I.stick && (Math.abs(I.stick.x) > 0.15 || Math.abs(I.stick.y) > 0.15) ? I.stick : null;
    if (stick) { ix = -stick.x; iz = stick.y; }
    const moving = ix || iz;
    const sprint = I.down('ShiftLeft') && !c.aim;
    const walk = I.down('AltLeft') || I.down('ControlLeft');
    c.crouch = I.down('KeyC') && !sprint;
    let target = moving ? (sprint ? 6.8 : walk ? 1.5 : c.aim ? 2.6 : 4.1) : 0;
    if (c.crouch) target = Math.min(target, 1.6);
    if (this.char.health < 25) target *= 0.8;
    // Richtung relativ zur Kamera
    const camF = _v.set(Math.sin(this.camYaw), 0, Math.cos(this.camYaw));
    const camR = _v2.set(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    const dir = new THREE.Vector3().addScaledVector(camF, iz).addScaledVector(camR, -ix);
    if (dir.lengthSq() > 0) dir.normalize();
    const accel = c.airborne ? 2 : 10;
    c.speed = damp(c.speed, target, accel, dt);
    if (moving) this.moveDir = dir.clone();
    const md = this.moveDir || dir;
    if (c.aim) {
      c.yaw = dampAngle(c.yaw, this.camYaw, 18, dt);
    } else if (moving) {
      c.yaw = dampAngle(c.yaw, Math.atan2(md.x, md.z), sprint ? 7 : 10, dt);
    }
    // Kopf schaut in Kamerarichtung
    c.lookYaw = wrapAngle(this.camYaw - c.yaw); if (Math.abs(c.lookYaw) > 2) c.lookYaw = 0;
    c.pitch = this.camPitch * (c.aim ? 1 : 0.3);
    const p = c.root.position;
    p.addScaledVector(md, c.speed * dt);
    // Springen / Schwerkraft
    const gy = groundY(p.x, p.z);
    if (I.hit('Space') && !c.airborne) { this.vy = 4.6; c.airborne = true; }
    if (c.airborne || p.y > gy + 0.05) {
      this.vy -= 13 * dt; p.y += this.vy * dt;
      if (p.y <= gy) { p.y = gy; c.airborne = false; this.vy = 0; G.audio?.footstep(p, true); }
    } else p.y = damp(p.y, gy, 25, dt);
    // Wasser
    if (gy < -0.9) { p.x -= md.x * c.speed * dt; p.z -= md.z * c.speed * dt; }
    this.collideFoot();
    // Schritte
    if (!c.airborne && c.speed > 0.5) { this.stepT -= dt * c.speed / (c.speed > 5 ? 1.5 : 1.15); if (this.stepT <= 0) { this.stepT = 0.5; G.audio?.footstep(p, c.speed > 4, p.x > 368 ? 'sand' : 'hard'); } }
    // Waffen
    this.handleWeapons(dt, w);
    // Fahrzeug betreten
    if (I.hit('KeyF')) this.tryEnterVehicle();
    c.update(dt);
  }
  collideFoot() {
    const p = this.char.root.position;
    G.world.col.resolveCircle(p, 0.32, p.y + 0.1, p.y + 1.7);
    p.x = clamp(p.x, BOUNDS.minX, BOUNDS.maxX); p.z = clamp(p.z, BOUNDS.minZ, BOUNDS.maxZ);
    // Fahrzeuge (als Kreise)
    for (const v of G.vehicles) {
      if (v.pos.distanceToSquared(p) > 64) continue;
      if (v.kind === 'heli' && p.y > v.pos.y + 2) continue;
      for (const cc of v.circles()) {
        const dx = p.x - cc.x, dz = p.z - cc.z; const d = Math.hypot(dx, dz); const r = v.radius + 0.3;
        if (d < r && d > 1e-4) {
          p.x += dx / d * (r - d); p.z += dz / d * (r - d);
          const sp = Math.abs(v.speed);
          if (sp > 4 && v.driver !== this.char) {
            Combat.damageChar(this.char, sp * 3, v.driver, new THREE.Vector3(dx / d, 0, dz / d));
            G.cameraShake = 0.5;
          }
        }
      }
    }
    // andere Figuren
    for (const o of G.characters) { if (o === this.char || o.dead || !o.root.visible || o.seated) continue; const op = o.root.position; const dx = p.x - op.x, dz = p.z - op.z; const d2 = dx * dx + dz * dz; if (d2 < 0.36 && d2 > 1e-6) { const d = Math.sqrt(d2); p.x += dx / d * (0.6 - d) * 0.5; p.z += dz / d * (0.6 - d) * 0.5; op.x -= dx / d * (0.6 - d) * 0.5; op.z -= dz / d * (0.6 - d) * 0.5; } }
  }

  handleWeapons(dt, w) {
    const I = G.input; const c = this.char;
    if (!w) return;
    if (w.melee) {
      if (I.mouse.leftPressed && this.fireCd <= 0) {
        this.fireCd = w.rate; c.punch();
        setTimeout(() => {
          const f = new THREE.Vector3(Math.sin(c.yaw), 0, Math.cos(c.yaw));
          for (const o of G.characters) { if (o === c || o.dead) continue; const d = o.root.position.clone().sub(c.root.position); if (d.length() < 1.4 && d.normalize().dot(f) > 0.5) { Combat.damageChar(o, w.damage + rand(0, 8), c, f, 'body'); G.audio?.punch(o.root.position); G.police?.crime('assault', o.root.position); break; } }
        }, 150);
      }
      return;
    }
    if (w.thrown) {
      if (I.mouse.leftPressed && this.fireCd <= 0 && this.ammo[w.id] > 0) {
        this.fireCd = 1; this.ammo[w.id]--; c.punch();
        const dir = this.aimDirection();
        const origin = c.root.position.clone().add(new THREE.Vector3(0, 1.7, 0)).addScaledVector(dir, 0.5);
        const vel = dir.clone().multiplyScalar(15).add(new THREE.Vector3(0, 4, 0));
        setTimeout(() => G.effects.grenade(origin, vel, c), 120);
        if (this.ammo[w.id] <= 0) setTimeout(() => this.selectWeapon('fists'), 300);
      }
      return;
    }
    // Nachladen
    const clip = this.clip[w.id] || 0, reserve = this.ammo[w.id] || 0;
    if ((I.hit('KeyR') && clip < w.mag && reserve > 0) || (clip === 0 && reserve > 0 && c.reloadT < 0 && this.fireCd <= 0)) {
      if (c.reloadT < 0) { c.startReload(w.reload); G.audio?.reload(w.reload); this.reloadEnd = G.elapsed + w.reload; }
    }
    if (c.reloadT < 0 && this.reloadEnd && G.elapsed >= this.reloadEnd) {
      const need = w.mag - (this.clip[w.id] || 0); const take = Math.min(need, this.ammo[w.id] || 0);
      this.clip[w.id] = (this.clip[w.id] || 0) + take; this.ammo[w.id] -= take; this.reloadEnd = 0;
    }
    // Streuung
    const moveSpread = c.speed * 0.006 + (c.airborne ? 0.05 : 0);
    const baseSpread = (this.aiming ? w.aimSpread : w.spread) * (c.crouch ? 0.7 : 1);
    this.spread = damp(this.spread, baseSpread + moveSpread, 10, dt);
    const trigger = w.auto ? I.mouse.left : I.mouse.leftPressed;
    if (trigger && this.fireCd <= 0 && c.reloadT < 0) {
      if ((this.clip[w.id] || 0) <= 0) { G.audio?.click(0.3); this.fireCd = 0.25; return; }
      this.fireCd = w.rate; this.clip[w.id]--;
      this.lastShotT = G.elapsed; c.aim = true; c.yaw = this.camYaw;
      this.fire(w);
    }
  }
  aimDirection() {
    return new THREE.Vector3(0, 0, -1).applyQuaternion(G.camera.quaternion);
  }
  fire(w) {
    const c = this.char;
    c.update(0); // Pose sofort aktualisieren
    const camDir = this.aimDirection();
    const muzzle = c.muzzleWorld(new THREE.Vector3());
    // Ursprung entlang des Kamerastrahls auf Höhe des Spielers vorziehen
    const camPos = G.camera.position.clone();
    const toPlayer = c.root.position.clone().add(new THREE.Vector3(0, 1.5, 0)).sub(camPos).dot(camDir);
    const origin = camPos.addScaledVector(camDir, Math.max(0, toPlayer));
    G.stats.shots++;
    if (w.projectile === 'rocket') {
      // Ziel bestimmen
      const tgt = Combat.shoot(c, origin, camDir, { range: w.range, damage: 0 }, { probe: true });
      const d = tgt.pos.clone().sub(muzzle).normalize();
      G.effects.rocket(muzzle.clone().addScaledVector(d, 0.3), d, c);
      G.effects.muzzle(muzzle, d, 2);
      const back = muzzle.clone().addScaledVector(d, -1.2); for (let i = 0; i < 6; i++) G.effects.smoke(back, 0xcccccc, 0.6);
    } else {
      for (let i = 0; i < (w.pellets || 1); i++) {
        const sp = this.spread * (w.pellets > 1 ? 1 : 1);
        const d = camDir.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(sp)).normalize();
        const hit = Combat.shoot(c, origin, d, w);
        if (i < 3) G.effects.tracer(muzzle, hit.pos);
      }
      G.effects.muzzle(muzzle, c.muzzleDir(new THREE.Vector3()), w.id === 'shotgun' || w.id === 'sniper' ? 1.6 : w.id === 'pistol' ? 0.8 : 1);
      const ej = c.weaponModel?.userData.eject; if (ej) { const r = new THREE.Vector3(-Math.cos(c.yaw), 0, Math.sin(c.yaw)); G.effects.casing(ej.getWorldPosition(new THREE.Vector3()), r.multiplyScalar(-1)); }
    }
    G.audio?.shot(w.sound, muzzle);
    c.fireKick(1);
    // Rückstoß auf die Kamera
    this.camPitch += w.camRecoil * (this.aiming ? 0.7 : 1) * (1 + Math.random() * 0.4);
    this.camYaw += (Math.random() - 0.5) * w.camRecoil * 0.6;
    this.spread += w.spread * 0.4;
    if (w.id === 'shotgun') { const pump = c.weaponModel?.userData.pump; if (pump) { let t = 0; const iv = setInterval(() => { t += 0.05; pump.position.z = pump.userData.rest - Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.09; if (t >= 0.5) clearInterval(iv); }, 16); } }
    G.police?.crime('shooting', c.root.position);
    G.npcs?.alertArea(c.root.position, 60, c);
  }

  // ---------------- Fahrzeuge ----------------
  tryEnterVehicle() {
    const p = this.char.root.position; let best = null, bd = 6;
    for (const v of G.vehicles) {
      if (v.destroyed || v.locked) continue;
      const d = Math.min(v.pos.distanceTo(p) - v.radius, v.doorPos().distanceTo(p));
      if (d < bd && (v.kind !== 'heli' || Math.abs(v.pos.y - p.y) < 2)) { bd = d; best = v; }
    }
    if (!best || bd > 3.5) return;
    this.enterT = 0; this.enterVehicle = best; this.enterFrom = p.clone();
    this.char.aim = false; this.char.setWeapon(null);
    // Fahrer herausziehen
    if (best.driver && best.driver !== this.char) {
      const npc = best.driver.brain; best.driver = null;
      if (npc) npc.ejectFromVehicle(best);
      G.police?.crime('carjack', best.pos);
    }
  }
  updateEntering(dt) {
    const v = this.enterVehicle; const c = this.char;
    this.enterT += dt;
    const door = v.doorPos(); const t = Math.min(1, this.enterT / 0.45);
    c.root.position.lerpVectors(this.enterFrom, door, t);
    c.yaw = dampAngle(c.yaw, v.yaw, 10, dt); c.speed = 2 * (1 - t);
    c.update(dt);
    if (this.enterT > 0.55) {
      this.enterT = -1; this.vehicle = v; v.driver = c; c.speed = 0;
      if (v.kind === 'car') {
        c.seated = true; v.model.userData.body.add(c.root);
        c.root.position.copy(v.model.userData.seat); c.root.rotation.set(0, 0, 0); c.yaw = 0;
      } else c.root.visible = false;
      G.hud.notify(v.T.name, 2);
      if (!this.ownedVehicles?.has(v)) { G.stats.cars++; }
      if (v.type === 'police') G.hud.notify('N – Sirene an/aus', 3);
      if (v.kind === 'tank') G.hud.notify('Linksklick – Kanone abfeuern', 4);
      if (v.kind === 'heli') G.hud.notify('Leertaste/Strg – Steigen/Sinken · W/S – Neigen · A/D – Drehen · Q/E – Seitwärts' + (v.military ? ' · Linksklick – Raketen' : ''), 7);
      this.camYaw = v.yaw + 0; this.vehCamT = 0;
    }
  }
  exitVehicle() {
    const v = this.vehicle; const c = this.char;
    if (v.kind === 'heli' && v.pos.y - Math.max(groundY(v.pos.x, v.pos.z), G.world.col.heightAt(v.pos.x, v.pos.z, v.pos.y)) > 2 && Math.abs(v.speed) > 0) {
      // Aussteigen in der Luft -> fallen
    }
    if (v.kind === 'car' && Math.abs(v.speed) > 8) return; // zu schnell
    v.driver = null; v.throttle = 0; v.steerInput = 0; v.brake = 0.3; v.handbrake = true; v.siren = v.siren && false;
    G.scene.attach(c.root);
    c.seated = false; c.root.visible = true; c.root.rotation.set(0, 0, 0);
    const d = v.doorPos(); d.y = Math.max(groundY(d.x, d.z), v.kind === 'heli' ? G.world.col.heightAt(d.x, d.z, v.pos.y + 1) : 0);
    if (v.kind === 'heli') d.y = Math.max(d.y, v.pos.y);
    c.root.position.copy(d); c.yaw = v.yaw;
    this.vehicle = null; this.char.setWeapon(this.weaponId);
    G.world.col.resolveCircle(c.root.position, 0.4, c.root.position.y + 0.1, c.root.position.y + 1.7);
  }
  updateVehicle(dt) {
    const I = G.input; const v = this.vehicle; const c = this.char;
    if (v.destroyed) { this.exitVehicle(); return; }
    let thr = 0; if (I.down('KeyW')) thr += 1; if (I.down('KeyS')) thr -= 1;
    let st = 0; if (I.down('KeyA')) st += 1; if (I.down('KeyD')) st -= 1;
    if (I.stick && (Math.abs(I.stick.x) > 0.12 || Math.abs(I.stick.y) > 0.12)) { thr = Math.abs(I.stick.y) > 0.2 ? Math.sign(I.stick.y) * Math.min(1, Math.abs(I.stick.y) * 1.4) : 0; st = -I.stick.x; }
    G.aimDir = this.aimDirection();
    if (v.kind === 'heli') {
      v.throttle = thr; v.steerInput = st; v.liftInput = (I.down('Space') ? 1 : 0) - (I.down('ControlLeft') || I.down('KeyC') ? 1 : 0);
      v.strafeInput = (I.down('KeyE') ? 1 : 0) - (I.down('KeyQ') ? 1 : 0);
      if (I.mouse.left) v.fireRocket();
    } else if (v.kind === 'tank') {
      v.throttle = thr; v.steerInput = st; // A = links drehen
      v.aimYaw = this.camYaw; v.aimPitch = this.camPitch + 0.12;
      if (I.mouse.leftPressed) v.fire();
    } else {
      // Automatik: Bremsen bei Gegenrichtung
      v.throttle = thr; v.brake = 0; v.steerInput = st; v.handbrake = I.down('Space');
      if (I.hit('KeyH')) G.audio?.horn(v.pos);
      if (v.type === 'police' && I.hit('KeyN')) v.siren = !v.siren;
      c.steer = v.steer;
      // Drive-by mit Pistole/MP
      const w = WEAPONS[this.weaponId];
      if (I.mouse.left && w && (w.id === 'pistol' || w.id === 'smg') && this.fireCd <= 0 && (this.clip[w.id] || 0) > 0) {
        this.fireCd = w.rate * 1.3; this.clip[w.id]--;
        const dir = this.aimDirection(); const from = v.seatWorld().add(new THREE.Vector3(0, 1.2, 0)).addScaledVector(dir, 1.2);
        const hit = Combat.shoot(c, from, dir.add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(w.spread)).normalize(), w);
        G.effects.tracer(from, hit.pos); G.effects.muzzle(from, dir, 0.8); G.audio?.shot(w.sound, from);
        G.police?.crime('shooting', v.pos); this.camPitch += w.camRecoil * 0.5;
      }
    }
    // Fußgänger anfahren
    if (Math.abs(v.speed) > 3) {
      for (const o of G.characters) {
        if (o === c || o.dead || o.seated || !o.root.visible) continue;
        const op = o.root.position; if (Math.abs(op.y - v.pos.y) > 2.5) continue;
        for (const cc of v.circles()) {
          if (Math.hypot(op.x - cc.x, op.z - cc.z) < v.radius + 0.25) {
            const dir = v.vel.clone().normalize();
            Combat.damageChar(o, Math.abs(v.speed) * 6, c, dir, 'body');
            G.audio?.punch(op); v.vel.multiplyScalar(0.93);
            if (o.dead) o.launchV = dir.multiplyScalar(Math.abs(v.speed) * 0.5).setY(Math.abs(v.speed) * 0.25);
            G.police?.crime('hitPed', op);
            break;
          }
        }
      }
    }
    if (c.seated) c.update(dt);
    if (I.hit('KeyF')) this.exitVehicle();
  }

  // ---------------- Tod / Festnahme ----------------
  onDeath() {
    this.deadT = 0;
    if (this.vehicle) { this.exitVehicle(); }
    G.hud.bigMessage('K.O.', 'Du wirst ins Krankenhaus gebracht …', '#c0141a', 4.5);
    G.audio?.death(this.char.root.position, false);
  }
  busted() {
    if (this.deadT >= 0) return;
    this.deadT = 0; this.wasBusted = true;
    if (this.vehicle) this.exitVehicle();
    this.char.speed = 0; this.char.setWeapon(null);
    G.hud.bigMessage('VERHAFTET', 'Waffen beschlagnahmt · Kaution bezahlt', '#2a4ab0', 4.5);
  }
  updateDeath(dt) {
    this.deadT += dt; this.char.update(dt);
    if (this.deadT > 5) this.respawn();
  }
  updateBusted(dt) {}
  respawn() {
    const c = this.char; const busted = this.wasBusted;
    const L = busted ? LOCATIONS.police : LOCATIONS.hospital;
    G.scene.remove(c.root); G.characters.splice(G.characters.indexOf(c), 1);
    const nc = new Character(c.outfit); nc.isPlayer = true; this.char = nc; G.scene.add(nc.root); G.characters.push(nc);
    nc.root.position.set(L.x, groundY(L.x, L.z), L.z); nc.yaw = Math.PI;
    nc.health = 100; nc.armor = 0;
    const fee = Math.min(G.money, busted ? 1500 : 1000); G.money -= fee;
    if (busted) { this.owned = new Set(['fists']); this.ammo = {}; this.clip = {}; }
    this.weaponId = 'fists'; nc.setWeapon('fists');
    G.wanted = 0; G.police?.reset(); this.deadT = -1; this.wasBusted = false;
    G.hud.notify(busted ? `Kaution: -$${fee}` : `Krankenhausrechnung: -$${fee}`, 4);
    this.camYaw = Math.PI;
    G.missions?.fail('Du bist ausgeschieden.');
  }

  // ---------------- Kamera ----------------
  updateCamera(dt) {
    const cam = G.camera; const c = this.char; const v = this.vehicle;
    let target, dist, height = 0, side = 0, fov = 65;
    const w = WEAPONS[this.weaponId];
    const scoped = !v && this.aiming && w?.scope && !c.dead;
    if (v) {
      const big = v.kind === 'tank' ? 2.0 : v.kind === 'heli' ? 2.4 : v.type === 'van' ? 1.4 : 1;
      dist = [6.2, 9, 3.5][this.camMode] * big; height = v.kind === 'heli' ? 2.4 : 1.4 * big;
      target = v.pos.clone().add(new THREE.Vector3(0, v.kind === 'car' ? 1.2 : 2.2, 0));
      // automatisch hinter das Fahrzeug schwenken
      if (G.elapsed - this.lastMouseT > 1.2 && Math.abs(v.speed) > 3) {
        const back = v.speed < -1 ? v.yaw + Math.PI : v.yaw;
        this.camYaw = dampAngle(this.camYaw, back, 2.5, dt); this.camPitch = damp(this.camPitch, -0.18, 2, dt);
      }
      fov = 65 + clamp(Math.abs(v.speed) / 50, 0, 1) * 15;
    } else {
      dist = this.aiming ? 1.7 : [3.6, 5.5, 2.4][this.camMode]; side = this.aiming ? 0.62 : 0.38;
      target = c.root.position.clone().add(new THREE.Vector3(0, c.crouch ? 1.15 : 1.55, 0));
      if (c.speed > 6) fov = 72;
      if (this.aiming) fov = 52;
      if (scoped) fov = 14;
      if (c.dead) { dist = 5; side = 0; }
    }
    const cp = this.camPitch;
    const fwd = new THREE.Vector3(Math.sin(this.camYaw) * Math.cos(cp), Math.sin(cp), Math.cos(this.camYaw) * Math.cos(cp));
    const right = new THREE.Vector3(-Math.cos(this.camYaw), 0, Math.sin(this.camYaw));
    let pivot = target.clone().addScaledVector(right, side);
    if (scoped) {
      // Ego-Perspektive durch das Zielfernrohr
      const eye = c.head.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.08, 0));
      this.camPos.copy(eye).addScaledVector(fwd, 0.3);
    } else {
      // Kamera-Kollision
      const desired = pivot.clone().addScaledVector(fwd, -dist).add(new THREE.Vector3(0, v ? height * 0.3 : 0, 0));
      const dir = desired.clone().sub(target); const len = dir.length(); dir.normalize();
      const hit = G.world.col.raycast(target.x, target.y, target.z, dir.x, dir.y, dir.z, len + 0.3);
      let L = len; if (hit) L = Math.max(0.4, hit.t - 0.3);
      const pos = target.clone().addScaledVector(dir, L);
      const gy = groundY(pos.x, pos.z) + 0.25; if (pos.y < gy) pos.y = gy;
      if (this.firstFrame) { this.camPos.copy(pos); this.firstFrame = false; }
      const k = v ? 12 : 25;
      this.camPos.lerp(pos, 1 - Math.exp(-k * dt));
      if (hit) this.camPos.copy(pos);
    }
    cam.position.copy(this.camPos);
    const look = scoped ? this.camPos.clone().add(fwd) : pivot.clone().addScaledVector(fwd, 50);
    cam.lookAt(look);
    // Kamerawackeln
    const sh = G.cameraShake || 0;
    if (sh > 0.001) { cam.rotation.x += (Math.random() - 0.5) * sh * 0.04; cam.rotation.y += (Math.random() - 0.5) * sh * 0.04; G.cameraShake = sh * Math.exp(-5 * dt); }
    // Kopfwippen beim Sprinten
    if (!v && c.speed > 5 && !this.aiming) cam.position.y += Math.sin(c.phase * 2) * 0.03;
    cam.fov = damp(cam.fov, fov, scoped ? 30 : 8, dt); cam.updateProjectionMatrix();
    G.camYaw = this.camYaw;
    G.hud?.setScope(scoped);
  }
}
