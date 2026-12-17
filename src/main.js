// City of Empires – Hauptprogramm
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { G } from './state.js';
import { World } from './world.js';
import { Effects } from './effects.js';
import { Audio } from './audio.js';
import { Input } from './input.js';
import { Player } from './player.js';
import { NPCManager } from './npc.js';
import { Traffic } from './traffic.js';
import { Police } from './police.js';
import { Pickups } from './pickups.js';
import { Missions } from './missions.js';
import { HUD } from './hud.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { Accounts, CheatMenu } from './account.js';
import { Combat } from './combat.js';
import { Vehicle, Tank, Heli, buildJet, vehicleMaterials } from './vehicles.js';
import { setMaxAnisotropy } from './textures.js';
import { clamp, lerp, smoothstep, pick, rand, mulberry32 } from './util.js';
import { groundY, LOCATIONS } from './layout.js';

const QUALITY = {
  low:    { pr: 0.75, shadow: 0,    bloom: false, smaa: false, ao: false, civs: 16, cars: 12, lamps: 0, fog: 520 },
  medium: { pr: 1.0,  shadow: 1024, bloom: true,  smaa: false, ao: false, civs: 24, cars: 18, lamps: 3, fog: 700 },
  high:   { pr: 1.0,  shadow: 2048, bloom: true,  smaa: true,  ao: false, civs: 32, cars: 22, lamps: 5, fog: 900 },
  ultra:  { pr: 1.5,  shadow: 4096, bloom: true,  smaa: true,  ao: true,  civs: 40, cars: 28, lamps: 6, fog: 1200 },
};
const $ = (id) => document.getElementById(id);

function loadSettings() {
  try { return JSON.parse(localStorage.getItem('coe_settings')) || {}; } catch (e) { return {}; }
}
function saveSettings(s) { try { localStorage.setItem('coe_settings', JSON.stringify(s)); } catch (e) {} }

class Game {
  constructor() {
    this.settings = Object.assign({ quality: isTouchDevice() ? 'medium' : 'high', volume: 0.8, sens: 1, invertY: false, timeScale: 1 }, loadSettings());
    G.quality = this.settings.quality; const Q = QUALITY[G.quality];
    // Renderer
    const r = this.renderer = new THREE.WebGLRenderer({ antialias: !Q.smaa, powerPreference: 'high-performance', stencil: false });
    r.setPixelRatio(Math.min(window.devicePixelRatio, Q.pr)); r.setSize(window.innerWidth, window.innerHeight);
    r.shadowMap.enabled = Q.shadow > 0; r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 0.55;
    r.outputColorSpace = THREE.SRGBColorSpace;
    document.getElementById('app').appendChild(r.domElement);
    setMaxAnisotropy(Math.min(8, r.capabilities.getMaxAnisotropy()));
    G.renderer = r;
    const scene = this.scene = new THREE.Scene(); G.scene = scene;
    const cam = this.camera = new THREE.PerspectiveCamera(65, window.innerWidth / window.innerHeight, 0.08, 6000); G.camera = cam;
    scene.fog = new THREE.Fog(0xa8bccc, 150, Q.fog);
    this.setupSky();
    this.setupLights(Q);
    $('loadtext').textContent = 'Stadt wird gebaut …';
  }

  async build() {
    const step = (t) => new Promise((res) => { $('loadtext').textContent = t; setTimeout(res, 20); });
    await step('Stadt wird gebaut …');
    G.world = new World(this.scene);
    await step('Effekte & Audio …');
    G.effects = new Effects(this.scene); G.audio = new Audio(); G.audio.volume = this.settings.volume; G.combat = Combat;
    G.input = new Input(this.renderer.domElement); G.input.sens = this.settings.sens; G.input.invertY = this.settings.invertY;
    await step('Bewohner ziehen ein …');
    G.player = new Player(this.scene); G.characters.push(G.player.char);
    G.npcs = new NPCManager(); G.npcs.targetCivs = QUALITY[G.quality].civs;
    G.traffic = new Traffic(); G.traffic.target = QUALITY[G.quality].cars;
    G.police = new Police();
    await step('Fahrzeuge werden geparkt …');
    this.spawnStaticVehicles();
    G.pickups = new Pickups();
    G.missions = new Missions();
    G.hud = new HUD();
    await step('Shader werden kompiliert …');
    // Vorab einige Zivilisten
    for (let i = 0; i < 12; i++) G.npcs.spawnCivilian(8, 90);
    for (let i = 0; i < 10; i++) G.traffic.spawnCar(30, 220);
    G.player.updateCamera(0.016);
    this.updateSky(true);
    this.renderer.compile(this.scene, this.camera);
    this.setupPost();
    this.bindUI();
    $('loading').style.display = 'none'; $('start').style.display = 'flex';
    this.clock = new THREE.Timer(); this.clock.connect?.(document);
    this.renderer.setAnimationLoop(() => this.frame());
    window.__game = this; window.__G = G; // Debug-Zugriff
  }

