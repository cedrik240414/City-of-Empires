// Spielerkonten (lokal auf dem Gerät) und Cheat-Menü (Sportwagen, Unsterblichkeit)
import { G } from './state.js';
import { Vehicle } from './vehicles.js';

const $ = (id) => document.getElementById(id);
const KEY = 'coe_accounts';

function loadAll() { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }
function saveAll(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }

async function hashPw(name, pw) {
  const text = 'coe:' + name.toLowerCase() + ':' + pw;
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch (e) { // Fallback, falls WebCrypto fehlt
    let h = 2166136261; for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return 'f' + (h >>> 0).toString(16);
  }
}

export class Accounts {
  constructor(onLogin) {
    this.onLogin = onLogin; this.user = null;
    const msg = (t, ok) => { $('loginmsg').textContent = t; $('loginmsg').style.color = ok ? '#9cf29a' : '#ff8a7a'; };
    const read = () => ({ name: $('lname').value.trim(), pw: $('lpw').value });
    $('loginform').addEventListener('submit', async (e) => {
      e.preventDefault();
      const { name, pw } = read(); if (!name || !pw) return msg('Bitte Name und Passwort eingeben.');
      const all = loadAll(); const acc = all[name.toLowerCase()];
      if (!acc) return msg('Kein Konto mit diesem Namen. Tippe auf „Neues Konto“.');
      if (acc.hash !== await hashPw(name, pw)) return msg('Falsches Passwort.');
      this.login(acc);
    });
    $('lregister').onclick = async () => {
      const { name, pw } = read();
      if (name.length < 2) return msg('Der Name braucht mindestens 2 Zeichen.');
      if (pw.length < 4) return msg('Das Passwort braucht mindestens 4 Zeichen.');
      const all = loadAll(); if (all[name.toLowerCase()]) return msg('Diesen Namen gibt es schon. Melde dich an.');
      const acc = { name, hash: await hashPw(name, pw), money: 2500, created: Date.now() };
      all[name.toLowerCase()] = acc;
      if (!saveAll(all)) msg('Hinweis: Speichern ist in diesem Browser nicht möglich, das Konto gilt nur für diese Sitzung.');
      this.login(acc);
    };
    $('logout').onclick = () => { this.save(); location.reload(); };
    setInterval(() => this.save(), 10000);
    window.addEventListener('pagehide', () => this.save());
  }
  login(acc) {
    this.user = acc; $('lpw').value = '';
    $('loginbox').style.display = 'none'; $('playbox').style.display = 'flex';
    $('whoami').textContent = acc.name; $('pausewho').textContent = 'Angemeldet als ' + acc.name;
    G.money = acc.money ?? 2500; G.playerName = acc.name;
    this.onLogin?.(acc);
  }
  save() {
    if (!this.user) return;
    const all = loadAll(); const k = this.user.name.toLowerCase(); if (!all[k]) return;
    all[k].money = Math.max(0, Math.round(G.money)); all[k].god = !!G.god; saveAll(all);
  }
}

// ---------- Cheat-Menü ----------
export class CheatMenu {
  constructor(game) {
    this.game = game; this.spawned = null;
    $('cspawn').onclick = () => { this.spawnSports(); this.close(); };
    $('cgod').onclick = () => { this.setGod(!G.god); this.updateUI(); };
    $('cmoney').onclick = () => { G.money += 10000; G.audio?.cash(); G.hud.notify('+$10.000', 2, 'money'); };
    $('cclose').onclick = () => this.close();
  }
  open() {
    if (G.paused || G.shopping) return;
    G.shopping = true; this.isOpen = true; this.updateUI();
    $('cheats').style.display = 'flex'; G.input.unlock(); G.input.keys.clear();
  }
  close() {
    $('cheats').style.display = 'none'; this.isOpen = false; G.shopping = false; G.input.lock();
  }
  updateUI() { $('cgod').textContent = 'Unsterblich: ' + (G.god ? 'AN' : 'AUS'); $('cgod').classList.toggle('on', !!G.god); }
  setGod(on) {
    G.god = on; const c = G.player.char; c.godMode = on; if (on) c.health = 100;
    $('godtag').style.display = on ? 'block' : 'none';
    G.hud.notify(on ? 'Unsterblichkeit AN' : 'Unsterblichkeit AUS', 2);
  }
  spawnSports() {
    const P = G.player; if (P.vehicle) { G.hud.notify('Steig zuerst aus.', 2); return; }
    // alten, leeren Cheat-Wagen entfernen
    const old = this.spawned;
    if (old && !old.driver && G.vehicles.includes(old)) { G.scene.remove(old.model); G.vehicles.splice(G.vehicles.indexOf(old), 1); }
    const yaw = P.camYaw; const p = P.pos;
    const x = p.x + Math.sin(yaw) * 6, z = p.z + Math.cos(yaw) * 6;
    const colors = [0xd01818, 0xf0b000, 0x1040c0, 0x111111, 0xf2f2f2, 0x18a040];
    const v = new Vehicle('sports', x, z, yaw + Math.PI / 2, colors[Math.floor(Math.random() * colors.length)]);
    G.scene.add(v.model); G.vehicles.push(v); v.syncModel(0); this.spawned = v;
    G.hud.notify('Sportwagen bereit – mit F / EIN-AUS einsteigen', 3);
  }
  // jedes Bild: Unsterblichkeit durchsetzen (auch nach Respawn / im Fahrzeug)
  update() {
    if (!G.god || !G.player) return;
    const c = G.player.char; c.godMode = true; if (!c.dead) c.health = Math.max(c.health, 100);
    const v = G.player.vehicle; if (v && !v.destroyed) { v.health = v.maxHealth; if (v.burnT >= 0) v.burnT = -1; }
  }
}
