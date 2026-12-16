// Stadt-Layout: Straßenraster, Blöcke, Bezirke
export const P = 90;          // Abstand der Straßen (m)
export const N = 4;           // Straßenindizes -N..N
export const RH = 8;          // halbe Straßenbreite
export const SW = 4;          // Gehwegbreite
export const CITY = N * P;    // 360
export const CURB = 0.15;     // Bordsteinhöhe
export const LANES = [1.75, 5.25];

export const BASE = { minX: -770, maxX: -470, minZ: -230, maxZ: 230, gateZ: 0 };
export const BEACH = { x0: CITY + RH, x1: 540 };
export const WATER_X = 505;
export const BOUNDS = { minX: -820, maxX: 535, minZ: -520, maxZ: 520 };

export const SPECIAL = {
  park: [-1, -1], park2: [2, 1], police: [-2, 1], hospital: [1, 2], gunshop: [2, -1], parking: [1, -2], plaza: [-1, 0],
};
export function isSpecial(bi, bj) {
  for (const k in SPECIAL) if (SPECIAL[k][0] === bi && SPECIAL[k][1] === bj) return k;
  return null;
}
export function blockRect(bi, bj) {
  return { minX: bi * P + RH, maxX: (bi + 1) * P - RH, minZ: bj * P + RH, maxZ: (bj + 1) * P - RH };
}
export function district(bi, bj) {
  const s = isSpecial(bi, bj); if (s) return s;
  if (bj === N - 1) return 'industrial';
  if (bj === -N) return 'residential';
  if (bi === -N) return 'residential';
  if (bi === N - 1) return 'beachfront';
  const d = Math.max(Math.abs(bi + 0.5), Math.abs(bj + 0.5));
  if (d <= 0.5) return 'core';
  if (d <= 1.5) return 'downtown';
  return 'midtown';
}
// Bodenhöhe (Gehwege sind erhöht, Strand fällt zum Meer ab)
export function groundY(x, z) {
  if (x > BEACH.x0 && x < 900) {
    if (Math.abs(z) < CITY + RH + 160) {
      const t = (x - BEACH.x0) / (BEACH.x1 - BEACH.x0);
      return 0.12 - Math.max(0, t) * 1.6;
    }
  }
  if (Math.abs(x) < CITY + RH && Math.abs(z) < CITY + RH) {
    const lx = x - Math.floor(x / P) * P, lz = z - Math.floor(z / P) * P;
    if (lx > RH && lx < P - RH && lz > RH && lz < P - RH) return CURB;
  }
  return 0;
}
export function onRoad(x, z) {
  if (Math.abs(x) > CITY + RH || Math.abs(z) > CITY + RH) {
    // Zubringer zur Basis
    return x < -CITY && x > BASE.maxX - 5 && Math.abs(z) < RH;
  }
  const lx = x - Math.floor(x / P) * P, lz = z - Math.floor(z / P) * P;
  return lx < RH || lx > P - RH || lz < RH || lz > P - RH;
}
export function inBase(x, z) { return x > BASE.minX && x < BASE.maxX && z > BASE.minZ && z < BASE.maxZ; }
export const LOCATIONS = {
  hospital: { x: 1 * P + 45, z: 2 * P + 11, name: 'Krankenhaus' },
  police: { x: -2 * P + 45, z: 1 * P + 11, name: 'Polizeirevier' },
  gunshop: { x: 2 * P + 45, z: -1 * P + 11, name: 'Waffenladen' },
  playerSpawn: { x: -1 * P + 45, z: 0 * P + 45 },
};
