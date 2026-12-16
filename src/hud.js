// HUD / Benutzeroberfläche
import { G } from './state.js';
import { WEAPONS, WEAPON_ORDER } from './weapons.js';
import { N, P, CITY, RH, BASE, BEACH, WATER_X, blockRect, district, LOCATIONS } from './layout.js';
import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);
const MAP = { minX: -820, maxX: 620, minZ: -560, maxZ: 560, s: 1.2 }; // Pixel pro Meter

export class HUD {
  constructor() {
    this.notes = []; this.mapCanvas = this.buildMap();
    this.mini = $('minimap').getContext('2d'); this.big = $('bigmap').getContext('2d');
    this.dmg = 0; this.lastMoney = G.money; this.shownMoney = G.money;
  }
  buildMap() {
    const W = Math.round((MAP.maxX - MAP.minX) * MAP.s), H = Math.round((MAP.maxZ - MAP.minZ) * MAP.s);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d');
    const X = (v) => (v - MAP.minX) * MAP.s, Z = (v) => (v - MAP.minZ) * MAP.s;
    x.fillStyle = '#5a7048'; x.fillRect(0, 0, W, H);
    // Wasser & Strand
    x.fillStyle = '#d9c99a'; x.fillRect(X(BEACH.x0), 0, W, H);
    x.fillStyle = '#2a5f7a'; x.fillRect(X(445), 0, W, H);
    // Basis
    x.fillStyle = '#7d7356'; x.fillRect(X(BASE.minX), Z(BASE.minZ), (BASE.maxX - BASE.minX) * MAP.s, (BASE.maxZ - BASE.minZ) * MAP.s);
    x.strokeStyle = '#c03030'; x.lineWidth = 2; x.setLineDash([6, 4]); x.strokeRect(X(BASE.minX), Z(BASE.minZ), (BASE.maxX - BASE.minX) * MAP.s, (BASE.maxZ - BASE.minZ) * MAP.s); x.setLineDash([]);
    x.fillStyle = '#3c3c3c'; x.fillRect(X(-752), Z(-220), 34 * MAP.s, 440 * MAP.s);
    // Blöcke
    const col = { core: '#8a8a95', downtown: '#7d7f88', midtown: '#8c8478', residential: '#8a9a72', industrial: '#7a7268', beachfront: '#a69a88', park: '#5f8a4a', park2: '#5f8a4a', plaza: '#a09a90', parking: '#6a6a6a', police: '#5a6a9a', hospital: '#b06a6a', gunshop: '#8c8478' };
    for (let bi = -N; bi < N; bi++) for (let bj = -N; bj < N; bj++) {
      const R = blockRect(bi, bj); x.fillStyle = col[district(bi, bj)] || '#888';
      x.fillRect(X(R.minX), Z(R.minZ), (R.maxX - R.minX) * MAP.s, (R.maxZ - R.minZ) * MAP.s);
    }
    // Straßen
    x.fillStyle = '#2a2a2c';
    for (let i = -N; i <= N; i++) { x.fillRect(X(i * P - RH), Z(-CITY - RH), 2 * RH * MAP.s, (2 * CITY + 2 * RH) * MAP.s); x.fillRect(X(-CITY - RH), Z(i * P - RH), (2 * CITY + 2 * RH) * MAP.s, 2 * RH * MAP.s); }
    x.fillRect(X(BASE.maxX - 20), Z(-RH), (BASE.maxX - 20 - (-CITY - RH)) * -MAP.s, 2 * RH * MAP.s);
    x.fillStyle = '#ddd'; x.font = 'bold 14px Arial'; x.textAlign = 'center';
    x.fillText('MILITÄRBASIS', X((BASE.minX + BASE.maxX) / 2), Z(0));
    x.fillText('STRAND', X(410), Z(-420)); x.fillText('HAFEN', X(0), Z(355)); x.fillText('INNENSTADT', X(0), Z(-5));
    return c;
  }
  toMap(x, z) { return [(x - MAP.minX) * MAP.s, (z - MAP.minZ) * MAP.s]; }