  spawnStaticVehicles() {
    const W = G.world; const add = (v) => { this.scene.add(v.model); G.vehicles.push(v); v.syncModel(0); return v; };
    const types = ['sedan', 'sedan', 'suv', 'sports', 'van', 'taxi', 'suv'];
    for (const s of W.parkedSpots) add(new Vehicle(pick(types), s.x, s.z, s.rot));
    for (const s of W.policeSpots || []) add(new Vehicle('police', s.x, s.z, s.rot));
    const B = W.baseSpots;
    for (const t of B.tanks) add(new Tank(t.x, t.z, -Math.PI / 2));
    for (const j of B.jeeps) add(new Vehicle('jeep', j.x, j.z, -Math.PI / 2));
    add(new Heli(B.heli.x, B.heli.z, Math.PI / 2, true));
    const jet = buildJet(); jet.position.set(B.jet.x, 0, B.jet.z); jet.rotation.y = Math.PI / 2; this.scene.add(jet);
    G.world.col.addBox(B.jet.x - 6, B.jet.z - 2, B.jet.x + 6, B.jet.z + 2, 3);
    if (W.helipads?.[0]) { const h = W.helipads[0]; add(new Heli(h.x, h.z, 0, false, h.y)); }
    // Strandparkplatz
    for (let i = 0; i < 6; i++) add(new Vehicle(pick(['sports', 'suv', 'sedan']), 382, -200 + i * 7, Math.PI / 2));
  }

