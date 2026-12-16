// Statische Kollision: achsenparallele Boxen in einem räumlichen Gitter
const CELL = 24;

export class Collision {
  constructor() { this.boxes = []; this.grid = new Map(); this.circles = []; }
  key(cx, cz) { return cx * 73856093 ^ cz * 19349663; }
  addBox(minX, minZ, maxX, maxZ, height = 100, minY = 0, tag = 'building') {
    const b = { minX, minZ, maxX, maxZ, minY, maxY: minY + height, tag, id: this.boxes.length };
    this.boxes.push(b);
    for (let cx = Math.floor(minX / CELL); cx <= Math.floor(maxX / CELL); cx++)
      for (let cz = Math.floor(minZ / CELL); cz <= Math.floor(maxZ / CELL); cz++) {
        const k = this.key(cx, cz); let arr = this.grid.get(k); if (!arr) { arr = []; this.grid.set(k, arr); } arr.push(b);
      }
    return b;
  }
  // kleine runde Hindernisse (Laternen, Bäume) als Mini-Boxen
  addPole(x, z, r = 0.25, h = 6) { return this.addBox(x - r, z - r, x + r, z + r, h, 0, 'pole'); }
  query(x, z, r) {
    const out = new Set();
    for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) {
        const arr = this.grid.get(this.key(cx, cz)); if (arr) for (const b of arr) out.add(b);
      }
    return out;
  }
  // Kreis gegen Boxen auflösen. Gibt Kollisionsnormale zurück (oder null)
  resolveCircle(pos, r, y = 0, yTop = 1.8) {
    let hit = null;
    for (const b of this.query(pos.x, pos.z, r + 1)) {
      if (y >= b.maxY - 0.01 || yTop <= b.minY) continue;
      const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
      const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
      let dx = pos.x - cx, dz = pos.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2); const push = r - d; dx /= d; dz /= d;
          pos.x += dx * push; pos.z += dz * push; hit = { x: dx, z: dz, box: b };
        } else {
          // Mittelpunkt innerhalb der Box: zur nächsten Seite herausschieben
          const l = pos.x - b.minX, rr = b.maxX - pos.x, t = pos.z - b.minZ, bt = b.maxZ - pos.z;
          const m = Math.min(l, rr, t, bt);
          if (m === l) { pos.x = b.minX - r; hit = { x: -1, z: 0, box: b }; }
          else if (m === rr) { pos.x = b.maxX + r; hit = { x: 1, z: 0, box: b }; }
          else if (m === t) { pos.z = b.minZ - r; hit = { x: 0, z: -1, box: b }; }
          else { pos.z = b.maxZ + r; hit = { x: 0, z: 1, box: b }; }
        }
      }
    }
    return hit;
  }
  // Höhe der höchsten Box unter einem Punkt (für Dächer / Hubschrauber)
  heightAt(x, z, below = Infinity) {
    let h = 0;
    for (const b of this.query(x, z, 0.5)) {
      if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && b.maxY <= below + 0.6 && b.maxY > h && b.tag !== 'pole') h = b.maxY;
    }
    return h;
  }
  // Strahl gegen Boxen (Slab-Methode). Gibt {t, nx, ny, nz, box}
  raycast(ox, oy, oz, dx, dy, dz, maxT) {
    let best = null; let bestT = maxT;
    // Zellen entlang des Strahls durchlaufen
    const steps = Math.ceil(maxT / (CELL * 0.5)) + 1; const seen = new Set();
    for (let s = 0; s <= steps; s++) {
      const t = Math.min(maxT, s * CELL * 0.5);
      if (t > bestT + CELL) break;
      const px = ox + dx * t, pz = oz + dz * t;
      for (const b of this.query(px, pz, CELL * 0.5)) {
        if (seen.has(b)) continue; seen.add(b);
        const r = rayBox(ox, oy, oz, dx, dy, dz, b);
        if (r && r.t < bestT && r.t >= 0) { bestT = r.t; best = r; best.box = b; }
      }
    }
    return best;
  }
}

export function rayBox(ox, oy, oz, dx, dy, dz, b) {
  let tmin = -Infinity, tmax = Infinity, nx = 0, ny = 0, nz = 0;
  const axes = [[ox, dx, b.minX, b.maxX, 0], [oy, dy, b.minY, b.maxY, 1], [oz, dz, b.minZ, b.maxZ, 2]];
  for (const [o, d, mn, mx, ax] of axes) {
    if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return null; continue; }
    let t1 = (mn - o) / d, t2 = (mx - o) / d; let n = -1;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; n = 1; }
    if (t1 > tmin) { tmin = t1; nx = ny = nz = 0; if (ax === 0) nx = n; else if (ax === 1) ny = n; else nz = n; }
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  if (tmax < 0) return null;
  return { t: Math.max(tmin, 0), nx, ny, nz };
}
