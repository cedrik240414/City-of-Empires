// Kampfsystem: Treffer, Schaden, Explosionen
import * as THREE from 'three';
import { G } from './state.js';
import { rand, clamp } from './util.js';
import { groundY } from './layout.js';

const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _inv = new THREE.Matrix4(), _lo = new THREE.Vector3(), _ld = new THREE.Vector3();

// Strahl gegen orientierte Fahrzeugbox
function rayVehicle(v, o, d, maxT) {
  if (!v.model) return null;
  const T = v.T; const hw = (T.W || 2) / 2, hl = (T.L || 4.5) / 2, h = v.kind === 'heli' ? 3 : v.kind === 'tank' ? 2.6 : (T.H || 1.5);
  const ox = o.x - v.pos.x, oz = o.z - v.pos.z;
  // in Fahrzeug-Lokalraum (lokal +z = vorne)
  const ca = Math.cos(v.yaw), sa = Math.sin(v.yaw);
  const LX = ox * ca - oz * sa, LZ = ox * sa + oz * ca, DX = d.x * ca - d.z * sa, DZ = d.x * sa + d.z * ca;
  const ly = o.y - v.pos.y;
  let tmin = 0, tmax = maxT;
  for (const [oo, dd, mn, mx] of [[LX, DX, -hw, hw], [ly, d.y, 0.2, h], [LZ, DZ, -hl, hl]]) {
    if (Math.abs(dd) < 1e-9) { if (oo < mn || oo > mx) return null; continue; }
    let t1 = (mn - oo) / dd, t2 = (mx - oo) / dd; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return null;
  }
  return { t: tmin };
}