  setupSky() {
    const sky = this.sky = new Sky(); sky.scale.setScalar(5000); this.scene.add(sky);
    const u = sky.material.uniforms; u.turbidity.value = 5; u.rayleigh.value = 1.4; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    this.sunDir = new THREE.Vector3();
    // Umgebungs-Szene für Reflexionen
    this.envScene = new THREE.Scene(); const sky2 = new Sky(); sky2.scale.setScalar(1000); sky2.material = sky.material; this.envScene.add(sky2);
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: 0x3a3c38 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -5; this.envScene.add(ground); this.envGround = ground;
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    // Sterne
    const sg = new THREE.BufferGeometry(); const pos = []; const rr = mulberry32(7);
    for (let i = 0; i < 3000; i++) { const th = rr() * Math.PI * 2, ph = Math.acos(rr() * 0.95); pos.push(Math.sin(ph) * Math.cos(th) * 4000, Math.cos(ph) * 4000, Math.sin(ph) * Math.sin(th) * 4000); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xffffff, size: 2.2, sizeAttenuation: false, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    this.scene.add(this.stars);
    // Mond
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.MeshBasicMaterial({ color: 0xe8ecf4, fog: false, transparent: true }));
    this.scene.add(this.moon);
    // Wolken
    const c = document.createElement('canvas'); c.width = c.height = 512; const x = c.getContext('2d');
    const r2 = mulberry32(9);
    for (let i = 0; i < 90; i++) { const cx = r2() * 512, cy = r2() * 512, rad = 20 + r2() * 70; for (const dx of [-512, 0, 512]) for (const dy of [-512, 0, 512]) { const g = x.createRadialGradient(cx + dx, cy + dy, 0, cx + dx, cy + dy, rad); g.addColorStop(0, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(cx + dx - rad, cy + dy - rad, rad * 2, rad * 2); } }
    const ct = new THREE.CanvasTexture(c); ct.wrapS = ct.wrapT = THREE.RepeatWrapping; ct.repeat.set(4, 4); ct.colorSpace = THREE.SRGBColorSpace;
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000), new THREE.MeshBasicMaterial({ map: ct, transparent: true, opacity: 0.8, depthWrite: false, fog: false }));
    this.clouds.rotation.x = Math.PI / 2; this.clouds.position.y = 700; this.scene.add(this.clouds);
  }
  setupLights(Q) {
    const hemi = this.hemi = new THREE.HemisphereLight(0xbfd4ff, 0x4a4638, 0.6); this.scene.add(hemi);
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 3);
    sun.castShadow = Q.shadow > 0;
    if (Q.shadow) {
      sun.shadow.mapSize.set(Q.shadow, Q.shadow);
      const s = this.shadowSize = Q.shadow >= 4096 ? 110 : 80;
      const sc = sun.shadow.camera; sc.left = -s; sc.right = s; sc.top = s; sc.bottom = -s; sc.near = 1; sc.far = 900; sc.updateProjectionMatrix();
      sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.04;
    }
    this.scene.add(sun, sun.target);
    // Straßenlaternen-Lichtpool
    this.lampLights = [];
    for (let i = 0; i < Q.lamps; i++) { const l = new THREE.PointLight(0xffc98a, 0, 26, 1.6); this.scene.add(l); this.lampLights.push(l); }
    // Scheinwerfer für das Spielerfahrzeug
    this.head = new THREE.SpotLight(0xfff2dd, 0, 70, 0.55, 0.5, 1.2); this.scene.add(this.head, this.head.target);
    this.sirenLight = new THREE.PointLight(0xff0000, 0, 24, 1.5); this.scene.add(this.sirenLight);
  }
  setupPost() {
    const Q = QUALITY[G.quality]; const r = this.renderer;
    const comp = this.composer = new EffectComposer(r);
    comp.addPass(new RenderPass(this.scene, this.camera));
    if (Q.ao) { const ao = new GTAOPass(this.scene, this.camera, window.innerWidth, window.innerHeight); ao.blendIntensity = 0.8; ao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.5, thickness: 1, scale: 1 }); comp.addPass(ao); }
    if (Q.bloom) { this.bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.3, 0.5, 0.92); comp.addPass(this.bloom); }
    comp.addPass(new OutputPass());
    // Filmisches Color-Grading: S-Kurve, Split-Toning, Vignette, feines Korn
    this.grade = new ShaderPass({
      uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uNight: { value: 0 }, uGrain: { value: Q.smaa ? 0.025 : 0.018 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `
        uniform sampler2D tDiffuse; uniform float uTime, uNight, uGrain; varying vec2 vUv;
        float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(tDiffuse, vUv).rgb;
          float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
          // S-Kurve (Kontrast)
          c = mix(c, c * c * (3.0 - 2.0 * c), 0.28);
          // Sättigung leicht anheben, Schatten kühl, Lichter warm
          c = mix(vec3(l), c, 1.03);
          vec3 shadowT = mix(vec3(0.96, 1.0, 1.06), vec3(0.9, 0.97, 1.12), uNight);
          vec3 highT = vec3(1.025, 1.0, 0.97);
          c *= mix(mix(shadowT, highT, smoothstep(0.15, 0.6, l)), vec3(1.0), smoothstep(0.75, 1.0, l));
          // Vignette
          vec2 d = vUv - 0.5; float v = smoothstep(0.85, 0.25, length(d * vec2(1.25, 1.0)));
          c *= mix(0.72, 1.0, v);
          // Korn
          c += (hash(vUv * 1000.0 + uTime) - 0.5) * uGrain;
          gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
        }`,
    });
    comp.addPass(this.grade);
    if (Q.smaa) comp.addPass(new SMAAPass(window.innerWidth * r.getPixelRatio(), window.innerHeight * r.getPixelRatio()));
    // Größe an das tatsächliche Fenster anpassen (auch wenn kein resize-Event kommt, z. B. iPad/eingebettet)
    this.fitSize = () => {
      const de = document.documentElement;
      const w = Math.max(1, Math.round(de.clientWidth || window.innerWidth)), h = Math.max(1, Math.round(de.clientHeight || window.innerHeight));
      if (w === this._w && h === this._h) return;
      this._w = w; this._h = h;
      this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
      r.setSize(w, h); comp.setSize(w, h);
    };
    window.addEventListener('resize', this.fitSize);
    window.visualViewport?.addEventListener('resize', this.fitSize);
    if (window.ResizeObserver) new ResizeObserver(this.fitSize).observe(document.documentElement);
    this.fitSize();
  }

  updateSky(force) {
    const t = G.time / 1440;
    const ang = (t - 0.25) * Math.PI * 2; // 6:00 Aufgang, 18:00 Untergang
    const elev = Math.sin(ang) * 0.88; const az = ang * 0.9 + 0.6;
    this.sunDir.set(Math.cos(az) * Math.cos(Math.asin(clamp(elev, -1, 1))), clamp(elev, -1, 1), Math.sin(az) * Math.cos(Math.asin(clamp(elev, -1, 1)))).normalize();
    const e = this.sunDir.y;
    const day = smoothstep(-0.08, 0.2, e);
    const golden = 1 - smoothstep(0.02, 0.35, Math.abs(e));
    G.night = 1 - smoothstep(-0.12, 0.1, e); G.light = 0.25 + day * 0.75;
    const u = this.sky.material.uniforms; u.sunPosition.value.copy(this.sunDir); u.rayleigh.value = 1.2 + golden * 1.8; u.turbidity.value = 4 + golden * 6;
    // Sonne / Mond
    const sun = this.sun; const target = G.player ? G.player.pos : new THREE.Vector3();
    const lightDir = e > -0.05 ? this.sunDir.clone() : this.sunDir.clone().negate();
    if (lightDir.y < 0.15) lightDir.y = 0.15; lightDir.normalize();
    // Schattenkamera auf Texel-Raster einrasten (kein Flimmern)
    const ss = this.shadowSize || 80; const texel = (ss * 2) / (sun.shadow.mapSize.x || 2048);
    const tx = Math.round(target.x / texel) * texel, tz = Math.round(target.z / texel) * texel;
    sun.target.position.set(tx, 0, tz); sun.position.set(tx, 0, tz).addScaledVector(lightDir, 400);
    const sunCol = new THREE.Color(0xffffff).lerp(new THREE.Color(0xffa060), golden);
    sun.color.copy(e > -0.05 ? sunCol : new THREE.Color(0x8aa4ff));
    sun.intensity = e > -0.05 ? 0.15 + day * 4.2 : 0.22;
    this.hemi.intensity = 0.6 - day * 0.38;
    this.hemi.color.copy(new THREE.Color(0x4a5a80).lerp(new THREE.Color(0xbfd4ff), day));
    this.hemi.groundColor.copy(new THREE.Color(0x1e1c1a).lerp(new THREE.Color(0x4a4638), day));
    const fogCol = new THREE.Color(0x161a26).lerp(new THREE.Color(0x9fb3c6), day).lerp(new THREE.Color(0xe0a070), golden * 0.5 * day);
    this.scene.fog.color.copy(fogCol);
    this.renderer.toneMappingExposure = lerp(1.0, 0.62, day);
    this.stars.material.opacity = G.night * G.night * G.night * 0.35; this.stars.position.copy(this.camera.position);
    this.moon.position.copy(this.camera.position).addScaledVector(this.sunDir.clone().negate(), 3800); this.moon.material.opacity = G.night;
    this.clouds.material.opacity = 0.25 + day * 0.55; this.clouds.material.color.copy(new THREE.Color(0x202530).lerp(new THREE.Color(0xffffff), day).lerp(new THREE.Color(0xffb080), golden * 0.6));
    this.clouds.position.x = this.camera.position.x; this.clouds.position.z = this.camera.position.z;
    this.clouds.material.map.offset.x += 0.00002; this.clouds.material.map.offset.y += 0.00001;
    if (this.grade) { this.grade.uniforms.uNight.value = G.night; this.grade.uniforms.uTime.value = (this.grade.uniforms.uTime.value + 0.37) % 100; }
    if (this.bloom) { const nn = Math.sqrt(G.night); this.bloom.strength = lerp(0.12, 0.55, nn); this.bloom.threshold = lerp(7, 0.75, nn); this.bloom.radius = lerp(0.2, 0.45, nn); }
    // Reflexionsumgebung gelegentlich neu berechnen
    if (force || Math.abs(G.time - (this.lastEnvT ?? -999)) > 15) {
      this.lastEnvT = G.time;
      this.envGround.material.color.copy(new THREE.Color(0x0a0a0a).lerp(new THREE.Color(0x5a5850), day));
      if (this.envRT) this.envRT.dispose();
      this.envRT = this.pmrem.fromScene(this.envScene, 0.02);
      this.scene.environment = this.envRT.texture;
      this.scene.environmentIntensity = 0.05 + day * 0.07;
      for (const gm of G.world?.glassMats || []) { gm.envMap = this.envRT.texture; gm.envMapIntensity = 0.12 + day * 0.55; gm.needsUpdate = gm.userData.envSet !== true; gm.userData.envSet = true; }
    }
  }

  updateLamps(dt) {
    this.lampT = (this.lampT || 0) - dt;
    const on = G.night > 0.3;
    if (this.lampT <= 0) {
      this.lampT = 0.3;
      if (on && this.lampLights.length) {
        const cp = this.camera.position;
        const near = G.world.lamps.map((p) => [p, p.distanceToSquared(cp)]).sort((a, b) => a[1] - b[1]).slice(0, this.lampLights.length);
        near.forEach(([p], i) => this.lampLights[i].position.copy(p).add(new THREE.Vector3(0, -0.4, 0)));
      }
    }
    for (const l of this.lampLights) l.intensity = on ? 60 * G.night : 0;
    // Scheinwerfer
    const v = G.player.vehicle;
    if (v && v.kind === 'car' && G.night > 0.2) {
      this.head.intensity = 400 * G.night; this.head.position.copy(v.pos).addScaledVector(v.forward, v.halfLen).setY(v.pos.y + 0.8);
      this.head.target.position.copy(v.pos).addScaledVector(v.forward, 30).setY(v.pos.y - 1);
    } else this.head.intensity = 0;
    // Sirenenlicht (nächster Streifenwagen)
    let best = null, bd = 80;
    for (const c of G.vehicles) if (c.siren && !c.destroyed) { const d = c.pos.distanceTo(this.camera.position); if (d < bd) { bd = d; best = c; } }
    if (best) { this.sirenLight.position.copy(best.pos).setY(best.pos.y + 2); this.sirenLight.color.setHex(Math.sin(G.elapsed * 8) > 0 ? 0x2050ff : 0xff1010); this.sirenLight.intensity = 30 + 60 * G.night; }
    else this.sirenLight.intensity = 0;
    // Scheinwerfer-Material aller Autos (gemeinsam genutzt)
    const VM = vehicleMaterials(); VM.head.emissiveIntensity = 0.3 + G.night * 6; VM.taxiSign.emissiveIntensity = 0.2 + G.night * 2;
  }

  bindUI() {
    this.accounts = new Accounts();
    this.cheats = new CheatMenu(this);
    if (isTouchDevice()) {
      // Tablet / Handy: kein Pointer-Lock, stattdessen Touch-Steuerung
      const tc = this.touch = new TouchControls(G.input);
      const go = () => { G.audio.init(); G.paused = false; $('pause').style.display = 'none'; G.hud.updateOverlayVisibility(true); tc.show(true); };
      tc.onMenu = () => this.cheats.open();
      tc.onPause = () => { this.accounts.save(); G.paused = true; tc.show(false); $('pause').style.display = 'flex'; this.syncSettingsUI(); };
      $('play').onclick = () => { $('start').style.display = 'none'; go(); };
      $('resume').onclick = go;
      document.body.classList.add('touchmode'); $('touchnote').style.display = 'block';
    } else {
      const lock = () => { G.audio.init(); G.input.lock(); };
      $('play').onclick = () => { $('start').style.display = 'none'; lock(); };
      $('resume').onclick = () => { $('pause').style.display = 'none'; lock(); };
    }
    G.input.onLockChange = (locked) => {
      if (locked) { G.paused = false; $('pause').style.display = 'none'; G.hud.updateOverlayVisibility(true); }
      else if (!G.shopping && $('start').style.display === 'none') { this.accounts?.save(); G.paused = true; $('pause').style.display = 'flex'; this.syncSettingsUI(); }
    };
    $('shopclose').onclick = () => G.hud.closeShop();
    // Einstellungen
    $('q').onchange = (e) => { this.settings.quality = e.target.value; saveSettings(this.settings); $('qnote').style.display = 'block'; };
    $('vol').oninput = (e) => { this.settings.volume = +e.target.value; G.audio.setVolume(this.settings.volume); saveSettings(this.settings); };
    $('sens').oninput = (e) => { this.settings.sens = +e.target.value; G.input.sens = this.settings.sens; saveSettings(this.settings); };
    $('inv').onchange = (e) => { this.settings.invertY = e.target.checked; G.input.invertY = e.target.checked; saveSettings(this.settings); };
    $('ts').onchange = (e) => { this.settings.timeScale = +e.target.value; saveSettings(this.settings); };
    $('reload').onclick = () => location.reload();
    $('settime').onclick = () => { G.time = (Math.floor(G.time / 60) * 60 + 180) % 1440; this.updateSky(true); };
  }
  syncSettingsUI() { $('q').value = this.settings.quality; $('vol').value = this.settings.volume; $('sens').value = this.settings.sens; $('inv').checked = this.settings.invertY; $('ts').value = this.settings.timeScale; }

  frame() {
    this.clock.update(); let dt = Math.min(0.05, this.clock.getDelta());
    const I = G.input;
    this.fitSize?.();
    if (this.touch) this.touch.root.style.visibility = G.shopping ? 'hidden' : 'visible';
    if (!G.paused && !G.shopping) {
      G.elapsed += dt;
      G.time = (G.time + dt * this.settings.timeScale) % 1440;
      if (I.hit('KeyM')) G.hud.toggleBigMap();
      if (I.hit('KeyK')) this.cheats.open();
      this.cheats.update();
      G.player.update(dt);
      G.npcs.update(dt);
      G.traffic.update(dt);
      G.police.update(dt);
      for (const v of G.vehicles) { if (v.pursuit || v.ai || v.driver || Math.abs(v.speed) > 0.05 || v.burnT >= 0 || v.kind === 'heli' || v.vel.lengthSq() > 0.01) v.update(dt); }
      // Fahrzeug-Fahrzeug-Kollisionen
      this.vehicleCollisions();
      G.pickups.update(dt);
      G.missions.update(dt);
      G.world.update(dt, G.night || 0);
      G.effects.update(dt, G.light ?? 1);
      if (!G.freeCam) G.player.updateCamera(dt);
      this.updateSky(false);
      this.updateLamps(dt);
      G.audio.update(dt);
      G.hud.update(dt);
      // Rauch aus Schornsteinen
      if (G.world.smokeStacks && Math.random() < dt * 6) G.effects.smoke(pick(G.world.smokeStacks).clone(), 0x9a9a9a, 2.5);
    } else if (G.player && !G.freeCam) { G.player.updateCamera(0); }
    I.endFrame();
    if (this.composer) this.composer.render(); else this.renderer.render(this.scene, this.camera);
    this.fpsT = (this.fpsT || 0) + dt; this.frames = (this.frames || 0) + 1;
    if (this.fpsT > 1) { $('fps').textContent = this.frames + ' FPS'; this.fpsT = 0; this.frames = 0; }
  }

  vehicleCollisions() {
    const vs = G.vehicles;
    for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j]; if (a.removed || b.removed) continue;
      if (Math.abs(a.pos.y - b.pos.y) > 2.5) continue;
      const d0 = a.pos.distanceTo(b.pos); if (d0 > a.halfLen + b.halfLen + 1) continue;
      let hit = false;
      for (const ca of a.circles()) for (const cb of b.circles()) {
        const dx = cb.x - ca.x, dz = cb.z - ca.z; const d = Math.hypot(dx, dz); const r = a.radius + b.radius;
        if (d < r && d > 1e-4 && !hit) {
          hit = true; const nx = dx / d, nz = dz / d; const pen = r - d;
          const ma = a.kind === 'tank' ? 20 : 1, mb = b.kind === 'tank' ? 20 : 1; const tot = ma + mb;
          a.pos.x -= nx * pen * mb / tot; a.pos.z -= nz * pen * mb / tot; b.pos.x += nx * pen * ma / tot; b.pos.z += nz * pen * ma / tot;
          const rv = (b.vel.x - a.vel.x) * nx + (b.vel.z - a.vel.z) * nz;
          if (rv < 0) {
            const jimp = -(1.3) * rv / (1 / ma + 1 / mb);
            a.vel.x -= jimp * nx / ma; a.vel.z -= jimp * nz / ma; b.vel.x += jimp * nx / mb; b.vel.z += jimp * nz / mb;
            const imp = -rv;
            if (imp > 4) {
              a.damage(imp * imp * 0.6 * (mb > 1 ? 4 : 1), b.driver); b.damage(imp * imp * 0.6 * (ma > 1 ? 4 : 1), a.driver);
              G.audio.crash(a.pos.clone().lerp(b.pos, 0.5), imp); G.effects.sparks(a.pos.clone().lerp(b.pos, 0.5).setY(a.pos.y + 0.6), 8);
              if (a === G.player.vehicle || b === G.player.vehicle) { G.cameraShake = Math.min(1, imp / 25); const other = a === G.player.vehicle ? b : a; if (other.driver && other.driver !== G.player.char) { G.police.crime('vehicleDamage', other.pos); if (other.ai) other.ai.panic = 5; } }
              a.angVel += (Math.random() - 0.5) * imp * 0.04; b.angVel += (Math.random() - 0.5) * imp * 0.04;
            }
          }
        }
      }
    }
  }
}

const game = new Game();
game.build().catch((e) => { console.error(e); $('loadtext').textContent = 'Fehler: ' + e.message; });
