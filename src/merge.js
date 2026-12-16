// Statische Teilmeshes einer Gruppe pro Material zu einem Mesh zusammenführen (weniger Draw Calls)
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _inv = new THREE.Matrix4(), _m = new THREE.Matrix4();
function clean(g) {
  let out = g.index ? g.toNonIndexed() : g.clone();
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  if (!out.attributes.normal) out.computeVertexNormals();
  out.morphAttributes = {};
  return out;
}
export function mergeByMaterial(root, exclude = []) {
  root.updateMatrixWorld(true);
  _inv.copy(root.matrixWorld).invert();
  const ex = new Set(exclude);
  const buckets = new Map(); const remove = [];
  const visit = (o) => {
    if (ex.has(o)) return;
    if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o !== root) {
      _m.multiplyMatrices(_inv, o.matrixWorld);
      const g = clean(o.geometry); g.applyMatrix4(_m);
      if (_m.determinant() < 0) { // gespiegelt -> Dreiecke umdrehen
        const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv.array;
        for (let i = 0; i < p.length; i += 9) { for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; const tn = n[i + 3 + k]; n[i + 3 + k] = n[i + 6 + k]; n[i + 6 + k] = tn; } }
        for (let i = 0; i < u.length; i += 6) { for (let k = 0; k < 2; k++) { const t = u[i + 2 + k]; u[i + 2 + k] = u[i + 4 + k]; u[i + 4 + k] = t; } }
      }
      const key = o.material;
      if (!buckets.has(key)) buckets.set(key, { list: [], cast: o.castShadow, recv: o.receiveShadow });
      buckets.get(key).list.push(g); remove.push(o);
    }
    for (const c of o.children.slice()) visit(c);
  };
  visit(root);
  for (const o of remove) o.parent.remove(o);
  for (const [mat, b] of buckets) {
    const geo = mergeGeometries(b.list, false);
    for (const g of b.list) g.dispose();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = b.cast; mesh.receiveShadow = b.recv;
    root.add(mesh);
  }
  return root;
}
