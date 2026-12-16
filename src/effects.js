// Visuelle Effekte: Partikel, Mündungsfeuer, Leuchtspur, Einschläge, Explosionen, Projektile
import * as THREE from 'three';
import * as TX from './textures.js';
import { G } from './state.js';
import { rand, clamp } from './util.js';
import { groundY } from './layout.js';
import { weaponMaterials } from './weapons.js';

const VS = `
attribute float aSize; attribute vec4 aColor; attribute float aRot;
varying vec4 vColor; varying float vRot;
uniform float uScale;
void main() {
  vColor = aColor; vRot = aRot;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = aSize * uScale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;
const FS = `
uniform sampler2D map; varying vec4 vColor; varying float vRot;
void main() {
  vec2 c = gl_PointCoord - 0.5; float s = sin(vRot), co = cos(vRot);
  vec2 uv = vec2(c.x * co - c.y * s, c.x * s + c.y * co) + 0.5;
  vec4 t = texture2D(map, uv);
  gl_FragColor = vec4(vColor.rgb * t.rgb, t.a * vColor.a);
  if (gl_FragColor.a < 0.004) discard;
}`;

class ParticleSystem {
  constructor(scene, max, tex, additive) {
    this.max = max; this.count = 0;
    this.p = []; // aktive Partikel
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 4); this.size = new Float32Array(max); this.rot = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aRot', new THREE.BufferAttribute(this.rot, 1).setUsage(THREE.DynamicDrawUsage));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
    this.mat = new THREE.ShaderMaterial({ uniforms: { map: { value: tex }, uScale: { value: 400 } }, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.points = new THREE.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 3 : 2;
    scene.add(this.points); this.geo = g;
  }
  emit(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({ x: o.pos.x, y: o.pos.y, z: o.pos.z, vx: o.vel?.x || 0, vy: o.vel?.y || 0, vz: o.vel?.z || 0, life: 0, maxLife: o.life || 1, s0: o.size || 1, s1: o.endSize ?? o.size ?? 1, r: o.color?.r ?? 1, g: o.color?.g ?? 1, b: o.color?.b ?? 1, a0: o.alpha ?? 1, a1: o.endAlpha ?? 0, grav: o.gravity || 0, drag: o.drag ?? 0, rot: Math.random() * 6.28, vr: o.spin ?? rand(-1, 1), bounce: o.bounce, fade: o.fadeColor });
  }
  update(dt, light = 1) {
    const arr = this.p; let w = 0;
    for (let i = 0; i < arr.length; i++) {
      const q = arr[i]; q.life += dt; if (q.life >= q.maxLife) continue;
      q.vy -= q.grav * dt; const d = Math.exp(-q.drag * dt); q.vx *= d; q.vy *= d; q.vz *= d;
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; q.rot += q.vr * dt;
      if (q.bounce !== undefined) { const gy = groundY(q.x, q.z) + 0.02; if (q.y < gy) { q.y = gy; q.vy *= -q.bounce; q.vx *= 0.6; q.vz *= 0.6; } }
      arr[w++] = q;
    }
    arr.length = w;
    const n = Math.min(w, this.max);
    for (let i = 0; i < n; i++) {
      const q = arr[i]; const t = q.life / q.maxLife;
      this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.y; this.pos[i * 3 + 2] = q.z;
      let r = q.r, g = q.g, b = q.b;
      if (q.fade) { r += (q.fade.r - r) * t; g += (q.fade.g - g) * t; b += (q.fade.b - b) * t; }
      this.col[i * 4] = r * light; this.col[i * 4 + 1] = g * light; this.col[i * 4 + 2] = b * light;
      this.col[i * 4 + 3] = (q.a0 + (q.a1 - q.a0) * t) * Math.min(1, q.life * 20);
      this.size[i] = q.s0 + (q.s1 - q.s0) * t; this.rot[i] = q.rot;
    }
    this.geo.setDrawRange(0, n);
    for (const k of ['position', 'aColor', 'aSize', 'aRot']) this.geo.attributes[k].needsUpdate = true;
  }
}

const C = (hex) => new THREE.Color(hex);
const _v = new THREE.Vector3(), _q = new THREE.Quaternion();

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.add = new ParticleSystem(scene, 2500, TX.softCircleTexture(), true);
    this.smokeP = new ParticleSystem(scene, 1800, TX.smokeTexture(), false);
    this.bloodP = new ParticleSystem(scene, 600, TX.softCircleTexture(), false);
    // Leuchtspuren
    this.tracers = [];
    const tg = new THREE.BoxGeometry(0.025, 0.025, 1); tg.translate(0, 0, 0.5);
    this.tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(tg, this.tracerMat); m.visible = false; scene.add(m); this.tracers.push({ mesh: m, t: 1, from: new THREE.Vector3(), to: new THREE.Vector3(), len: 0 }); }
    // Mündungsfeuer
    this.flashes = [];
    const fm = new THREE.MeshBasicMaterial({ map: TX.muzzleFlashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const a = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); g.add(a);
      const b = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); b.rotation.y = Math.PI / 2; b.position.z = 0.3; b.scale.set(0.6, 1.6, 1); g.add(b);
      const c = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fm); c.rotation.x = Math.PI / 2; c.position.z = 0.3; c.scale.set(0.6, 1.6, 1); g.add(c);
      g.visible = false; scene.add(g); this.flashes.push({ g, t: 1 });
    }
    // Dynamische Lichter (feste Anzahl -> keine Shader-Neukompilierung)
    this.lights = [];
    for (let i = 0; i < 3; i++) { const l = new THREE.PointLight(0xffaa55, 0, 18, 2); l.castShadow = false; scene.add(l); this.lights.push({ l, t: 0, dur: 0.1, peak: 0 }); }
    // Einschusslöcher / Blutflecken
    this.decals = []; this.decalIdx = 0;
    const holeM = new THREE.MeshStandardMaterial({ map: TX.bulletHoleTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 });
    const bloodM = new THREE.MeshStandardMaterial({ map: TX.bloodTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.3 });
    const scorchM = new THREE.MeshStandardMaterial({ map: TX.bulletHoleTexture(), transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 1 });
    this.decalMats = { hole: holeM, blood: bloodM, scorch: scorchM };
    const dg = new THREE.PlaneGeometry(1, 1);
    for (let i = 0; i < 160; i++) { const m = new THREE.Mesh(dg, holeM); m.visible = false; m.receiveShadow = true; scene.add(m); this.decals.push(m); }
    // Hülsen
    this.casings = [];
    const cg = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 6); cg.rotateZ(Math.PI / 2);
    for (let i = 0; i < 50; i++) { const m = new THREE.Mesh(cg, weaponMaterials().brass); m.visible = false; scene.add(m); this.casings.push({ m, v: new THREE.Vector3(), life: 0, rv: 0 }); }
    this.casingIdx = 0;
    // Projektile
    this.projectiles = [];
    // Schockwellen
    this.rings = [];
    const rm = new THREE.MeshBasicMaterial({ color: 0xffe0b0, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    for (let i = 0; i < 4; i++) { const r = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48), rm.clone()); r.rotation.x = -Math.PI / 2; r.visible = false; scene.add(r); this.rings.push({ m: r, t: 1 }); }
    // Trümmer
    this.debris = [];
    const dm = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9, metalness: 0.3 });
    for (let i = 0; i < 40; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(rand(0.1, 0.4), rand(0.05, 0.2), rand(0.1, 0.5)), dm); m.visible = false; m.castShadow = true; scene.add(m); this.debris.push({ m, v: new THREE.Vector3(), av: new THREE.Vector3(), life: 0 }); }
    this.debrisIdx = 0;
  }

  flashLight(pos, color, peak, dur, dist = 18) {
    let best = this.lights[0];
    for (const L of this.lights) if (L.t >= L.dur) { best = L; break; } else if (L.t / L.dur > best.t / best.dur) best = L;
    best.l.position.copy(pos); best.l.color.setHex(color); best.l.distance = dist; best.peak = peak; best.t = 0; best.dur = dur; best.l.intensity = peak;
  }

  muzzle(pos, dir, scale = 1) {
    const f = this.flashes.find((x) => x.t >= 1) || this.flashes[0];
    f.t = 0; f.g.visible = true; f.g.position.copy(pos);
    f.g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    const s = (0.25 + Math.random() * 0.15) * scale; f.g.scale.setScalar(s);
    f.g.children[0].rotation.z = Math.random() * 6;
    this.flashLight(pos, 0xffb060, 30 * scale, 0.06, 12);
    for (let i = 0; i < 3; i++) this.smokeP.emit({ pos, vel: _v.copy(dir).multiplyScalar(rand(1, 3)).add(new THREE.Vector3(0, 0.5, 0)), life: rand(0.6, 1.2), size: 0.15 * scale, endSize: 0.8 * scale, color: C(0xcccccc), alpha: 0.25, endAlpha: 0, drag: 2 });
    for (let i = 0; i < 4; i++) this.add.emit({ pos, vel: _v.copy(dir).multiplyScalar(rand(6, 14)).add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1))), life: 0.08, size: 0.06, endSize: 0.02, color: C(0xffc070), alpha: 1, endAlpha: 0 });
  }
  tracer(from, to) {
    const t = this.tracers.find((x) => x.t >= 1) || this.tracers[0];
    t.from.copy(from); t.to.copy(to); t.len = from.distanceTo(to); t.t = 0; t.mesh.visible = true;
  }
  casing(pos, dir) {
    const c = this.casings[this.casingIdx++ % this.casings.length];
    c.m.visible = true; c.m.position.copy(pos); c.life = 0; c.rv = rand(10, 25);
    c.v.copy(dir).multiplyScalar(rand(1.5, 2.5)).add(new THREE.Vector3(0, rand(1.5, 2.5), 0));
  }
  sparks(pos, n = 8, normal) {
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1.5), rand(-1, 1)); if (normal) v.addScaledVector(normal, 1.5);
      this.add.emit({ pos, vel: v.multiplyScalar(rand(2, 6)), life: rand(0.15, 0.4), size: 0.05, endSize: 0.02, color: C(0xffd080), alpha: 1, endAlpha: 0, gravity: 9, bounce: 0.3 });
    }
    this.smokeP.emit({ pos, vel: new THREE.Vector3(0, 0.4, 0), life: 0.8, size: 0.2, endSize: 0.7, color: C(0xaaa49a), alpha: 0.35, endAlpha: 0, drag: 1 });
  }
  dustImpact(pos, normal) {
    for (let i = 0; i < 5; i++) this.smokeP.emit({ pos, vel: normal.clone().multiplyScalar(rand(0.5, 2)).add(new THREE.Vector3(rand(-0.5, 0.5), rand(0, 0.8), rand(-0.5, 0.5))), life: rand(0.5, 1.1), size: 0.15, endSize: 0.6, color: C(0x9a907e), alpha: 0.45, endAlpha: 0, drag: 2, gravity: 0.5 });
    for (let i = 0; i < 4; i++) this.smokeP.emit({ pos, vel: normal.clone().multiplyScalar(rand(2, 4)).add(new THREE.Vector3(rand(-1, 1), rand(0, 2), rand(-1, 1))), life: 0.5, size: 0.04, endSize: 0.04, color: C(0x555048), alpha: 1, endAlpha: 0.6, gravity: 9.8 });
  }
  blood(pos, dir, amount = 1) {
    for (let i = 0; i < 10 * amount; i++) {
      const v = dir.clone().multiplyScalar(rand(1, 4)).add(new THREE.Vector3(rand(-1, 1), rand(-0.5, 1.5), rand(-1, 1)));
      this.bloodP.emit({ pos, vel: v, life: rand(0.3, 0.7), size: rand(0.04, 0.09), endSize: 0.03, color: C(0x6a0000), alpha: 0.95, endAlpha: 0.6, gravity: 9.8, bounce: 0 });
    }
    this.bloodP.emit({ pos, vel: dir.clone().multiplyScalar(0.6), life: 0.4, size: 0.25, endSize: 0.6, color: C(0x7a0505), alpha: 0.55, endAlpha: 0, drag: 3 });
  }
  smoke(pos, color = 0x888888, size = 1) {
    this.smokeP.emit({ pos, vel: new THREE.Vector3(rand(-0.4, 0.4), rand(1.2, 2.2), rand(-0.4, 0.4)), life: rand(2, 3.5), size: 0.5 * size, endSize: 3 * size, color: C(color), alpha: 0.55, endAlpha: 0, drag: 0.3, spin: rand(-0.5, 0.5) });
  }
  dust(pos) {
    this.smokeP.emit({ pos, vel: new THREE.Vector3(rand(-3, 3), rand(0.2, 1), rand(-3, 3)), life: rand(1, 2), size: 0.8, endSize: 3, color: C(0xb8a888), alpha: 0.35, endAlpha: 0, drag: 1 });
  }
  fire(pos, size = 1) {
    this.add.emit({ pos: new THREE.Vector3(pos.x + rand(-0.4, 0.4) * size, pos.y, pos.z + rand(-0.4, 0.4) * size), vel: new THREE.Vector3(rand(-0.3, 0.3), rand(1.5, 3), rand(-0.3, 0.3)), life: rand(0.4, 0.8), size: 0.8 * size, endSize: 0.2, color: C(0xffa040), fadeColor: C(0xff2000), alpha: 0.9, endAlpha: 0, drag: 0.5 });
    if (Math.random() < 0.3) this.smoke(pos.clone().setY(pos.y + 1), 0x222222, size);
    if (Math.random() < 0.05) this.flashLight(pos, 0xff7020, 12, 0.3, 14);
  }
  decal(pos, normal, kind = 'hole', size = 0.12) {
    const d = this.decals[this.decalIdx++ % this.decals.length];
    d.material = this.decalMats[kind]; d.visible = true; d.scale.setScalar(size);
    d.position.copy(pos).addScaledVector(normal, 0.01);
    d.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    d.rotateZ(Math.random() * 6.28);
  }

  explosion(pos, radius = 7, damage = 250, attacker = null) {
    G.audio?.explosion(pos);
    this.flashLight(pos, 0xff9040, 400, 0.7, radius * 6);
    const dist = G.camera.position.distanceTo(pos); G.cameraShake = Math.max(G.cameraShake || 0, clamp(1.4 - dist / 60, 0, 1.2));
    // Feuerball
    for (let i = 0; i < 45; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(-0.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 11));
      this.add.emit({ pos, vel: v, life: rand(0.4, 0.9), size: rand(2, 3.5), endSize: rand(0.5, 1), color: C(0xffd070), fadeColor: C(0xff3000), alpha: 1, endAlpha: 0, drag: 3 });
    }
    for (let i = 0; i < 30; i++) {
      const v = new THREE.Vector3(rand(-1, 1), rand(0, 1.2), rand(-1, 1)).normalize().multiplyScalar(rand(1, 6));
      this.smokeP.emit({ pos: pos.clone().add(new THREE.Vector3(rand(-1, 1), rand(0, 1), rand(-1, 1))), vel: v, life: rand(2.5, 5), size: rand(2, 3), endSize: rand(6, 10), color: C(0x2a2622), alpha: 0.8, endAlpha: 0, drag: 1.2, spin: rand(-0.3, 0.3) });
    }
    for (let i = 0; i < 30; i++) this.add.emit({ pos, vel: new THREE.Vector3(rand(-1, 1), rand(0.2, 1.5), rand(-1, 1)).multiplyScalar(rand(8, 20)), life: rand(0.5, 1.5), size: 0.12, endSize: 0.05, color: C(0xffb050), alpha: 1, endAlpha: 0, gravity: 9.8, bounce: 0.3 });
    // Trümmer
    for (let i = 0; i < 8; i++) { const d = this.debris[this.debrisIdx++ % this.debris.length]; d.m.visible = true; d.m.position.copy(pos); d.v.set(rand(-1, 1), rand(0.5, 1.5), rand(-1, 1)).multiplyScalar(rand(6, 14)); d.av.set(rand(-10, 10), rand(-10, 10), rand(-10, 10)); d.life = 0; }
    const ring = this.rings.find((r) => r.t >= 1) || this.rings[0]; ring.t = 0; ring.m.visible = true; ring.m.position.set(pos.x, groundY(pos.x, pos.z) + 0.1, pos.z); ring.radius = radius * 2;
    // Brandfleck
    this.decal(new THREE.Vector3(pos.x, groundY(pos.x, pos.z) + 0.02, pos.z), new THREE.Vector3(0, 1, 0), 'scorch', radius * 0.9);
    G.combat?.explosionDamage(pos, radius, damage, attacker);
  }

  // ---------- Projektile ----------
  rocket(pos, dir, owner) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8), weaponMaterials().rocket); body.rotation.x = Math.PI / 2; g.add(body);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffc060 })); glow.position.z = -0.35; g.add(glow);
    g.position.copy(pos); g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
    this.scene.add(g);
    this.projectiles.push({ kind: 'rocket', mesh: g, pos: pos.clone(), vel: dir.clone().multiplyScalar(70), owner, life: 0, grav: 0.5, radius: 7, damage: 320 });
  }
  shell(pos, dir, owner) {
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    g.position.copy(pos); this.scene.add(g);
    this.projectiles.push({ kind: 'shell', mesh: g, pos: pos.clone(), vel: dir.clone().multiplyScalar(160), owner, life: 0, grav: 4, radius: 9, damage: 600 });
  }
  grenade(pos, vel, owner) {
    const g = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), weaponMaterials().olive); g.scale.y = 1.3; g.castShadow = true;
    g.position.copy(pos); this.scene.add(g);
    this.projectiles.push({ kind: 'grenade', mesh: g, pos: pos.clone(), vel: vel.clone(), owner, life: 0, grav: 9.8, radius: 7, damage: 260, fuse: 3 });
  }
  updateProjectiles(dt) {
    const keep = [];
    for (const p of this.projectiles) {
      p.life += dt;
      p.vel.y -= p.grav * dt;
      const step = p.vel.clone().multiplyScalar(dt); const len = step.length(); const dir = step.clone().normalize();
      let hit = null;
      if (p.kind !== 'grenade') {
        const h = G.world.col.raycast(p.pos.x, p.pos.y, p.pos.z, dir.x, dir.y, dir.z, len);
        if (h) hit = p.pos.clone().addScaledVector(dir, h.t);
        if (!hit) for (const v of G.vehicles) { if (v === p.owner?.vehicle || v.destroyed) continue; if (v.pos.distanceTo(p.pos) < v.radius + 1.5) { hit = p.pos.clone(); break; } }
        if (!hit) for (const c of G.characters) { if (c === p.owner || c.dead) continue; if (c.root.position.distanceTo(p.pos) < 1.0) { hit = p.pos.clone(); break; } }
        const gy = groundY(p.pos.x + step.x, p.pos.z + step.z);
        if (!hit && p.pos.y + step.y < gy) hit = p.pos.clone().add(step).setY(gy);
        if (p.kind === 'rocket') { this.smokeP.emit({ pos: p.pos, vel: new THREE.Vector3(rand(-0.3, 0.3), rand(0, 0.4), rand(-0.3, 0.3)), life: rand(1.2, 2.2), size: 0.3, endSize: 1.6, color: C(0xbbbbbb), alpha: 0.5, endAlpha: 0, drag: 0.8 }); this.add.emit({ pos: p.pos, vel: dir.clone().multiplyScalar(-4), life: 0.12, size: 0.5, endSize: 0.1, color: C(0xffb050), alpha: 1, endAlpha: 0 }); }
        if (hit || p.life > 6) { this.scene.remove(p.mesh); this.explosion(hit || p.pos, p.radius, p.damage, p.owner); continue; }
        p.pos.add(step); p.mesh.position.copy(p.pos); if (p.kind === 'rocket') p.mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
      } else {
        // Granate: abprallen
        p.pos.add(step);
        const gy = groundY(p.pos.x, p.pos.z) + 0.05;
        if (p.pos.y < gy) { p.pos.y = gy; p.vel.y *= -0.35; p.vel.x *= 0.6; p.vel.z *= 0.6; if (Math.abs(p.vel.y) > 1) G.audio?.clink(p.pos); }
        const before = p.pos.clone(); const h = G.world.col.resolveCircle(p.pos, 0.08, p.pos.y, p.pos.y + 0.1);
        if (h) { const n = new THREE.Vector3(h.x, 0, h.z); const vn = p.vel.dot(n); if (vn < 0) p.vel.addScaledVector(n, -vn * 1.5); }
        p.mesh.position.copy(p.pos); p.mesh.rotation.x += dt * 8;
        if (p.life > p.fuse) { this.scene.remove(p.mesh); this.explosion(p.pos.clone().setY(p.pos.y + 0.3), p.radius, p.damage, p.owner); continue; }
      }
      keep.push(p);
    }
    this.projectiles = keep;
  }

  update(dt, light) {
    this.add.update(dt, 1); this.smokeP.update(dt, light); this.bloodP.update(dt, Math.max(0.3, light));
    const px = G.renderer ? G.renderer.getPixelRatio() * G.renderer.domElement.clientHeight / 2 / Math.tan(G.camera.fov * Math.PI / 360) / 1 : 400;
    this.add.mat.uniforms.uScale.value = px; this.smokeP.mat.uniforms.uScale.value = px; this.bloodP.mat.uniforms.uScale.value = px;
    for (const t of this.tracers) {
      if (t.t >= 1) continue; t.t += dt * (500 / Math.max(10, t.len)) ; if (t.t >= 1) { t.mesh.visible = false; continue; }
      const head = t.from.clone().lerp(t.to, Math.min(1, t.t + 0.15)); const tail = t.from.clone().lerp(t.to, t.t);
      t.mesh.position.copy(tail); t.mesh.lookAt(head); t.mesh.scale.set(1, 1, Math.max(0.01, tail.distanceTo(head)));
    }
    for (const f of this.flashes) { if (f.t >= 1) continue; f.t += dt / 0.05; if (f.t >= 1) f.g.visible = false; }
    for (const L of this.lights) { if (L.t >= L.dur) { L.l.intensity = 0; continue; } L.t += dt; L.l.intensity = L.peak * Math.max(0, 1 - L.t / L.dur); }
    for (const c of this.casings) {
      if (!c.m.visible) continue; c.life += dt; if (c.life > 4) { c.m.visible = false; continue; }
      c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.rv * dt; c.m.rotation.y += c.rv * 0.5 * dt;
      const gy = groundY(c.m.position.x, c.m.position.z) + 0.005;
      if (c.m.position.y < gy) { c.m.position.y = gy; if (Math.abs(c.v.y) > 0.8) G.audio?.casing(c.m.position); c.v.y *= -0.4; c.v.x *= 0.5; c.v.z *= 0.5; c.rv *= 0.5; }
    }
    for (const r of this.rings) { if (r.t >= 1) continue; r.t += dt / 0.35; if (r.t >= 1) { r.m.visible = false; continue; } const s = r.radius * r.t; r.m.scale.set(s, s, s); r.m.material.opacity = 0.6 * (1 - r.t); }
    for (const d of this.debris) {
      if (!d.m.visible) continue; d.life += dt; if (d.life > 6) { d.m.visible = false; continue; }
      d.v.y -= 9.8 * dt; d.m.position.addScaledVector(d.v, dt); d.m.rotation.x += d.av.x * dt; d.m.rotation.y += d.av.y * dt;
      const gy = groundY(d.m.position.x, d.m.position.z) + 0.05; if (d.m.position.y < gy) { d.m.position.y = gy; d.v.multiplyScalar(0.4); d.v.y = Math.abs(d.v.y) * 0.3; d.av.multiplyScalar(0.5); }
      if (d.life < 1.5 && Math.random() < 0.3) this.smokeP.emit({ pos: d.m.position, vel: new THREE.Vector3(0, 0.5, 0), life: 1, size: 0.3, endSize: 1, color: C(0x333333), alpha: 0.5, endAlpha: 0 });
    }
    this.updateProjectiles(dt);
  }
}
