// Geometrie-Baukasten: sammelt Quads/Boxen pro Material und baut daraus wenige große Meshes
import * as THREE from 'three';

const _n = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3();

export class GeoBuilder {
  constructor() { this.buckets = new Map(); }
  bucket(key) {
    let b = this.buckets.get(key);
    if (!b) { b = { pos: [], nor: [], uv: [], idx: [], col: null }; this.buckets.set(key, b); }
    return b;
  }
  // a,b,c,d gegen den Uhrzeigersinn von vorne gesehen; uv = [u0,v0,u1,v1]
  quad(key, a, b, c, d, uv = [0, 0, 1, 1]) {
    const B = this.bucket(key);
    const i0 = B.pos.length / 3;
    _a.subVectors(b, a); _b.subVectors(d, a); _n.crossVectors(_a, _b).normalize();
    for (const p of [a, b, c, d]) { B.pos.push(p.x, p.y, p.z); B.nor.push(_n.x, _n.y, _n.z); }
    B.uv.push(uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]);
    B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
  }
  // Achsenparallele Box. o: { top, bottom, sides, uvTile:[tw,th] für Seiten, topTile, v0, noBottom }
  box(x, y, z, sx, sy, sz, o = {}) {
    const x0 = x - sx / 2, x1 = x + sx / 2, y0 = y, y1 = y + sy, z0 = z - sz / 2, z1 = z + sz / 2;
    const side = o.sides, top = o.top ?? side, bottom = o.bottom;
    const [tw, th] = o.uvTile || [sx, sy];
    const v0 = o.v0 || 0;
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    const su = (len) => len / tw, sv0 = v0 / th, sv1 = (v0 + sy) / th;
    if (side) {
      const ox = o.uOff || 0;
      this.quad(side, V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1), [ox, sv0, ox + su(sx), sv1]); // +z
      this.quad(side, V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0), [ox, sv0, ox + su(sx), sv1]); // -z
      this.quad(side, V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1), [ox, sv0, ox + su(sz), sv1]); // +x
      this.quad(side, V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0), [ox, sv0, ox + su(sz), sv1]); // -x
    }
    if (top) {
      const tt = o.topTile || [8, 8];
      this.quad(top, V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0), [x0 / tt[0], -z1 / tt[1], x1 / tt[0], -z0 / tt[1]]);
    }
    if (bottom) this.quad(bottom, V(x0, y0, z0), V(x1, y0, z0), V(x1, y0, z1), V(x0, y0, z1));
  }
  // Satteldach entlang der x- oder z-Achse
  gable(x, y, z, sx, sz, h, alongX, roofKey, wallKey) {
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    const x0 = x - sx / 2, x1 = x + sx / 2, z0 = z - sz / 2, z1 = z + sz / 2, yt = y + h;
    if (alongX) {
      const len = Math.hypot(sz / 2, h);
      this.quad(roofKey, V(x0, y, z1), V(x1, y, z1), V(x1, yt, z), V(x0, yt, z), [0, 0, sx / 3, len / 3]);
      this.quad(roofKey, V(x1, y, z0), V(x0, y, z0), V(x0, yt, z), V(x1, yt, z), [0, 0, sx / 3, len / 3]);
      this.tri(wallKey, V(x1, y, z1), V(x1, y, z0), V(x1, yt, z));
      this.tri(wallKey, V(x0, y, z0), V(x0, y, z1), V(x0, yt, z));
    } else {
      const len = Math.hypot(sx / 2, h);
      this.quad(roofKey, V(x1, y, z1), V(x1, y, z0), V(x, yt, z0), V(x, yt, z1), [0, 0, sz / 3, len / 3]);
      this.quad(roofKey, V(x0, y, z0), V(x0, y, z1), V(x, yt, z1), V(x, yt, z0), [0, 0, sz / 3, len / 3]);
      this.tri(wallKey, V(x0, y, z1), V(x1, y, z1), V(x, yt, z1));
      this.tri(wallKey, V(x1, y, z0), V(x0, y, z0), V(x, yt, z0));
    }
  }
  tri(key, a, b, c) {
    const B = this.bucket(key); const i0 = B.pos.length / 3;
    _a.subVectors(b, a); _b.subVectors(c, a); _n.crossVectors(_a, _b).normalize();
    for (const p of [a, b, c]) { B.pos.push(p.x, p.y, p.z); B.nor.push(_n.x, _n.y, _n.z); }
    B.uv.push(0, 0, 1, 0, 0.5, 0.3); B.idx.push(i0, i0 + 1, i0 + 2);
  }
  // Beliebige Geometrie (bereits transformiert) hinzufügen
  addGeometry(key, geom, matrix) {
    const g = geom.index ? geom.toNonIndexed() : geom.clone();
    if (matrix) g.applyMatrix4(matrix);
    const B = this.bucket(key); const i0 = B.pos.length / 3;
    const p = g.attributes.position.array, n = g.attributes.normal.array, uv = g.attributes.uv ? g.attributes.uv.array : null;
    for (let i = 0; i < p.length; i++) { B.pos.push(p[i]); B.nor.push(n[i]); }
    const cnt = p.length / 3;
    for (let i = 0; i < cnt; i++) { B.uv.push(uv ? uv[i * 2] : 0, uv ? uv[i * 2 + 1] : 0); B.idx.push(i0 + i); }
    g.dispose();
  }
  build(materials, { castShadow = true, receiveShadow = true } = {}) {
    const meshes = [];
    for (const [key, B] of this.buckets) {
      if (!B.idx.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(B.pos, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(B.nor, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(B.uv, 2));
      g.setIndex(B.idx.length > 65535 ? new THREE.Uint32BufferAttribute(B.idx, 1) : new THREE.Uint16BufferAttribute(B.idx, 1));
      g.computeBoundingSphere(); g.computeBoundingBox();
      const mat = materials[key];
      if (!mat) { console.warn('Material fehlt:', key); continue; }
      const m = new THREE.Mesh(g, mat);
      m.castShadow = mat.userData.noShadow ? false : castShadow; m.receiveShadow = receiveShadow;
      m.name = key; meshes.push(m);
    }
    return meshes;
  }
}