  // ----- Meldungen -----
  notify(text, dur = 3, kind) {
    const el = document.createElement('div'); el.className = 'note' + (kind ? ' ' + kind : ''); el.textContent = text;
    $('notes').appendChild(el); setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 500); }, dur * 1000);
  }
  bigMessage(title, sub, color, dur = 3) {
    const el = $('big'); el.innerHTML = `<div class="t" style="color:${color}">${title}</div><div class="s">${sub}</div>`;
    el.classList.add('show'); clearTimeout(this.bigT); this.bigT = setTimeout(() => el.classList.remove('show'), dur * 1000);
  }
  subtitle(text, dur = 5) { const el = $('subtitle'); el.textContent = text; el.classList.add('show'); clearTimeout(this.subT); this.subT = setTimeout(() => el.classList.remove('show'), dur * 1000); }
  objective(text) { $('objective').textContent = text; $('objective').style.display = text ? 'block' : 'none'; }
  timer(t) { const el = $('timer'); if (t === null) { el.style.display = 'none'; return; } el.style.display = 'block'; const s = Math.max(0, Math.ceil(t)); el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; el.style.color = t < 20 ? '#ff4040' : '#fff'; }
  damageFlash(amount) { this.dmg = Math.min(1, this.dmg + amount / 40); }
  setScope(on) { if (on !== this.scoped) { this.scoped = on; $('scope').style.display = on ? 'block' : 'none'; $('crosshair').style.display = on ? 'none' : ''; } }
  prompt(text) { const el = $('prompt'); if (text !== this.lastPrompt) { el.textContent = text || ''; el.style.display = text ? 'block' : 'none'; this.lastPrompt = text; } }

  // ----- Waffenladen -----
  openShop() {
    G.input.unlock(); G.shopping = true;
    const el = $('shop'); el.style.display = 'flex';
    const list = $('shoplist'); list.innerHTML = '';
    for (const id of WEAPON_ORDER) {
      const w = WEAPONS[id]; if (w.melee) continue;
      const own = G.player.owned.has(id);
      const row = document.createElement('div'); row.className = 'shoprow';
      row.innerHTML = `<div class="sn">${w.name}<div class="sd">${w.thrown ? 'Explosiv · 3 Stück' : `Schaden ${w.damage}${w.pellets > 1 ? '×' + w.pellets : ''} · Magazin ${w.mag} · ${w.auto ? 'Vollautomatisch' : 'Halbautomatisch'}`}</div></div>`;
      const b1 = document.createElement('button'); b1.textContent = own ? 'Besitzt du' : `Kaufen $${w.price}`; b1.disabled = own && !w.thrown;
      if (w.thrown) b1.textContent = `Kaufen $${w.price}`;
      b1.onclick = () => { if (G.missions.buy(id, false)) this.openShop(); };
      const b2 = document.createElement('button'); b2.textContent = `Munition $${w.ammoPrice || w.price}`; b2.disabled = !own || w.thrown;
      b2.onclick = () => { if (G.missions.buy(id, true)) this.openShop(); };
      row.append(b1, b2); list.appendChild(row);
    }
    const armor = document.createElement('div'); armor.className = 'shoprow'; armor.innerHTML = '<div class="sn">Schutzweste<div class="sd">Panzerung 100</div></div>';
    const ba = document.createElement('button'); ba.textContent = 'Kaufen $800'; ba.onclick = () => { if (G.money >= 800) { G.money -= 800; G.player.char.armor = 100; G.audio?.cash(); this.openShop(); } };
    armor.append(ba); list.appendChild(armor);
    $('shopmoney').textContent = '$' + G.money.toLocaleString('de-DE');
  }
  closeShop() { $('shop').style.display = 'none'; G.shopping = false; G.missions.shopOpen = false; G.missions.shopClosedNear = true; G.input.lock(); }

  // ----- Pro Frame -----
  update(dt) {
    const pl = G.player; const c = pl.char;
    // Geld zählt hoch
    this.shownMoney += (G.money - this.shownMoney) * Math.min(1, dt * 6); if (Math.abs(G.money - this.shownMoney) < 1) this.shownMoney = G.money;
    $('money').textContent = '$' + Math.round(this.shownMoney).toLocaleString('de-DE');
    // Uhr
    const m = Math.floor(G.time) % 1440; $('clock').textContent = `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    // Sterne
    let st = ''; const flash = G.police?.flash && Math.floor(G.elapsed * 3) % 2;
    for (let i = 0; i < 5; i++) st += `<span class="${i < G.wanted ? (flash ? 'star dim' : 'star on') : 'star'}">★</span>`;
    if (st !== this.lastStars) { $('stars').innerHTML = st; this.lastStars = st; }
    // Leben / Weste
    $('hp').style.width = clamp(c.health, 0, 100) + '%'; $('hp').style.background = c.health < 25 ? (Math.floor(G.elapsed * 4) % 2 ? '#ff2a2a' : '#8a1010') : '#4cc552';
    $('ar').style.width = clamp(c.armor, 0, 100) + '%';
    // Waffe
    const w = WEAPONS[pl.weaponId];
    let wt = w.name, at = '';
    if (!w.melee) at = w.thrown ? `${pl.ammo[w.id] || 0}` : `${pl.clip[w.id] || 0} / ${pl.ammo[w.id] || 0}`;
    if (c.reloadT >= 0) at = 'Lädt nach …';
    $('wname').textContent = wt; $('wammo').textContent = at;
    // Fahrzeug
    if (pl.vehicle) { $('veh').style.display = 'block'; $('vname').textContent = pl.vehicle.T.name; $('vspeed').textContent = Math.round(Math.abs(pl.vehicle.kind === 'heli' ? Math.hypot(pl.vehicle.vel.x, pl.vehicle.vel.z) : pl.vehicle.speed) * 3.6); $('vhp').style.width = clamp(pl.vehicle.health / pl.vehicle.maxHealth * 100, 0, 100) + '%'; $('valt').textContent = pl.vehicle.kind === 'heli' ? `Höhe ${Math.round(pl.vehicle.pos.y)} m` : `Gang ${pl.vehicle.gear || 1}`; }
    else $('veh').style.display = 'none';
    // Fadenkreuz
    const ch = $('crosshair'); const showX = !pl.vehicle && w && !w.melee && (pl.aiming || G.elapsed - pl.lastShotT < 0.6 || G.input.mouse.right);
    ch.style.opacity = showX || (pl.vehicle && (pl.vehicle.kind === 'tank' || pl.vehicle.military)) ? 1 : 0.0;
    const gap = 4 + (pl.spread || 0) * 600; ch.style.setProperty('--gap', Math.min(40, gap) + 'px');
    // Schaden
    this.dmg = Math.max(0, this.dmg - dt * 1.2); const low = c.health < 30 ? 0.35 + Math.sin(G.elapsed * 4) * 0.1 : 0;
    $('vignette').style.opacity = Math.max(this.dmg, low);
    // Interaktion
    let prompt = '';
    if (!pl.vehicle && !c.dead) { for (const v of G.vehicles) { if (v.destroyed) continue; const d = Math.min(v.pos.distanceTo(c.root.position) - v.radius, v.doorPos().distanceTo(c.root.position)); if (d < 2.5) { prompt = `F – ${v.driver ? 'Fahrzeug kapern' : 'Einsteigen'} (${v.T.name})`; break; } } }
    else if (pl.vehicle) prompt = '';
    this.prompt(prompt);
    this.drawMinimap();
    if (this.bigOpen) this.drawBigMap();
  }
  drawMinimap() {
    const ctx = this.mini; const W = ctx.canvas.width, H = ctx.canvas.height; const pl = G.player; const p = pl.pos;
    const zoom = pl.vehicle ? (pl.vehicle.kind === 'heli' ? 0.6 : 1.0) : 1.6;
    ctx.save(); ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#2a5f7a'; ctx.fillRect(0, 0, W, H);
    ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI + G.camYaw); ctx.scale(zoom, zoom);
    const [mx, mz] = this.toMap(p.x, p.z);
    ctx.drawImage(this.mapCanvas, -mx, -mz);
    // Blips
    const blip = (x, z, color, r = 4, shape) => { const [bx, bz] = this.toMap(x, z); ctx.fillStyle = color; ctx.beginPath(); if (shape === 'sq') ctx.rect(bx - mx - r, bz - mz - r, r * 2, r * 2); else ctx.arc(bx - mx, bz - mz, r / zoom * 1.3, 0, Math.PI * 2); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1 / zoom; ctx.stroke(); };
    const L = LOCATIONS; blip(L.hospital.x, L.hospital.z, '#ff5050', 5); blip(L.police.x, L.police.z, '#5080ff', 5); blip(L.gunshop.x, L.gunshop.z, '#40ff70', 5);
    if (G.missions) {
      if (!G.missions.active) for (const { m } of G.missions.markers) if (!G.missions.done.has(m.id)) blip(m.giver.x, m.giver.z, '#ffd23a', 6);
      if (G.missions.blip) blip(G.missions.blip.x, G.missions.blip.z, '#ffd23a', 7);
    }
    const flash = Math.floor(G.elapsed * 4) % 2;
    for (const n of G.npcs.list) { if (n.char.dead) continue; if (n.role === 'police' || (n.role === 'soldier' && (G.wanted >= 4 || n.hostile)) || (n.role === 'gang' && n.hostile)) { if (n.pos.distanceTo(p) < 180) blip(n.pos.x, n.pos.z, n.role === 'gang' ? '#ff4040' : flash ? '#ff3030' : '#3060ff', 3); } }
    for (const v of G.vehicles) if ((v.siren || v.heliAI) && !v.destroyed) blip(v.pos.x, v.pos.z, flash ? '#ff3030' : '#3060ff', 4);
    ctx.restore();
    // Spielerpfeil
    ctx.save(); ctx.translate(W / 2, H / 2);
    const yaw = pl.vehicle ? pl.vehicle.yaw : pl.char.yaw; ctx.rotate(-(yaw - G.camYaw));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(0, 3); ctx.lineTo(-6, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // Rand / Nordpfeil
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI + G.camYaw); ctx.fillStyle = '#fff'; ctx.font = 'bold 13px Arial'; ctx.textAlign = 'center'; ctx.fillText('N', 0, -(W / 2 - 14)); ctx.restore();
  }
  toggleBigMap() { this.bigOpen = !this.bigOpen; $('bigmapwrap').style.display = this.bigOpen ? 'flex' : 'none'; }
  drawBigMap() {
    const ctx = this.big; const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.fillStyle = '#2a5f7a'; ctx.fillRect(0, 0, W, H);
    const s = Math.min(W / this.mapCanvas.width, H / this.mapCanvas.height);
    // Karte: Norden (=-z) oben
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.scale(s, s); ctx.translate(-this.mapCanvas.width / 2, -this.mapCanvas.height / 2);
    ctx.drawImage(this.mapCanvas, 0, 0);
    const dot = (x, z, col, r, label) => { const [bx, bz] = this.toMap(x, z); ctx.fillStyle = col; ctx.beginPath(); ctx.arc(bx, bz, r / s, 0, 7); ctx.fill(); ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5 / s; ctx.stroke(); if (label) { ctx.fillStyle = '#fff'; ctx.font = `bold ${12 / s}px Arial`; ctx.textAlign = 'left'; ctx.fillText(label, bx + 8 / s, bz + 4 / s); } };
    const L = LOCATIONS; dot(L.hospital.x, L.hospital.z, '#ff5050', 6, 'Krankenhaus'); dot(L.police.x, L.police.z, '#5080ff', 6, 'Polizei'); dot(L.gunshop.x, L.gunshop.z, '#40ff70', 6, 'Waffenladen');
    if (!G.missions.active) for (const { m } of G.missions.markers) if (!G.missions.done.has(m.id)) dot(m.giver.x, m.giver.z, '#ffd23a', 7, m.title);
    if (G.missions.blip) dot(G.missions.blip.x, G.missions.blip.z, '#ffd23a', 8, 'Ziel');
    const p = G.player.pos; dot(p.x, p.z, '#ffffff', 7, 'Du');
    ctx.restore();
  }
  updateOverlayVisibility(playing) { $('hud').style.display = playing ? 'block' : 'none'; }
}
