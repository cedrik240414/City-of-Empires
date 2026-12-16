// Weltgenerierung: Stadt, Straßen, Gebäude, Vegetation, Strand, Meer, Berge, Militärbasis
import * as THREE from 'three';
import { GeoBuilder } from './geo.js';
import { Collision } from './collision.js';
import * as TX from './textures.js';
import { P, N, RH, SW, CITY, CURB, BASE, BEACH, WATER_X, blockRect, district, isSpecial, LOCATIONS } from './layout.js';
import { mulberry32 } from './util.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class World {
  constructor(scene) {
    this.scene = scene;
    this.col = new Collision();
    this.group = new THREE.Group(); scene.add(this.group);
    this.r = mulberry32(4242);
    this.mats = {};
    this.facadeMats = [];
    this.emissiveMats = []; // nachts leuchtend
    this.lamps = [];        // Positionen der Straßenlaternen
    this.parkedSpots = [];  // {x,z,rot,type}
    this.pedSpots = [];
    this.animated = [];     // drehende Radarschüssel usw.
    this.blinkers = [];
    this.trafficPhase = 0;
    this.build();
  }

  std(name, o) {
    const m = new THREE.MeshStandardMaterial(o); m.name = name; this.mats[name] = m; return m;
  }
  makeMaterials() {
    const road = TX.roadTexture(), inter = TX.intersectionTexture(), asph = TX.asphaltTexture(), side = TX.sidewalkTexture();
    this.std('road', { map: road.map, normalMap: road.normalMap, roughness: 0.92, normalScale: new THREE.Vector2(0.6, 0.6) });
    this.std('inter', { map: inter.map, normalMap: inter.normalMap, roughness: 0.92, normalScale: new THREE.Vector2(0.6, 0.6) });
    this.std('asphalt', { map: asph.map, normalMap: asph.normalMap, roughness: 0.9 });
    this.std('sidewalk', { map: side.map, normalMap: side.normalMap, roughness: 0.85, color: 0xd8d6d0 });
    const pl = TX.plazaTexture(); this.std('plaza', { map: pl.map, normalMap: pl.normalMap, roughness: 0.75 });
    const curb = TX.concreteTexture('#b8b5ad', 90); this.std('curb', { map: curb.map, normalMap: curb.normalMap, roughness: 0.8 });
    const grass = TX.grassTexture(); this.std('grass', { map: grass.map, normalMap: grass.normalMap, roughness: 1 });
    const sand = TX.sandTexture(); this.std('sand', { map: sand.map, normalMap: sand.normalMap, roughness: 1 });
    const dirt = TX.dirtTexture(); this.std('dirt', { map: dirt.map, normalMap: dirt.normalMap, roughness: 1 });
    const conc = TX.concreteTexture(); this.std('concrete', { map: conc.map, normalMap: conc.normalMap, roughness: 0.85 });
    const concD = TX.concreteTexture('#7d7b76', 91); this.std('concreteDark', { map: concD.map, normalMap: concD.normalMap, roughness: 0.9 });
    const roof = TX.roofTexture(); this.std('roof', { map: roof.map, normalMap: roof.normalMap, roughness: 0.95 });
    const tile = TX.tileRoofTexture(); this.std('tileroof', { map: tile.map, normalMap: tile.normalMap, roughness: 0.8 });
    const brick = TX.brickTexture(); this.std('brickwall', { map: brick.map, normalMap: brick.normalMap, roughness: 0.9 });
    for (const c of ['#8d969b', '#a35a3a', '#3e6a8a', '#6f7a5a']) { const t = TX.metalSidingTexture(c); this.std('siding' + c, { map: t.map, normalMap: t.normalMap, roughness: 0.55, metalness: 0.5, side: c === '#6f7a5a' ? THREE.DoubleSide : THREE.FrontSide }); }
    const camo = TX.camoTexture(); this.std('camo', { map: camo.map, roughness: 0.8 });
    this.std('metal', { color: 0x6a6e72, roughness: 0.4, metalness: 0.85 });
    this.std('darkmetal', { color: 0x2a2c2e, roughness: 0.5, metalness: 0.8 });
    this.std('white', { color: 0xeeeeea, roughness: 0.6 });
    this.std('olive', { color: 0x4f5536, roughness: 0.8 });
    this.std('glassRail', { color: 0x9ab, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.35 });
    const wood = TX.woodTexture(); this.std('wood', { map: wood.map, normalMap: wood.normalMap, roughness: 0.8 });
    const bark = TX.barkTexture(); this.std('bark', { map: bark.map, normalMap: bark.normalMap, roughness: 1 });
    const leaf = TX.leafTexture(); this.std('leaf', { map: leaf.map, normalMap: leaf.normalMap, roughness: 0.9, color: 0xbbbbbb });
    const fence = TX.fenceTexture(); const fm = this.std('fence', { map: fence.map, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.6, roughness: 0.5 }); fm.userData.noShadow = false;
    this.std('sandbag', { color: 0x9b8b62, roughness: 1 });
    this.std('redwhite', { color: 0xcc2222, roughness: 0.5 });
    this.std('yellowPaint', { color: 0xd9b120, roughness: 0.6 });
    this.std('lampHead', { color: 0xffffff, emissive: 0xffd9a0, emissiveIntensity: 0, roughness: 0.3 });
    this.emissiveMats.push({ m: this.mats.lampHead, day: 0, night: 6 });
    this.std('redLight', { color: 0x440000, emissive: 0xff2010, emissiveIntensity: 3 });
    this.blinkers.push(this.mats.redLight);
    this.std('water_fountain', { color: 0x4a7a90, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.8 });
    const shop = TX.shopfrontTexture();
    this.std('shop', { map: shop.map, emissiveMap: shop.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.4 });
    this.emissiveMats.push({ m: this.mats.shop, day: 0.05, night: 0.5 });
    this.glassMats = [];
    for (const st of Object.keys(TX.FACADE_STYLES)) {
      const f = TX.facadeTexture(st);
      const m = this.std('facade_' + st, { map: f.map, emissiveMap: f.emissiveMap, emissive: 0xffffff, emissiveIntensity: 0, roughnessMap: f.roughnessMap, roughness: 1, metalness: f.style.metal });
      this.emissiveMats.push({ m, day: 0, night: 0.9 });
      if (st.startsWith('glass')) this.glassMats.push(m);
      const wall = f.style.wall === 'brick' ? '#9a5a44' : f.style.wall;
      const lc = new THREE.Color(wall); if (!st.startsWith('glass')) lc.lerp(new THREE.Color(0xe8e4dc), 0.25);
      this.std('ledge_' + st, { color: st.startsWith('glass') ? 0x2a3138 : lc, roughness: st.startsWith('glass') ? 0.35 : 0.85, metalness: st.startsWith('glass') ? 0.7 : 0 });
    }
    // Ampeln
    for (const ax of ['X', 'Z']) {
      this.std('tlRed' + ax, { color: 0x300000, emissive: 0xff1a00, emissiveIntensity: 0 });
      this.std('tlGreen' + ax, { color: 0x002000, emissive: 0x20ff60, emissiveIntensity: 0 });
    }
    this.std('tlHousing', { color: 0x1d1f20, roughness: 0.6, metalness: 0.4 });
    this.std('container_r', { map: TX.metalSidingTexture('#a35a3a').map, roughness: 0.6, metalness: 0.4 });
    this.std('container_b', { map: TX.metalSidingTexture('#3e6a8a').map, roughness: 0.6, metalness: 0.4 });
    this.std('container_g', { map: TX.metalSidingTexture('#6f7a5a').map, roughness: 0.6, metalness: 0.4 });
    this.std('heliH', { color: 0xeeeeee, roughness: 0.7 });
    this.std('red', { color: 0xaa1111, roughness: 0.6 });
    this.std('hospitalSign', { map: TX.textTexture('KRANKENHAUS', { w: 512, h: 96, bg: '#ffffff', fg: '#c0141a', font: 'bold 64px Arial' }), emissive: 0xffffff, emissiveIntensity: 0.2, emissiveMap: TX.textTexture('KRANKENHAUS', { w: 512, h: 96, bg: '#333', fg: '#ff3030', font: 'bold 64px Arial' }) });
    this.std('policeSign', { map: TX.textTexture('POLIZEI', { w: 512, h: 96, bg: '#14285a', fg: '#ffffff', font: 'bold 70px Arial' }), emissive: 0xffffff, emissiveIntensity: 0.2, emissiveMap: TX.textTexture('POLIZEI', { w: 512, h: 96, bg: '#0a1430', fg: '#ffffff', font: 'bold 70px Arial' }) });
    this.std('gunSign', { map: TX.textTexture('WAFFEN & MUNITION', { w: 512, h: 96, bg: '#222', fg: '#ffcc33', font: 'bold 48px Arial' }), emissive: 0xffffff, emissiveIntensity: 0.3, emissiveMap: TX.textTexture('WAFFEN & MUNITION', { w: 512, h: 96, bg: '#000', fg: '#ffaa00', font: 'bold 48px Arial' }) });
    this.std('baseSign', { map: TX.textTexture('MILITÄRISCHES SPERRGEBIET', { w: 1024, h: 128, bg: '#c62020', fg: '#ffffff', font: 'bold 64px Arial' }) });
    for (const k of ['hospitalSign', 'policeSign', 'gunSign']) this.emissiveMats.push({ m: this.mats[k], day: 0.15, night: 1.5 });
  }

  build() {
    this.makeMaterials();
    const gb = new GeoBuilder(); this.gb = gb;
    this.buildGround();
    this.buildRoads(gb);
    for (let bi = -N; bi < N; bi++) for (let bj = -N; bj < N; bj++) this.buildBlock(gb, bi, bj);
    this.buildBeach(gb);
    this.buildBase(gb);
    this.buildOutskirts(gb);
    for (const m of gb.build(this.mats)) this.group.add(m);
    this.buildLamps();
    this.buildTrafficLights();
    this.buildTrees();
    this.buildOcean();
    this.buildMountains();
  }

  // ---------------- Boden ----------------
  buildGround() {
    const g = new THREE.PlaneGeometry(4000, 4000); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 400, uv.getY(i) * 400);
    const m = new THREE.Mesh(g, this.mats.grass); m.position.y = -0.02; m.receiveShadow = true; this.group.add(m);
    // Basisgelände
    const bg = new THREE.PlaneGeometry(BASE.maxX - BASE.minX + 40, BASE.maxZ - BASE.minZ + 40); bg.rotateX(-Math.PI / 2);
    const buv = bg.attributes.uv; for (let i = 0; i < buv.count; i++) buv.setXY(i, buv.getX(i) * 40, buv.getY(i) * 55);
    const bm = new THREE.Mesh(bg, this.mats.dirt); bm.position.set((BASE.minX + BASE.maxX) / 2, -0.01, 0); bm.receiveShadow = true; this.group.add(bm);
  }

  // ---------------- Straßen ----------------
  buildRoads(gb) {
    const y = 0.01;
    // Segmente entlang z (x = const)
    for (let i = -N; i <= N; i++) for (let j = -N; j < N; j++) {
      const x = i * P, z0 = j * P + RH, z1 = (j + 1) * P - RH;
      gb.quad('road', V(x - RH, y, z1), V(x + RH, y, z1), V(x + RH, y, z0), V(x - RH, y, z0), [0, 0, 1, (z1 - z0) / 32]);
    }
    // Segmente entlang x (z = const) – UV gedreht
    for (let j = -N; j <= N; j++) for (let i = -N; i < N; i++) {
      const z = j * P, x0 = i * P + RH, x1 = (i + 1) * P - RH;
      const B = gb.bucket('road'); const i0 = B.pos.length / 3;
      const pts = [V(x0, y, z + RH), V(x1, y, z + RH), V(x1, y, z - RH), V(x0, y, z - RH)];
      for (const p of pts) { B.pos.push(p.x, p.y, p.z); B.nor.push(0, 1, 0); }
      const L = (x1 - x0) / 32; B.uv.push(1, 0, 1, L, 0, L, 0, 0);
      B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
    // Kreuzungen
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const x = i * P, z = j * P;
      gb.quad('inter', V(x - RH, y, z + RH), V(x + RH, y, z + RH), V(x + RH, y, z - RH), V(x - RH, y, z - RH), [0, 0, 1, 1]);
    }
    // Zubringer zur Militärbasis (z = 0, x von BASE.maxX bis -CITY-RH)
    {
      const x0 = BASE.maxX - 20, x1 = -CITY - RH, z = 0;
      const B = gb.bucket('road'); const i0 = B.pos.length / 3;
      for (const p of [V(x0, y, z + RH), V(x1, y, z + RH), V(x1, y, z - RH), V(x0, y, z - RH)]) { B.pos.push(p.x, p.y, p.z); B.nor.push(0, 1, 0); }
      const L = (x1 - x0) / 32; B.uv.push(1, 0, 1, L, 0, L, 0, 0); B.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
  }

  // Schild, das nach -z zeigt
  sign(key, cx, y0, y1, z, hw) { this.gb.quad(key, V(cx + hw, y0, z), V(cx - hw, y0, z), V(cx - hw, y1, z), V(cx + hw, y1, z)); }

  // ---------------- Blöcke ----------------
  buildBlock(gb, bi, bj) {
    const R = blockRect(bi, bj); const r = this.r;
    // Gehweg-Platte mit Bordstein
    gb.box((R.minX + R.maxX) / 2, 0, (R.minZ + R.maxZ) / 2, R.maxX - R.minX, CURB, R.maxZ - R.minZ, { sides: 'curb', top: 'sidewalk', uvTile: [4, 4], topTile: [6, 6] });
    const L = { minX: R.minX + SW, maxX: R.maxX - SW, minZ: R.minZ + SW, maxZ: R.maxZ - SW };
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2, W = L.maxX - L.minX, D = L.maxZ - L.minZ;
    const d = district(bi, bj);
    // Fußgängerpfade entlang des Gehwegs
    this.pedSpots.push({ rect: R, bi, bj });
    const y0 = CURB;
    switch (d) {
      case 'park': case 'park2': this.buildPark(gb, L, d === 'park2'); break;
      case 'plaza': this.buildPlaza(gb, L); break;
      case 'parking': this.buildParking(gb, L); break;
      case 'police': this.buildCivic(gb, L, 'police'); break;
      case 'hospital': this.buildCivic(gb, L, 'hospital'); break;
      case 'gunshop': this.buildGunshop(gb, L); break;
      case 'residential': this.buildResidential(gb, L); break;
      case 'industrial': this.buildIndustrial(gb, L, bi); break;
      case 'beachfront': this.buildTowersGrid(gb, L, 2, 2, ['pastel', 'pastelBlue', 'apartment'], 25, 70, 0.75); break;
      case 'core': this.buildTowersGrid(gb, L, r() < 0.5 ? 1 : 2, r() < 0.5 ? 1 : 2, ['glass', 'glassGold', 'glassGreen', 'officeDark'], 110, 210, 0.85); break;
      case 'downtown': this.buildTowersGrid(gb, L, 2, 2, ['glass', 'office', 'officeDark', 'glassGreen', 'brick'], 45, 120, 0.8); break;
      default: this.buildTowersGrid(gb, L, 2, 2, ['apartment', 'apartment2', 'brick', 'office', 'pastel'], 14, 42, 0.82); break;
    }
  }

  // Gebäude mit Ladenzone, Fassade, Dach und Dachaufbauten
  building(gb, x, z, w, d, h, style, opts = {}) {
    const r = this.r; const y0 = CURB;
    const S = TX.FACADE_STYLES[style];
    const shopH = opts.noShop ? 0 : 4.5;
    if (shopH) {
      gb.box(x, y0, z, w, shopH, d, { sides: 'shop', top: null, uvTile: [72, shopH] });
      // Vordach
      gb.box(x, y0 + shopH - 0.2, z, w + 1.6, 0.25, d + 1.6, { sides: 'concreteDark', top: 'concreteDark', uvTile: [4, 4] });
    }
    // Fassade
    const fh = h - shopH;
    gb.box(x, y0 + shopH, z, w, fh, d, { sides: 'facade_' + style, top: 'roof', uvTile: [S.tileW, S.tileH], topTile: [10, 10] });
    this.relief(gb, x, y0 + shopH, z, w, fh, d, style);
    // Gesims
    gb.box(x, y0 + h, z, w + 0.6, 0.6, d + 0.6, { sides: 'concreteDark', top: 'roof', uvTile: [4, 4] });
    this.col.addBox(x - w / 2 - 0.3, z - d / 2 - 0.3, x + w / 2 + 0.3, z + d / 2 + 0.3, h + 0.6 + y0);
    // Dachaufbauten
    const top = y0 + h + 0.6;
    if (!opts.noRoof) {
      const n = 1 + Math.floor(r() * 4);
      for (let i = 0; i < n; i++) {
        const ax = x + (r() - 0.5) * (w - 6), az = z + (r() - 0.5) * (d - 6);
        gb.box(ax, top, az, 2 + r() * 2.5, 1.2 + r() * 1.2, 2 + r() * 2.5, { sides: 'metal', top: 'metal', uvTile: [2, 2] });
      }
      if (r() < 0.35 && w > 12) { // Wassertank / Technikraum
        gb.box(x + w * 0.2, top, z - d * 0.2, Math.min(8, w * 0.35), 3.5, Math.min(8, d * 0.35), { sides: 'concreteDark', top: 'roof', uvTile: [4, 4] });
      }
      if (h > 90 && r() < 0.6) { // Antenne mit Warnlicht
        const ag = new THREE.CylinderGeometry(0.15, 0.35, 18, 6); ag.translate(x, top + 9, z);
        gb.addGeometry('darkmetal', ag);
        const lg = new THREE.SphereGeometry(0.5, 8, 6); lg.translate(x, top + 18.3, z); gb.addGeometry('redLight', lg);
      }
      if (opts.helipad) {
        const hp = new THREE.CylinderGeometry(Math.min(w, d) * 0.38, Math.min(w, d) * 0.38, 0.3, 32); hp.translate(x, top + 0.15, z); gb.addGeometry('concreteDark', hp);
        gb.box(x, top + 0.31, z, 1.2, 0.02, 7, { top: 'heliH' }); gb.box(x - 2.4, top + 0.31, z, 1.2, 0.02, 7, { top: 'heliH' }); gb.box(x + 2.4, top + 0.31, z, 1.2, 0.02, 7, { top: 'heliH' });
        gb.box(x, top + 0.31, z, 4.8, 0.02, 1.0, { top: 'heliH' });
        this.helipads = this.helipads || []; this.helipads.push({ x, z, y: top + 0.3 });
      }
    }
    return top;
  }

  // Plastische Fassade: Geschossbänder, Lisenen, Glas-Lamellen (wirft echte Schatten)
  relief(gb, x, y0, z, w, h, d, style) {
    const S = TX.FACADE_STYLES[style]; if (!S || S.rows === 1) return;
    const cw = S.tileW / S.cols, ch = S.tileH / S.rows; const m = 'ledge_' + style;
    const glass = style.startsWith('glass');
    const floors = Math.floor(h / ch);
    if (glass) {
      // vertikale Aluminium-Lamellen an jeder Fensterachse
      const fd = 0.32, ft = 0.16;
      for (let k = 1; k * cw < w - 0.5; k++) { gb.box(x - w / 2 + k * cw, y0, z + d / 2 + fd / 2, ft, h, fd, { sides: m, top: m }); gb.box(x + w / 2 - k * cw, y0, z - d / 2 - fd / 2, ft, h, fd, { sides: m, top: m }); }
      for (let k = 1; k * cw < d - 0.5; k++) { gb.box(x + w / 2 + fd / 2, y0, z + d / 2 - k * cw, fd, h, ft, { sides: m, top: m }); gb.box(x - w / 2 - fd / 2, y0, z - d / 2 + k * cw, fd, h, ft, { sides: m, top: m }); }
      // feine Geschoss-Kanten alle 2 Etagen
      for (let j = 2; j < floors; j += 2) gb.box(x, y0 + j * ch - 0.12, z, w + 0.2, 0.12, d + 0.2, { sides: m, top: m });
    } else {
      const office = style.startsWith('office');
      const dd = office ? 0.38 : 0.2, hh = office ? 0.35 : 0.22;
      for (let j = 1; j < floors; j++) gb.box(x, y0 + j * ch - hh * 0.5, z, w + dd * 2, hh, d + dd * 2, { sides: m, top: m, uvTile: [4, 4] });
      if (office) { // Lisenen jede zweite Achse
        const fd = 0.3, ft = 0.45;
        for (let k = 2; k * cw < w - 1; k += 2) { gb.box(x - w / 2 + k * cw, y0, z + d / 2 + fd / 2, ft, h, fd, { sides: m, top: m }); gb.box(x + w / 2 - k * cw, y0, z - d / 2 - fd / 2, ft, h, fd, { sides: m, top: m }); }
        for (let k = 2; k * cw < d - 1; k += 2) { gb.box(x + w / 2 + fd / 2, y0, z + d / 2 - k * cw, fd, h, ft, { sides: m, top: m }); gb.box(x - w / 2 - fd / 2, y0, z - d / 2 + k * cw, fd, h, ft, { sides: m, top: m }); }
      }
      // Eckpfeiler
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) gb.box(x + sx * (w / 2 - 0.2), y0, z + sz * (d / 2 - 0.2), 0.8, h, 0.8, { sides: m, top: m, uvTile: [4, 4] });
    }
  }

  // Hochhaus mit Rücksprüngen
  tower(gb, x, z, w, d, h, style, helipad) {
    const r = this.r;
    const tiers = h > 80 ? 1 + Math.floor(r() * 3) : 1;
    let cw = w, cd = d, base = 0;
    const hs = [];
    let remaining = h;
    for (let t = 0; t < tiers; t++) {
      const th = t === tiers - 1 ? remaining : remaining * (0.45 + r() * 0.2);
      hs.push(th); remaining -= th;
    }
    // Erste Stufe als normales Gebäude
    let top = this.building(gb, x, z, cw, cd, hs[0], style, { noRoof: tiers > 1 });
    for (let t = 1; t < tiers; t++) {
      cw *= 0.72 + r() * 0.12; cd *= 0.72 + r() * 0.12;
      const S = TX.FACADE_STYLES[style];
      gb.box(x, top, z, cw, hs[t], cd, { sides: 'facade_' + style, top: 'roof', uvTile: [S.tileW, S.tileH], topTile: [10, 10] });
      this.relief(gb, x, top, z, cw, hs[t], cd, style);
      top += hs[t];
      gb.box(x, top, z, cw + 0.6, 0.8, cd + 0.6, { sides: 'concreteDark', top: 'roof', uvTile: [4, 4] });
      top += 0.8;
    }
    if (tiers > 1) {
      // Dachaufbauten oben
      for (let i = 0; i < 3; i++) gb.box(x + (r() - 0.5) * (cw - 4), top, z + (r() - 0.5) * (cd - 4), 2.5, 1.6, 2.5, { sides: 'metal', top: 'metal', uvTile: [2, 2] });
      if (h > 120) {
        const ag = new THREE.CylinderGeometry(0.2, 0.5, 25, 6); ag.translate(x, top + 12.5, z); gb.addGeometry('darkmetal', ag);
        const lg = new THREE.SphereGeometry(0.6, 8, 6); lg.translate(x, top + 25.3, z); gb.addGeometry('redLight', lg);
      }
    }
    // korrekte Kollision für obere Stufen: vereinfachend volle Höhe im Kern
    this.col.addBox(x - cw / 2, z - cd / 2, x + cw / 2, z + cd / 2, top, 0, 'building');
    return top;
  }

  buildTowersGrid(gb, L, nx, nz, styles, hmin, hmax, fill) {
    const r = this.r;
    const W = L.maxX - L.minX, D = L.maxZ - L.minZ;
    const cw = W / nx, cd = D / nz;
    let tallest = null, tallestH = 0;
    const list = [];
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const x = L.minX + cw * (i + 0.5), z = L.minZ + cd * (j + 0.5);
      const w = cw * (fill + r() * 0.12) - 2, d = cd * (fill + r() * 0.12) - 2;
      const h = hmin + Math.pow(r(), 1.5) * (hmax - hmin);
      const style = styles[Math.floor(r() * styles.length)];
      list.push({ x, z, w, d, h, style });
      if (h > tallestH) { tallestH = h; tallest = list[list.length - 1]; }
    }
    for (const b of list) {
      if (b.h > 40) this.tower(gb, b.x, b.z, b.w, b.d, b.h, b.style, false);
      else this.building(gb, b.x, b.z, b.w, b.d, b.h, b.style, { helipad: false });
    }
    // Zwischenräume: Gassen mit Containern
    if (nx > 1 && r() < 0.6) {
      const x = L.minX + cw, z = L.minZ + 6 + r() * (D - 12);
      gb.box(x, CURB, z, 1.6, 1.3, 2.4, { sides: 'container_g', top: 'darkmetal', uvTile: [2, 1.3] });
      this.col.addBox(x - 0.8, z - 1.2, x + 0.8, z + 1.2, 1.5);
    }
  }

  buildPark(gb, L, small) {
    const r = this.r; const y = CURB + 0.02;
    gb.quad('grass', V(L.minX, y, L.maxZ), V(L.maxX, y, L.maxZ), V(L.maxX, y, L.minZ), V(L.minX, y, L.minZ), [0, 0, (L.maxX - L.minX) / 8, (L.maxZ - L.minZ) / 8]);
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    // Wege (Kreuz)
    gb.box(cx, CURB, cz, 4, 0.04, L.maxZ - L.minZ, { top: 'sidewalk', topTile: [4, 4] });
    gb.box(cx, CURB, cz, L.maxX - L.minX, 0.04, 4, { top: 'sidewalk', topTile: [4, 4] });
    // Brunnen
    const bowl = new THREE.CylinderGeometry(7, 7.4, 0.8, 40, 1, true); bowl.translate(cx, CURB + 0.4, cz); gb.addGeometry('concrete', bowl);
    const rim = new THREE.TorusGeometry(7.2, 0.35, 8, 40); rim.rotateX(Math.PI / 2); rim.translate(cx, CURB + 0.8, cz); gb.addGeometry('concrete', rim);
    const wat = new THREE.CircleGeometry(7, 40); wat.rotateX(-Math.PI / 2); wat.translate(cx, CURB + 0.6, cz); gb.addGeometry('water_fountain', wat);
    const col = new THREE.CylinderGeometry(0.6, 1.0, 3.2, 16); col.translate(cx, CURB + 1.6, cz); gb.addGeometry('concrete', col);
    const bowl2 = new THREE.CylinderGeometry(2.2, 0.8, 0.6, 24); bowl2.translate(cx, CURB + 3.3, cz); gb.addGeometry('concrete', bowl2);
    this.col.addBox(cx - 7.3, cz - 7.3, cx + 7.3, cz + 7.3, 0.9);
    // Bänke
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2 + Math.PI / 8; const bx = cx + Math.cos(a) * 11, bz = cz + Math.sin(a) * 11;
      this.bench(gb, bx, bz, Math.abs(Math.cos(a)) > 0.7);
    }
    this.treeSpots = this.treeSpots || [];
    const nT = small ? 18 : 30;
    for (let k = 0; k < nT; k++) {
      const x = L.minX + 3 + r() * (L.maxX - L.minX - 6), z = L.minZ + 3 + r() * (L.maxZ - L.minZ - 6);
      if (Math.abs(x - cx) < 4 || Math.abs(z - cz) < 4 || Math.hypot(x - cx, z - cz) < 14) continue;
      this.treeSpots.push({ x, z, s: 0.9 + r() * 0.7, type: 'tree' });
    }
  }
  bench(gb, x, z, alongZ) {
    const w = alongZ ? 0.6 : 2, d = alongZ ? 2 : 0.6;
    gb.box(x, CURB + 0.42, z, w, 0.08, d, { sides: 'wood', top: 'wood', uvTile: [1, 1] });
    gb.box(x + (alongZ ? 0.28 : 0), CURB + 0.5, z + (alongZ ? 0 : 0.28), alongZ ? 0.08 : 2, 0.45, alongZ ? 2 : 0.08, { sides: 'wood', top: 'wood', uvTile: [1, 1] });
    gb.box(x, CURB, z, w * 0.9, 0.42, d * 0.9 > 1 ? 0.1 : 0.1, { sides: 'darkmetal' });
  }
  buildPlaza(gb, L) {
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    gb.box(cx, CURB, cz, L.maxX - L.minX, 0.03, L.maxZ - L.minZ, { top: 'plaza', topTile: [3, 3] });
    // Denkmal
    gb.box(cx, CURB, cz + 14, 6, 1.2, 6, { sides: 'concreteDark', top: 'concreteDark', uvTile: [3, 3] });
    gb.box(cx, CURB + 1.2, cz + 14, 2.4, 6, 2.4, { sides: 'concrete', top: 'concrete', uvTile: [3, 3] });
    const obel = new THREE.ConeGeometry(1.2, 3, 4); obel.rotateY(Math.PI / 4); obel.translate(cx, CURB + 8.7, cz + 14); gb.addGeometry('concrete', obel);
    this.col.addBox(cx - 3, cz + 11, cx + 3, cz + 17, 10);
    for (let k = 0; k < 6; k++) this.bench(gb, L.minX + 8 + k * 10, L.minZ + 6, false);
    this.treeSpots = this.treeSpots || [];
    for (let k = 0; k < 6; k++) { this.treeSpots.push({ x: L.minX + 5, z: L.minZ + 8 + k * 10, s: 1, type: 'tree' }); this.treeSpots.push({ x: L.maxX - 5, z: L.minZ + 8 + k * 10, s: 1, type: 'tree' }); }
  }
  buildParking(gb, L) {
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    gb.box(cx, CURB, cz, L.maxX - L.minX, 0.02, L.maxZ - L.minZ, { top: 'asphalt', topTile: [12, 12] });
    for (let row = 0; row < 3; row++) for (let k = 0; k < 10; k++) {
      const x = L.minX + 4 + k * 6.2, z = L.minZ + 10 + row * 22;
      gb.box(x - 3.1, CURB + 0.02, z, 0.12, 0.01, 5, { top: 'white', topTile: [1, 1] });
      if (this.r() < 0.6) this.parkedSpots.push({ x, z, rot: row % 2 ? 0 : Math.PI });
    }
  }
  buildCivic(gb, L, kind) {
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    if (kind === 'hospital') {
      const top = this.building(gb, cx, cz + 6, 50, 40, 32, 'apartment2', { noShop: true, helipad: true });
      // Eingang & Schild
      gb.box(cx, CURB, L.minZ + 6, 18, 4, 5, { sides: 'glassRail', top: 'concreteDark', uvTile: [4, 4] });
      gb.box(cx, CURB + 4, L.minZ + 6, 20, 0.5, 7, { sides: 'concreteDark', top: 'roof', uvTile: [4, 4] });
      this.sign('hospitalSign', cx, CURB + 24, CURB + 28.5, cz + 6 - 20.05, 12);
      // rotes Kreuz
      gb.box(cx, CURB + 18, cz + 6 - 20.1, 1.2, 4, 0.05, { sides: 'red' }); gb.box(cx, CURB + 19.4, cz + 6 - 20.1, 4, 1.2, 0.05, { sides: 'red' });
      for (let k = 0; k < 4; k++) this.parkedSpots.push({ x: L.minX + 6 + k * 6, z: L.minZ + 8, rot: Math.PI / 2 });
    } else {
      this.building(gb, cx, cz + 8, 46, 34, 16, 'officeDark', { noShop: true });
      this.sign('policeSign', cx, CURB + 11, CURB + 14.4, cz + 8 - 17.05, 9);
      gb.box(cx, CURB, L.minZ + 4, 14, 3.6, 4, { sides: 'glassRail', top: 'concreteDark', uvTile: [4, 4] });
      gb.box(cx, CURB, L.minZ + 13, L.maxX - L.minX, 0.02, 12, { top: 'asphalt', topTile: [12, 12] });
      this.policeSpots = [];
      for (let k = 0; k < 5; k++) this.policeSpots.push({ x: L.minX + 8 + k * 7, z: L.minZ + 13, rot: Math.PI / 2 });
    }
  }
  buildGunshop(gb, L) {
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    this.buildTowersGrid(gb, { minX: L.minX, maxX: L.maxX, minZ: cz + 2, maxZ: L.maxZ }, 2, 1, ['brick', 'apartment'], 14, 30, 0.85);
    // Waffenladen (flach)
    this.building(gb, cx, L.minZ + 14, 30, 20, 6, 'brick', { noShop: true });
    this.sign('gunSign', cx, CURB + 3.4, CURB + 5.6, L.minZ + 3.95, 8);
    gb.box(cx, CURB, L.minZ + 3.9, 6, 2.8, 0.2, { sides: 'glassRail' });
  }
  buildResidential(gb, L) {
    const r = this.r; const y = CURB + 0.02;
    gb.quad('grass', V(L.minX, y, L.maxZ), V(L.maxX, y, L.maxZ), V(L.maxX, y, L.minZ), V(L.minX, y, L.minZ), [0, 0, (L.maxX - L.minX) / 8, (L.maxZ - L.minZ) / 8]);
    const n = 3; const cw = (L.maxX - L.minX) / n, cd = (L.maxZ - L.minZ) / n;
    const styles = ['house', 'houseB', 'houseC'];
    this.treeSpots = this.treeSpots || [];
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      if (i === 1 && j === 1) { // Pool / Garten in der Mitte
        const px = L.minX + cw * 1.5, pz = L.minZ + cd * 1.5;
        gb.box(px, CURB, pz, 10, 0.05, 6, { top: 'concrete', topTile: [2, 2] });
        const pw = new THREE.PlaneGeometry(8, 4); pw.rotateX(-Math.PI / 2); pw.translate(px, CURB + 0.07, pz); gb.addGeometry('water_fountain', pw);
        continue;
      }
      const x = L.minX + cw * (i + 0.5), z = L.minZ + cd * (j + 0.5);
      const w = 9 + r() * 4, d = 8 + r() * 3, h = r() < 0.5 ? 3.2 : 6.4;
      const st = styles[Math.floor(r() * 3)]; const S = TX.FACADE_STYLES[st];
      gb.box(x, CURB, z, w, h, d, { sides: 'facade_' + st, uvTile: [S.tileW, S.tileH] });
      gb.gable(x, CURB + h, z, w + 0.8, d + 0.8, 2.6, w > d, 'tileroof', 'facade_' + st);
      this.col.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h + 2.6 + CURB);
      // Tür
      gb.box(x, CURB, z + d / 2 + 0.01, 1.1, 2.2, 0.05, { sides: 'wood' });
      // Zaun / Hecke
      if (r() < 0.6) { gb.box(x, CURB, z + cd / 2 - 1, cw - 2, 0.9, 0.6, { sides: 'leaf', top: 'leaf', uvTile: [2, 1] }); }
      this.treeSpots.push({ x: x + w / 2 + 2.5, z: z - d / 2 - 1, s: 0.8 + r() * 0.4, type: 'tree' });
      if (r() < 0.4) this.parkedSpots.push({ x: x - w / 2 - 2.6, z: z + 2, rot: 0 });
    }
  }
  buildIndustrial(gb, L, bi) {
    const r = this.r;
    const cx = (L.minX + L.maxX) / 2, cz = (L.minZ + L.maxZ) / 2;
    gb.box(cx, CURB, cz, L.maxX - L.minX, 0.02, L.maxZ - L.minZ, { top: 'concreteDark', topTile: [10, 10] });
    const sides = ['siding#8d969b', 'siding#a35a3a', 'siding#3e6a8a'];
    // Lagerhalle
    const w = 34, d = 26, h = 10 + r() * 4, x = L.minX + w / 2 + 2, z = L.minZ + d / 2 + 3;
    gb.box(x, CURB, z, w, h, d, { sides: sides[Math.floor(r() * 3)], uvTile: [6, 6] });
    gb.gable(x, CURB + h, z, w + 0.6, d + 0.6, 3, true, 'siding#8d969b', 'siding#8d969b');
    gb.box(x, CURB, z + d / 2 + 0.02, 6, 5, 0.1, { sides: 'darkmetal' }); // Rolltor
    this.col.addBox(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h + 3 + CURB);
    // Schornstein
    if (r() < 0.5) { const ch = new THREE.CylinderGeometry(1.2, 1.6, 26, 12); ch.translate(x + w / 2 - 4, CURB + 13, z - d / 2 + 4); this.gb.addGeometry('brickwall', ch); this.smokeStacks = this.smokeStacks || []; this.smokeStacks.push(V(x + w / 2 - 4, CURB + 26, z - d / 2 + 4)); }
    // Container-Stapel
    const ckeys = ['container_r', 'container_b', 'container_g'];
    for (let k = 0; k < 6; k++) {
      const ccx = L.minX + 6 + (k % 3) * 8 + 30, ccz = L.maxZ - 8 - Math.floor(k / 3) * 14;
      const stack = 1 + Math.floor(r() * 3);
      for (let s = 0; s < stack; s++) gb.box(ccx, CURB + s * 2.6, ccz, 2.44, 2.6, 12.2, { sides: ckeys[Math.floor(r() * 3)], top: ckeys[0], uvTile: [2.44, 2.6], topTile: [3, 3] });
      this.col.addBox(ccx - 1.22, ccz - 6.1, ccx + 1.22, ccz + 6.1, CURB + stack * 2.6);
    }
    // Paletten / Fässer
    for (let k = 0; k < 6; k++) {
      const bx = L.minX + 4 + r() * 20, bz = L.maxZ - 4 - r() * 25;
      const bar = new THREE.CylinderGeometry(0.3, 0.3, 0.9, 12); bar.translate(bx, CURB + 0.45, bz); gb.addGeometry(r() < 0.5 ? 'redwhite' : 'container_b', bar);
    }
  }

  // ---------------- Strand ----------------
  buildBeach(gb) {
    const z0 = -CITY - RH - 150, z1 = CITY + RH + 150;
    const x0 = BEACH.x0, x1 = 900; const seg = 20;
    // geneigte Sandfläche in Streifen
    for (let k = 0; k < seg; k++) {
      const xa = x0 + (x1 - x0) * k / seg, xb = x0 + (x1 - x0) * (k + 1) / seg;
      const ya = gY(xa), yb = gY(xb);
      gb.quad('sand', V(xa, ya, z1), V(xb, yb, z1), V(xb, yb, z0), V(xa, ya, z0), [xa / 10, z0 / 10, xb / 10, z1 / 10]);
    }
    function gY(x) { const t = (x - BEACH.x0) / (BEACH.x1 - BEACH.x0); return 0.12 - Math.max(0, t) * 1.6; }
    // Strandpromenade
    gb.box(BEACH.x0 + 4, 0, 0, 8, 0.15, z1 - z0, { sides: 'curb', top: 'wood', uvTile: [4, 4], topTile: [2, 2] });
    // Rettungstürme
    this.treeSpots = this.treeSpots || [];
    const rr = this.r;
    for (let k = -3; k <= 3; k++) {
      const z = k * 110 + 30, x = 455;
      for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) gb.box(x + dx * 1.3, gY(x), z + dz * 1.3, 0.2, 3, 0.2, { sides: 'wood', top: 'wood', uvTile: [1, 1] });
      gb.box(x, gY(x) + 3, z, 3.4, 2.4, 3.4, { sides: 'pastelBox', top: 'red', uvTile: [3, 3] });
      gb.box(x, gY(x) + 5.4, z, 4, 0.2, 4, { sides: 'red', top: 'red', uvTile: [3, 3] });
      this.col.addBox(x - 1.5, z - 1.5, x + 1.5, z + 1.5, 6, -2, 'building');
    }
    this.std('pastelBox', { color: 0x5fb0c8, roughness: 0.6 });
    for (let k = 0; k < 70; k++) {
      const z = z0 + 20 + rr() * (z1 - z0 - 40), x = BEACH.x0 + 12 + rr() * 50;
      this.treeSpots.push({ x, z, s: 0.8 + rr() * 0.5, type: 'palm' });
    }
    // Sonnenschirme
    for (let k = 0; k < 40; k++) {
      const z = z0 + 30 + rr() * (z1 - z0 - 60), x = 400 + rr() * 70, y = gY(x);
      const pole = new THREE.CylinderGeometry(0.04, 0.04, 2.4, 6); pole.translate(x, y + 1.2, z); gb.addGeometry('white', pole);
      const top = new THREE.ConeGeometry(1.4, 0.5, 10, 1, true); top.translate(x, y + 2.4, z); gb.addGeometry(rr() < 0.5 ? 'red' : 'pastelBox', top);
      const towel = new THREE.PlaneGeometry(0.9, 1.8); towel.rotateX(-Math.PI / 2); towel.translate(x + 1.2, y + 0.03, z); gb.addGeometry(rr() < 0.5 ? 'yellowPaint' : 'pastelBox', towel);
    }
    // Pier
    gb.box(WATER_X + 60, 0.5, 120, 120, 0.4, 7, { sides: 'wood', top: 'wood', uvTile: [2, 2], topTile: [2, 2] });
    for (let k = 0; k < 12; k++) { const pg = new THREE.CylinderGeometry(0.25, 0.25, 4, 8); pg.translate(WATER_X + 4 + k * 10, -1, 117); gb.addGeometry('wood', pg); const pg2 = pg.clone(); pg2.translate(0, 0, 6); gb.addGeometry('wood', pg2); }
    this.pier = { minX: WATER_X, maxX: WATER_X + 120, minZ: 116.5, maxZ: 123.5, y: 0.9 };
  }

  buildOcean() {
    const g = new THREE.PlaneGeometry(3000, 3000, 1, 1); g.rotateX(-Math.PI / 2);
    const nt = TX.waterNormalTexture(); nt.repeat.set(120, 120);
    const m = new THREE.MeshPhysicalMaterial({ color: 0x0d3b4f, roughness: 0.06, metalness: 0.0, normalMap: nt, normalScale: new THREE.Vector2(0.35, 0.35), transparent: true, opacity: 0.92, clearcoat: 1, clearcoatRoughness: 0.1, ior: 1.33 });
    const water = new THREE.Mesh(g, m); water.position.set(WATER_X + 1500 - 60, -0.55, 0); water.receiveShadow = true;
    this.group.add(water); this.water = water;
    // Brandung (Schaumstreifen)
    const fg = new THREE.PlaneGeometry(6, 1100); fg.rotateX(-Math.PI / 2);
    const fm = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, roughness: 0.8, depthWrite: false });
    this.foam = new THREE.Mesh(fg, fm); this.foam.position.set(WATER_X - 45, -0.5, 0); this.group.add(this.foam);
  }

  // ---------------- Militärbasis ----------------
  buildBase(gb) {
    const r = this.r; const B = BASE;
    const fenceH = 3.6;
    // Zaun mit Pfosten und Stacheldraht (Lücke am Tor)
    const fenceSeg = (x0, z0, x1, z1) => {
      const len = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(len / 4);
      gb.quad('fence', V(x0, 0, z0), V(x1, 0, z1), V(x1, fenceH, z1), V(x0, fenceH, z0), [0, 0, len / 2, fenceH / 2]);
      for (let k = 0; k <= n; k++) { const t = k / n; const px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t; const pg = new THREE.CylinderGeometry(0.06, 0.06, fenceH + 0.6, 6); pg.translate(px, (fenceH + 0.6) / 2, pz); gb.addGeometry('metal', pg); }
      const wire = new THREE.CylinderGeometry(0.25, 0.25, len, 8, 1, true); wire.rotateZ(Math.PI / 2); wire.rotateY(-Math.atan2(z1 - z0, x1 - x0)); wire.translate((x0 + x1) / 2, fenceH + 0.4, (z0 + z1) / 2); gb.addGeometry('fence', wire);
      this.col.addBox(Math.min(x0, x1) - 0.15, Math.min(z0, z1) - 0.15, Math.max(x0, x1) + 0.15, Math.max(z0, z1) + 0.15, fenceH + 0.6, 0, 'fence');
    };
    fenceSeg(B.minX, B.minZ, B.maxX, B.minZ);
    fenceSeg(B.minX, B.maxZ, B.maxX, B.maxZ);
    fenceSeg(B.minX, B.minZ, B.minX, B.maxZ);
    fenceSeg(B.maxX, B.minZ, B.maxX, -10);
    fenceSeg(B.maxX, 10, B.maxX, B.maxZ);
    // Torhaus und Schranke
    gb.box(B.maxX + 4, 0, -13, 4, 3, 4, { sides: 'concrete', top: 'roof', uvTile: [3, 3] }); this.col.addBox(B.maxX + 2, -15, B.maxX + 6, -11, 3);
    gb.box(B.maxX + 4, 3, -13, 5, 0.3, 5, { sides: 'olive', top: 'olive', uvTile: [3, 3] });
    { const sx = B.maxX + 28, z0 = 11, z1 = 19; gb.quad('baseSign', V(sx, 1.2, z1), V(sx, 1.2, z0), V(sx, 2.6, z0), V(sx, 2.6, z1)); gb.box(sx - 0.1, 0, z0 + 0.2, 0.1, 2.6, 0.1, { sides: 'metal' }); gb.box(sx - 0.1, 0, z1 - 0.2, 0.1, 2.6, 0.1, { sides: 'metal' }); }
    const bar = new THREE.BoxGeometry(0.2, 0.2, 18); bar.translate(B.maxX + 2, 1.1, -1); gb.addGeometry('redwhite', bar);
    this.gate = { x: B.maxX, z: 0 };
    // Betonsperren am Tor
    for (const z of [-11, 11]) for (let k = 0; k < 3; k++) { gb.box(B.maxX + 12 + k * 4, 0, z, 1.0, 1.0, 2.6, { sides: 'concrete', top: 'concrete', uvTile: [2, 2] }); this.col.addBox(B.maxX + 11.5 + k * 4, z - 1.3, B.maxX + 12.5 + k * 4, z + 1.3, 1); }
    // Asphalt-Vorfeld und Landebahn
    gb.box(-620, 0.0, 0, 260, 0.02, 30, { top: 'asphalt', topTile: [14, 14] });
    gb.box(-735, 0.0, 0, 34, 0.025, 440, { top: 'asphalt', topTile: [14, 14] });
    for (let z = -200; z < 200; z += 20) gb.box(-735, 0.03, z, 0.8, 0.01, 10, { top: 'white', topTile: [1, 1] });
    // Hangars (Halbtonnen)
    for (const hz of [-170, -110]) {
      const hx = -680;
      const hg2 = new THREE.CylinderGeometry(15, 15, 40, 24, 1, true, 0, Math.PI); hg2.rotateZ(Math.PI / 2); hg2.translate(hx, 0, hz);
      gb.addGeometry('siding#6f7a5a', hg2);
      const back = new THREE.CircleGeometry(15, 24, 0, Math.PI); back.rotateY(-Math.PI / 2); back.translate(hx - 20, 0, hz); gb.addGeometry('siding#6f7a5a', back);
      this.col.addBox(hx - 20, hz - 15, hx + 20, hz - 13, 12); this.col.addBox(hx - 20, hz + 13, hx + 20, hz + 15, 12); this.col.addBox(hx - 21, hz - 15, hx - 19, hz + 15, 15);
      this.col.addBox(hx - 20, hz - 15, hx + 20, hz + 15, 4, 11, 'roof');
    }
    // Kasernen
    for (let k = 0; k < 4; k++) {
      const x = -560, z = 70 + k * 36; const S = TX.FACADE_STYLES.barracks;
      gb.box(x, 0, z, 48, 4, 14, { sides: 'facade_barracks', uvTile: [S.tileW, S.tileH] });
      gb.gable(x, 4, z, 49, 15, 2.2, true, 'roof', 'facade_barracks');
      this.col.addBox(x - 24, z - 7, x + 24, z + 7, 6.2);
    }
    // Hauptquartier
    this.building(gb, -560, -160, 40, 26, 14, 'officeDark', { noShop: true });
    // Flaggenmast
    const fp = new THREE.CylinderGeometry(0.1, 0.12, 14, 8); fp.translate(-560, 7, -135); gb.addGeometry('metal', fp);
    this.flagPos = V(-560, 13, -135);
    // Wachtürme
    this.towers = [];
    for (const [tx, tz] of [[B.minX + 6, B.minZ + 6], [B.maxX - 6, B.minZ + 6], [B.minX + 6, B.maxZ - 6], [B.maxX - 6, B.maxZ - 6], [B.maxX - 6, -24]]) {
      for (const [dx, dz] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) { const lg = new THREE.CylinderGeometry(0.15, 0.2, 9, 6); lg.translate(tx + dx, 4.5, tz + dz); gb.addGeometry('wood', lg); }
      gb.box(tx, 9, tz, 4.2, 0.3, 4.2, { sides: 'wood', top: 'wood', uvTile: [2, 2] });
      gb.box(tx, 9.3, tz, 4.2, 1.1, 0.1, { sides: 'wood' }); gb.box(tx, 9.3, tz + 2.05, 4.2, 1.1, 0.1, { sides: 'wood' });
      gb.box(tx - 2.05, 9.3, tz, 0.1, 1.1, 4.2, { sides: 'wood' }); gb.box(tx + 2.05, 9.3, tz, 0.1, 1.1, 4.2, { sides: 'wood' });
      gb.box(tx, 11.6, tz, 4.6, 0.25, 4.6, { sides: 'olive', top: 'olive', uvTile: [2, 2] });
      for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) gb.box(tx + dx, 9.3, tz + dz, 0.12, 2.3, 0.12, { sides: 'wood' });
      this.col.addBox(tx - 1.9, tz - 1.9, tx + 1.9, tz + 1.9, 9.3, 0, 'pole');
      this.towers.push(V(tx, 9.3, tz));
    }
    // Radar
    const rt = new THREE.CylinderGeometry(1.2, 1.6, 10, 10); rt.translate(-720, 5, 180 + 20); gb.addGeometry('concrete', rt);
    this.col.addBox(-721.6, 198.4, -718.4, 201.6, 10);
    const dish = new THREE.Group();
    const dm = new THREE.Mesh(new THREE.SphereGeometry(4, 20, 10, 0, Math.PI * 2, 0, Math.PI / 3.2), this.mats.white); dm.rotation.x = -Math.PI / 2 + 0.3; dm.castShadow = true;
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3, 6), this.mats.metal); arm.position.set(0, 1, 1); arm.rotation.x = 0.8;
    dish.add(dm, arm); dish.position.set(-720, 10.5, 200); this.group.add(dish);
    this.animated.push((dt) => { dish.rotation.y += dt * 0.8; });
    // Sandsack-Stellungen
    for (let k = 0; k < 10; k++) {
      const x = -500 - r() * 220, z = -200 + r() * 400; const a = r() < 0.5;
      if (Math.abs(z) < 20 && x > -660) continue;
      gb.box(x, 0, z, a ? 6 : 1.2, 1.2, a ? 1.2 : 6, { sides: 'sandbag', top: 'sandbag', uvTile: [1, 1] });
      this.col.addBox(x - (a ? 3 : 0.6), z - (a ? 0.6 : 3), x + (a ? 3 : 0.6), z + (a ? 0.6 : 3), 1.2);
    }
    // Treibstofftanks
    for (let k = 0; k < 3; k++) {
      const x = -610 + k * 14, z = 195;
      const tg = new THREE.CylinderGeometry(5, 5, 8, 24); tg.translate(x, 4, z); gb.addGeometry('white', tg);
      this.col.addBox(x - 5, z - 5, x + 5, z + 5, 8);
    }
    // Container-Lager
    for (let k = 0; k < 8; k++) {
      const x = -520 + (k % 4) * 5, z = -60 - Math.floor(k / 4) * 15;
      gb.box(x, 0, z, 2.44, 2.6, 12.2, { sides: 'container_g', top: 'container_g', uvTile: [2.44, 2.6] });
      this.col.addBox(x - 1.22, z - 6.1, x + 1.22, z + 6.1, 2.6);
    }
    // Helipad
    const hp = new THREE.CylinderGeometry(12, 12, 0.2, 36); hp.translate(-600, 0.1, -50); gb.addGeometry('concreteDark', hp);
    gb.box(-600, 0.21, -50, 1.4, 0.02, 9, { top: 'heliH' }); gb.box(-603, 0.21, -50, 1.4, 0.02, 9, { top: 'heliH' }); gb.box(-597, 0.21, -50, 1.4, 0.02, 9, { top: 'heliH' }); gb.box(-600, 0.21, -50, 6, 0.02, 1.2, { top: 'heliH' });
    this.baseSpots = {
      heli: { x: -600, z: -50 },
      tanks: [{ x: -620, z: 40 }, { x: -620, z: 58 }, { x: -620, z: 76 }],
      jeeps: [{ x: -580, z: 30 }, { x: -572, z: 30 }, { x: -520, z: -20 }],
      jet: { x: -690, z: 60 },
      soldiers: [],
    };
    for (let k = 0; k < 16; k++) this.baseSpots.soldiers.push({ x: -500 - r() * 240, z: -200 + r() * 400 });
  }

  buildOutskirts(gb) {
    // Felsen und Büsche außerhalb der Stadt
    const r = this.r;
    this.treeSpots = this.treeSpots || [];
    for (let k = 0; k < 260; k++) {
      let x = -900 + r() * 1350, z = -560 + r() * 1120;
      if (Math.abs(x) < CITY + RH + 4 && Math.abs(z) < CITY + RH + 4) continue;
      if (x > BEACH.x0 - 2) continue;
      if (x > BASE.minX - 10 && x < BASE.maxX + 25 && Math.abs(z) < BASE.maxZ + 10) continue;
      if (x < -CITY && Math.abs(z) < 14) continue;
      this.treeSpots.push({ x, z, s: 0.9 + r() * 0.9, type: r() < 0.25 ? 'pine' : 'tree' });
    }
  }

  buildMountains() {
    const r = mulberry32(99);
    const g = new THREE.PlaneGeometry(5000, 5000, 160, 160); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position; const colors = [];
    const hfn = (x, z) => {
      let h = 0; let a = 1, f = 0.0018;
      for (let o = 0; o < 5; o++) { h += (Math.sin(x * f + o * 1.7) * Math.cos(z * f * 1.3 + o) + Math.sin((x + z) * f * 0.7 + o * 3)) * a; a *= 0.5; f *= 2.1; }
      return h;
    };
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      // Abstand von der spielbaren Fläche
      const dx = Math.max(0, Math.max(-800 - x, x - 470)) , dz = Math.max(0, Math.abs(z) - 540);
      let d = Math.hypot(dx * (x > 0 ? 0 : 1), dz);
      if (x > 470) d = 0; // Meer
      const m = Math.max(0, d - 60);
      let h = m > 0 ? (m * 0.35 + 40) * (0.6 + 0.4 * hfn(x, z)) * Math.min(1, m / 250) : -1;
      if (x > 470) h = -6;
      pos.setY(i, h);
      const t = Math.min(1, Math.max(0, h / 220));
      const c = new THREE.Color().setRGB(0.28 + t * 0.35, 0.36 + t * 0.25, 0.2 + t * 0.3);
      if (h > 260) c.setRGB(0.92, 0.93, 0.95);
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    g.computeVertexNormals();
    const tex = TX.grassTexture().map.clone(); tex.repeat.set(300, 300); tex.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, map: tex });
    const mesh = new THREE.Mesh(g, m); mesh.position.y = -0.4; mesh.receiveShadow = true; this.group.add(mesh);
  }

  // ---------------- Straßenlaternen ----------------
  buildLamps() {
    const spots = [];
    for (let bi = -N; bi < N; bi++) for (let bj = -N; bj < N; bj++) {
      const R = blockRect(bi, bj);
      for (let t = 12; t < R.maxX - R.minX - 8; t += 28) {
        spots.push({ x: R.minX + t, z: R.minZ + 0.6, rot: Math.PI }); // Nordseite, Arm Richtung -z
        spots.push({ x: R.minX + t, z: R.maxZ - 0.6, rot: 0 });
        spots.push({ x: R.minX + 0.6, z: R.minZ + t, rot: -Math.PI / 2 });
        spots.push({ x: R.maxX - 0.6, z: R.minZ + t, rot: Math.PI / 2 });
      }
    }
    // Basis-Zufahrt
    for (let x = -CITY - 30; x > BASE.maxX + 20; x -= 30) { spots.push({ x, z: RH + 1, rot: Math.PI }); }
    const poleG = new THREE.CylinderGeometry(0.07, 0.12, 8, 8); poleG.translate(0, 4, 0);
    const armG = new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6); armG.rotateX(Math.PI / 2); armG.translate(0, 7.9, 1.1);
    const baseG = new THREE.CylinderGeometry(0.2, 0.25, 0.6, 8); baseG.translate(0, 0.3, 0);
    const merged = mergeGeoms([poleG, armG, baseG]);
    const headG = new THREE.BoxGeometry(0.45, 0.14, 0.9); headG.translate(0, 7.85, 2.1);
    const poles = new THREE.InstancedMesh(merged, this.mats.darkmetal, spots.length);
    const heads = new THREE.InstancedMesh(headG, this.mats.lampHead, spots.length);
    const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(1, 1, 1);
    spots.forEach((p, i) => {
      const y = CURB; q.setFromAxisAngle(V(0, 1, 0), p.rot);
      m4.compose(V(p.x, y, p.z), q, s); poles.setMatrixAt(i, m4); heads.setMatrixAt(i, m4);
      const dir = V(0, 0, 2.1).applyQuaternion(q);
      this.lamps.push(V(p.x + dir.x, y + 7.6, p.z + dir.z));
      this.col.addPole(p.x, p.z, 0.2, 8);
    });
    poles.castShadow = true; heads.castShadow = false;
    this.group.add(poles, heads);
    // Lichtkegel auf dem Boden (additiv, nachts eingeblendet)
    const pc = document.createElement('canvas'); pc.width = pc.height = 128; const pctx = pc.getContext('2d');
    const gr = pctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(255,200,130,1)'); gr.addColorStop(0.25, 'rgba(255,180,110,0.55)'); gr.addColorStop(0.6, 'rgba(255,160,90,0.15)'); gr.addColorStop(1, 'rgba(255,150,80,0)');
    pctx.fillStyle = gr; pctx.fillRect(0, 0, 128, 128);
    const pt = new THREE.CanvasTexture(pc); pt.colorSpace = THREE.SRGBColorSpace;
    const pm = this.poolMat = new THREE.MeshBasicMaterial({ map: pt, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, fog: true, polygonOffset: true, polygonOffsetFactor: -4 });
    const pg = new THREE.PlaneGeometry(20, 20); pg.rotateX(-Math.PI / 2);
    const pools = new THREE.InstancedMesh(pg, pm, this.lamps.length);
    this.lamps.forEach((l, i) => { m4.makeTranslation(l.x, CURB + 0.04, l.z); pools.setMatrixAt(i, m4); });
    pools.renderOrder = 2; pools.frustumCulled = false; this.lightPools = pools;
    this.group.add(pools);
  }

  buildTrafficLights() {
    const poleG = new THREE.CylinderGeometry(0.08, 0.1, 5.2, 8); poleG.translate(0, 2.6, 0);
    const armG = new THREE.BoxGeometry(0.12, 0.12, 4.5); armG.translate(0, 5.1, -2.2);
    const housingG = new THREE.BoxGeometry(0.4, 1.1, 0.35); housingG.translate(0, 4.4, -3.8);
    const lampG = new THREE.CircleGeometry(0.12, 12);
    const items = [];
    for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
      const X = i * P, Z = j * P;
      // Verkehr in +x: Mast an (X-9, Z+9), Ausleger über die Fahrbahn Richtung -z ... Lampe zeigt Richtung -x
      items.push({ x: X - 9.5, z: Z + 9.5, face: -Math.PI / 2, axis: 'X', armDir: 0 });
      items.push({ x: X + 9.5, z: Z - 9.5, face: Math.PI / 2, axis: 'X', armDir: Math.PI });
      items.push({ x: X - 9.5, z: Z - 9.5, face: Math.PI, axis: 'Z', armDir: -Math.PI / 2 });
      items.push({ x: X + 9.5, z: Z + 9.5, face: 0, axis: 'Z', armDir: Math.PI / 2 });
    }
    const n = items.length;
    const poles = new THREE.InstancedMesh(mergeGeoms([poleG, armG, housingG]), this.mats.tlHousing, n);
    const reds = { X: [], Z: [] }, greens = { X: [], Z: [] };
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = V(1, 1, 1);
    items.forEach((it, k) => {
      // Mast so drehen, dass der Ausleger (lokal -z) über die Fahrbahn reicht
      const yaw = it.armDir;
      q.setFromAxisAngle(V(0, 1, 0), yaw); m4.compose(V(it.x, CURB, it.z), q, s); poles.setMatrixAt(k, m4);
      this.col.addPole(it.x, it.z, 0.15, 5);
      // Lampen am Gehäuse: Gehäusemitte bei lokal (0,4.4,-3.8)
      const hc = V(0, 4.4, -3.8).applyQuaternion(q).add(V(it.x, CURB, it.z));
      const fq = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), it.face);
      const fwd = V(0, 0, 1).applyQuaternion(fq);
      const rp = hc.clone().add(V(0, 0.3, 0)).addScaledVector(fwd, 0.18);
      const gp = hc.clone().add(V(0, -0.3, 0)).addScaledVector(fwd, 0.18);
      reds[it.axis].push(new THREE.Matrix4().compose(rp, fq, s)); greens[it.axis].push(new THREE.Matrix4().compose(gp, fq, s));
    });
    poles.castShadow = true; this.group.add(poles);
    for (const ax of ['X', 'Z']) {
      const ri = new THREE.InstancedMesh(lampG, this.mats['tlRed' + ax], reds[ax].length);
      const gi = new THREE.InstancedMesh(lampG, this.mats['tlGreen' + ax], greens[ax].length);
      reds[ax].forEach((m, k) => ri.setMatrixAt(k, m)); greens[ax].forEach((m, k) => gi.setMatrixAt(k, m));
      this.group.add(ri, gi);
    }
  }
  // Ampelphase: Zyklus 32 s
  lightState(axis) {
    const t = this.trafficPhase % 32;
    if (axis === 'X') return t < 13 ? 'green' : t < 16 ? 'yellow' : 'red';
    return t >= 16 && t < 29 ? 'green' : t >= 29 ? 'yellow' : 'red';
  }

  // ---------------- Bäume ----------------
  buildTrees() {
    const spots = this.treeSpots || [];
    // Straßenbäume
    const r = this.r;
    for (let bi = -N; bi < N; bi++) for (let bj = -N; bj < N; bj++) {
      const d = district(bi, bj); if (d === 'core' || d === 'industrial') continue;
      const R = blockRect(bi, bj);
      for (let t = 26; t < R.maxX - R.minX - 10; t += 28) {
        if (r() < 0.75) spots.push({ x: R.minX + t, z: R.minZ + 1.6, s: 0.7 + r() * 0.3, type: 'tree', street: true });
        if (r() < 0.75) spots.push({ x: R.minX + t, z: R.maxZ - 1.6, s: 0.7 + r() * 0.3, type: 'tree', street: true });
        if (r() < 0.75) spots.push({ x: R.minX + 1.6, z: R.minZ + t, s: 0.7 + r() * 0.3, type: 'tree', street: true });
        if (r() < 0.75) spots.push({ x: R.maxX - 1.6, z: R.minZ + t, s: 0.7 + r() * 0.3, type: 'tree', street: true });
      }
    }
    const groups = { tree: [], palm: [], pine: [] };
    for (const s of spots) groups[s.type].push(s);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    const place = (list, geoms) => {
      for (const [geom, mat] of geoms) {
        const im = new THREE.InstancedMesh(geom, mat, list.length);
        list.forEach((p, i) => {
          q.setFromAxisAngle(V(0, 1, 0), (p.x * 13.1 + p.z * 7.7) % 6.28);
          const y = groundYAt(p.x, p.z);
          m4.compose(V(p.x, y, p.z), q, V(p.s, p.s * (0.9 + ((p.x * 3.3) % 1 + 1) % 1 * 0.3), p.s)); im.setMatrixAt(i, m4);
        });
        im.castShadow = true; im.receiveShadow = true; this.group.add(im);
      }
      for (const p of list) this.col.addPole(p.x, p.z, 0.3 * p.s, 6);
    };
    // Laubbaum
    const trunk = new THREE.CylinderGeometry(0.16, 0.26, 4, 8); trunk.translate(0, 2, 0);
    const b1 = new THREE.CylinderGeometry(0.06, 0.1, 2, 5); b1.rotateZ(0.7); b1.translate(0.6, 3.6, 0);
    const b2 = new THREE.CylinderGeometry(0.06, 0.1, 2, 5); b2.rotateZ(-0.7); b2.rotateY(2); b2.translate(-0.3, 3.6, 0.5);
    const trunkM = mergeGeoms([trunk, b1, b2]);
    const crowns = []; const cr = mulberry32(5);
    for (let k = 0; k < 7; k++) {
      const g = new THREE.IcosahedronGeometry(1.4 + cr() * 0.9, 1);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 0.85 + cr() * 0.3; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.85, p.getZ(i) * f); }
      g.translate((cr() - 0.5) * 2.6, 4.6 + cr() * 1.8, (cr() - 0.5) * 2.6); crowns.push(g);
    }
    const crownM = mergeGeoms(crowns); crownM.computeVertexNormals();
    place(groups.tree, [[trunkM, this.mats.bark], [crownM, this.mats.leaf]]);
    // Palme
    const palmT = [];
    for (let k = 0; k < 8; k++) { const g = new THREE.CylinderGeometry(0.17 - k * 0.008, 0.2 - k * 0.008, 1.2, 8); g.translate(Math.pow(k / 8, 2) * 1.6, 0.6 + k * 1.15, 0); palmT.push(g); }
    const palmTrunk = mergeGeoms(palmT);
    const fronds = [];
    for (let k = 0; k < 9; k++) {
      const g = new THREE.PlaneGeometry(0.9, 4.2, 1, 6);
      const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i) + 2.1; p.setXYZ(i, p.getX(i) * (1 - y / 4.6), -Math.pow(y / 4.2, 2) * 1.6, y); }
      g.rotateY(k / 9 * Math.PI * 2); g.translate(1.6, 9.4, 0); fronds.push(g);
    }
    const frondM = mergeGeoms(fronds); frondM.computeVertexNormals();
    const palmLeaf = this.mats.leaf.clone(); palmLeaf.side = THREE.DoubleSide; palmLeaf.color = new THREE.Color(0xc8d890);
    place(groups.palm, [[palmTrunk, this.mats.bark], [frondM, palmLeaf]]);
    // Nadelbaum
    const pineT = new THREE.CylinderGeometry(0.15, 0.25, 3, 6); pineT.translate(0, 1.5, 0);
    const cones = []; for (let k = 0; k < 4; k++) { const c = new THREE.ConeGeometry(2.4 - k * 0.5, 2.8, 9); c.translate(0, 3 + k * 1.6, 0); cones.push(c); }
    const pineMat = this.mats.leaf.clone(); pineMat.color = new THREE.Color(0x7a9a7a);
    place(groups.pine, [[pineT, this.mats.bark], [mergeGeoms(cones), pineMat]]);
  }

  // ---------------- Laufzeit ----------------
  update(dt, nightFactor) {
    this.trafficPhase += dt;
    for (const e of this.emissiveMats) e.m.emissiveIntensity = e.day + (e.night - e.day) * nightFactor;
    if (this.poolMat) { this.poolMat.opacity = Math.max(0, nightFactor - 0.25) * 0.5; this.lightPools.visible = this.poolMat.opacity > 0.01; }
    for (const ax of ['X', 'Z']) {
      const s = this.lightState(ax);
      this.mats['tlRed' + ax].emissiveIntensity = s === 'red' ? 4 : s === 'yellow' ? 2 : 0;
      this.mats['tlRed' + ax].emissive.setHex(s === 'yellow' ? 0xffa000 : 0xff1a00);
      this.mats['tlGreen' + ax].emissiveIntensity = s === 'green' ? 4 : 0;
    }
    const blink = Math.sin(performance.now() * 0.004) > 0.3 ? 4 : 0.2;
    for (const m of this.blinkers) m.emissiveIntensity = blink;
    for (const f of this.animated) f(dt);
    if (this.water) { const n = this.water.material.normalMap; n.offset.x += dt * 0.004; n.offset.y += dt * 0.002; }
    if (this.foam) { this.foam.position.x = WATER_X - 45 + Math.sin(performance.now() * 0.0006) * 3; this.foam.material.opacity = 0.25 + Math.sin(performance.now() * 0.0012) * 0.12; }
  }
}

function groundYAt(x, z) {
  // dupliziert aus layout (um Zirkelimport zu vermeiden ist es dort exportiert)
  return gyImport(x, z);
}
import { groundY as gyImport } from './layout.js';

export function mergeGeoms(list) {
  const pos = [], nor = [], uv = [];
  for (let g of list) {
    if (g.index) g = g.toNonIndexed();
    const p = g.attributes.position.array, n = g.attributes.normal.array, u = g.attributes.uv ? g.attributes.uv.array : null;
    for (let i = 0; i < p.length; i++) { pos.push(p[i]); nor.push(n[i]); }
    for (let i = 0; i < p.length / 3; i++) uv.push(u ? u[i * 2] : 0, u ? u[i * 2 + 1] : 0);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}