export const Combat = {
  // Hitscan-Schuss. Gibt Trefferinfo zurück
  shoot(shooter, origin, dir, weapon, opts = {}) {
    const range = weapon.range || 200;
    let best = { t: range, type: 'none' };
    const wh = G.world.col.raycast(origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, range);
    if (wh && wh.t < best.t) best = { t: wh.t, type: 'world', n: new THREE.Vector3(wh.nx, wh.ny, wh.nz) };
    if (dir.y < -1e-4) { const tg = (groundY(origin.x, origin.z) - origin.y) / dir.y; if (tg > 0 && tg < best.t) best = { t: tg, type: 'ground', n: new THREE.Vector3(0, 1, 0) }; }
    for (const c of G.characters) {
      if (c === shooter || c.dead || !c.root.visible) continue;
      if (c.root.position.distanceToSquared(origin) > (best.t + 2) * (best.t + 2)) continue;
      const h = c.rayHit(origin, dir, best.t);
      if (h && h.t < best.t) best = { t: h.t, type: 'char', char: c, part: h.part };
    }
    for (const v of G.vehicles) {
      if (v === shooter?.vehicle) continue;
      if (v.pos.distanceToSquared(origin) > (best.t + 8) * (best.t + 8)) continue;
      const h = rayVehicle(v, origin, dir, best.t);
      if (h && h.t < best.t) best = { t: h.t, type: 'vehicle', vehicle: v };
    }
    const hitPos = origin.clone().addScaledVector(dir, best.t);
    best.pos = hitPos;
    if (opts.probe) return best;
    const dmg = weapon.damage * (opts.damageMul || 1);
    if (best.type === 'char') {
      const mul = best.part === 'head' ? 3 : best.part === 'legs' ? 0.7 : 1;
      this.damageChar(best.char, dmg * mul, shooter, dir, best.part, hitPos);
      G.effects.blood(hitPos, dir, best.part === 'head' ? 2 : 1);
      if (Math.random() < 0.5) { const gp = new THREE.Vector3(hitPos.x + dir.x * 0.6, groundY(hitPos.x, hitPos.z) + 0.01, hitPos.z + dir.z * 0.6); G.effects.decal(gp, new THREE.Vector3(0, 1, 0), 'blood', rand(0.4, 0.9)); }
    } else if (best.type === 'vehicle') {
      best.vehicle.damage(dmg * 1.2, shooter); best.vehicle.lastAttacker = shooter;
      G.effects.sparks(hitPos, 6); G.audio?.ricochet(hitPos, true);
      // Glas / Fahrer treffen
      if (best.vehicle.driver && best.vehicle.driver !== shooter && Math.random() < 0.25 && best.vehicle.kind === 'car') this.damageChar(best.vehicle.driver, dmg * 0.6, shooter, dir, 'body', hitPos);
    } else if (best.type === 'world' || best.type === 'ground') {
      G.effects.decal(hitPos, best.n, 'hole', rand(0.08, 0.14));
      if (best.type === 'world' && Math.random() < 0.6) G.effects.sparks(hitPos, 4, best.n); else G.effects.dustImpact(hitPos, best.n);
      if (Math.random() < 0.3) G.audio?.ricochet(hitPos);
    }
    // Vorbeifliegende Kugel beim Spieler
    if (shooter !== G.player?.char && G.player) {
      const pp = G.player.char.root.position; const t = clamp(_o.copy(pp).sub(origin).dot(dir), 0, best.t);
      const closest = origin.clone().addScaledVector(dir, t); if (closest.distanceTo(pp) < 2.5 && best.char !== G.player.char) G.audio?.whiz(closest);
    }
    return best;
  },

  damageChar(c, amount, attacker, dir, part = 'body', pos) {
    if (c.dead) return;
    if (c.godMode) return;
    if (c.armor > 0 && part !== 'head') { const a = Math.min(c.armor, amount * 0.7); c.armor -= a; amount -= a; }
    c.health -= amount;
    c.lastAttacker = attacker;
    c.hitReact(dir.x, dir.z, Math.min(2, amount / 25));
    c.brain?.onDamaged?.(attacker, amount);
    if (c === G.player?.char) { G.hud?.damageFlash(amount, dir); G.audio?.hurt(); }
    else G.audio?.impactFlesh(pos || c.root.position);
    if (c.health <= 0) {
      c.kill(dir.x, dir.z);
      G.audio?.death(c.root.position, c.outfit.female);
      this.onKill(c, attacker);
    }
  },

  onKill(victim, attacker) {
    if (attacker === G.player?.char) {
      G.stats.kills++;
      const role = victim.outfit.role;
      G.police?.crime(role === 'police' ? 'killCop' : role === 'soldier' ? 'killSoldier' : 'murder', victim.root.position);
      // Geld fallen lassen
      if (role === 'civilian' && Math.random() < 0.7) G.pickups?.spawnCash(victim.root.position.clone(), Math.floor(rand(10, 120)));
    }
    if (victim === G.player?.char) G.player.onDeath();
    // Zeugen fliehen
    G.npcs?.alertArea(victim.root.position, 40, attacker);
  },

  explosionDamage(pos, radius, damage, attacker) {
    for (const c of G.characters) {
      if (c.dead || !c.root.visible) continue;
      const d = c.root.position.distanceTo(pos);
      if (d < radius) {
        const f = 1 - d / radius; const dir = c.root.position.clone().sub(pos).setY(0).normalize();
        this.damageChar(c, damage * f * f + 20, attacker, dir, 'body');
        if (c.dead) { c.launchV = dir.multiplyScalar(8 * f).setY(6 * f); }
      }
    }
    for (const v of G.vehicles) {
      const d = v.pos.distanceTo(pos);
      if (d < radius * 1.3) {
        const f = 1 - d / (radius * 1.3);
        v.damage(damage * 6 * f, attacker); v.lastAttacker = attacker;
        const push = v.pos.clone().sub(pos).setY(0).normalize().multiplyScalar(f * (v.kind === 'tank' ? 1 : 10));
        v.vel.add(push); v.angVel += rand(-2, 2) * f;
        if (v.kind === 'car' && f > 0.6 && v.health <= 0) v.explode();
      }
    }
    G.npcs?.alertArea(pos, 120, attacker);
    if (attacker === G.player?.char) G.police?.crime('explosion', pos);
  },
};
