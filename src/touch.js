// Touch-Steuerung für Tablets und Handys: Joystick, Umsehen per Wischen, Aktionstasten
import { G } from './state.js';

export function isTouchDevice() {
  return ('ontouchstart' in window || navigator.maxTouchPoints > 0) && !window.matchMedia('(pointer: fine)').matches;
}

const CSS = `
#touch{position:fixed;inset:0;z-index:20;pointer-events:none;user-select:none;-webkit-user-select:none;touch-action:none}
#touch .tb{position:absolute;pointer-events:auto;width:64px;height:64px;border-radius:50%;background:rgba(15,18,22,.45);border:2px solid rgba(255,255,255,.35);color:#fff;font:600 12px/1.1 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;text-align:center;-webkit-tap-highlight-color:transparent;backdrop-filter:blur(3px)}
#touch .tb.on{background:rgba(255,255,255,.4);border-color:#fff}
#touch .tb.big{width:86px;height:86px;font-size:14px;background:rgba(170,30,30,.5)}
#touch .tb.sm{width:50px;height:50px;font-size:11px;border-radius:14px}
#tstick{position:absolute;left:0;bottom:0;width:45%;height:62%;pointer-events:auto}
#tbase{position:absolute;width:130px;height:130px;margin:-65px 0 0 -65px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(15,18,22,.3);display:none}
#tknob{position:absolute;left:50%;top:50%;width:56px;height:56px;margin:-28px 0 0 -28px;border-radius:50%;background:rgba(255,255,255,.55)}
#tlook{position:absolute;right:0;top:0;width:100%;height:100%;pointer-events:auto}
`;

export class TouchControls {
  constructor(input) {
    this.I = input; input.touchMode = true; input.stick = { x: 0, y: 0 };
    const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
    const root = this.root = document.createElement('div'); root.id = 'touch'; root.style.display = 'none';
    root.innerHTML = '<div id="tlook"></div><div id="tstick"><div id="tbase"><div id="tknob"></div></div></div>';
    document.body.appendChild(root);
    this.look(); this.stick();
    const B = (label, css, cls, down, up) => {
      const b = document.createElement('div'); b.className = 'tb ' + (cls || ''); b.textContent = label; Object.assign(b.style, css); root.appendChild(b);
      b.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); b.classList.add('on'); down(b); }, { passive: false });
      const end = (e) => { e.preventDefault(); b.classList.remove('on'); up && up(b); };
      b.addEventListener('touchend', end, { passive: false }); b.addEventListener('touchcancel', end, { passive: false });
      return b;
    };
    const I = this.I;
    const key = (code) => [() => { I.keys.add(code); I.pressed.add(code); }, () => I.keys.delete(code)];
    // Rechts unten: Kampf
    B('FEUER', { right: '24px', bottom: '120px' }, 'big', () => { I.mouse.left = true; I.mouse.leftPressed = true; }, () => { I.mouse.left = false; });
    this.aimBtn = B('ZIELEN', { right: '124px', bottom: '160px' }, '', (b) => { I.mouse.right = !I.mouse.right; b.style.borderColor = I.mouse.right ? '#ffd040' : ''; });
    B('SPRUNG', { right: '124px', bottom: '80px' }, '', ...key('Space'));
    B('EIN / AUS', { right: '40px', bottom: '230px' }, '', ...key('KeyF'));
    B('NACH-LADEN', { right: '120px', bottom: '250px' }, 'sm', ...key('KeyR'));
    B('WAFFE', { right: '30px', bottom: '320px' }, 'sm', () => { I.mouse.wheel += 1; });
    B('DUCKEN', { right: '200px', bottom: '60px' }, 'sm', (b) => { if (I.keys.has('KeyC')) I.keys.delete('KeyC'); else I.keys.add('KeyC'); });
    // Oben: Karte, Hupe/Sirene, Pause
    B('KARTE', { right: '24px', top: '200px' }, 'sm', ...key('KeyM'));
    B('HUPE', { right: '84px', top: '200px' }, 'sm', ...key('KeyH'));
    B('SIRENE', { right: '144px', top: '200px' }, 'sm', ...key('KeyN'));
    B('II', { left: '20px', top: '20px' }, 'sm', () => this.onPause && this.onPause());
    B('MENÜ', { left: '80px', top: '20px' }, 'sm', () => this.onMenu && this.onMenu());
  }
  show(v) { this.root.style.display = v ? 'block' : 'none'; if (!v) this.release(); }
  release() { const I = this.I; I.keys.clear(); I.mouse.left = false; I.stick.x = I.stick.y = 0; }

  stick() {
    const area = this.root.querySelector('#tstick'), base = this.root.querySelector('#tbase'), knob = this.root.querySelector('#tknob');
    let id = null, cx = 0, cy = 0; const R = 60; const I = this.I;
    area.addEventListener('touchstart', (e) => {
      e.preventDefault(); if (id !== null) return; const t = e.changedTouches[0]; id = t.identifier; cx = t.clientX; cy = t.clientY;
      const rc = area.getBoundingClientRect(); base.style.display = 'block'; base.style.left = (cx - rc.left) + 'px'; base.style.top = (cy - rc.top) + 'px'; knob.style.transform = '';
    }, { passive: false });
    area.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === id) {
        let dx = t.clientX - cx, dy = t.clientY - cy; const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; }
        knob.style.transform = `translate(${dx}px,${dy}px)`;
        I.stick.x = dx / R; I.stick.y = -dy / R;
        const m = Math.hypot(I.stick.x, I.stick.y);
        if (m > 0.97) I.keys.add('ShiftLeft'); else I.keys.delete('ShiftLeft');
        if (m < 0.45) I.keys.add('AltLeft'); else I.keys.delete('AltLeft');
      }
    }, { passive: false });
    const end = (e) => {
      for (const t of e.changedTouches) if (t.identifier === id) { id = null; base.style.display = 'none'; I.stick.x = I.stick.y = 0; I.keys.delete('ShiftLeft'); I.keys.delete('AltLeft'); }
    };
    area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
  }

  look() {
    const area = this.root.querySelector('#tlook'); const I = this.I; const last = new Map();
    area.addEventListener('touchstart', (e) => { e.preventDefault(); for (const t of e.changedTouches) last.set(t.identifier, [t.clientX, t.clientY]); }, { passive: false });
    area.addEventListener('touchmove', (e) => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const p = last.get(t.identifier); if (!p) continue;
        I.mouse.dx += (t.clientX - p[0]) * 1.6; I.mouse.dy += (t.clientY - p[1]) * 1.6; last.set(t.identifier, [t.clientX, t.clientY]);
      }
    }, { passive: false });
    const end = (e) => { for (const t of e.changedTouches) last.delete(t.identifier); };
    area.addEventListener('touchend', end); area.addEventListener('touchcancel', end);
  }
}
