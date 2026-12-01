// Game controls: map keyboard and mouse to touches (tap spots with turbo, WASD joystick, mouse aim with
// pointer lock, swipes, macros), per-game profiles, and an on-screen editor.
import * as Proto from './protocol.js';
import { keyLabel } from './keycodes.js';
import { dd } from './bridge.js';
import { state } from './store.js';
import { t } from './i18n.js';
import { icon, escapeHtml } from './icons.js';
import { toast, confirmDialog } from './ui/toast.js';

const { DOWN, UP, MOVE } = Proto.ACTION;
const AIM_ID = 40;
const JOY_ID = 41;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let uid = 1;
const newId = () => `c${Date.now().toString(36)}${uid++}`;

export function defaultProfile() {
  return { version: 1, lockKey: 'Backquote', controls: [] };
}

// ---------------------------------------------------------------- ready-made layouts
// Positions are fractions of a landscape game screen; the user drags each control onto the real button.
const tap = (key, x, y) => ({ id: newId(), type: 'tap', key, x, y, turbo: false, rate: 10 });
const swipe = (key, x, y, x2, y2) => ({ id: newId(), type: 'swipe', key, x, y, x2, y2, duration: 120 });
const joy = (x, y, r) => ({ id: newId(), type: 'joystick', x, y, r, keys: { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' } });

export const TEMPLATES = {
  shooter: () => [
    joy(0.16, 0.7, 0.14),
    { id: newId(), type: 'aim', x: 0.66, y: 0.42, r: 0.22, sensitivity: 1 },
    tap('Mouse0', 0.86, 0.6), tap('Mouse2', 0.93, 0.4), tap('Space', 0.93, 0.74), tap('KeyC', 0.86, 0.88),
    tap('KeyZ', 0.94, 0.9), tap('KeyR', 0.76, 0.88), tap('KeyF', 0.62, 0.52), tap('KeyG', 0.7, 0.78),
    tap('Digit1', 0.42, 0.9), tap('Digit2', 0.54, 0.9), tap('Tab', 0.06, 0.92), tap('KeyM', 0.9, 0.08),
  ],
  moba: () => [
    joy(0.15, 0.74, 0.13),
    tap('Space', 0.89, 0.8), tap('KeyQ', 0.73, 0.9), tap('KeyE', 0.76, 0.73), tap('KeyR', 0.83, 0.6),
    tap('KeyF', 0.64, 0.9), tap('KeyB', 0.44, 0.93), tap('KeyP', 0.05, 0.3),
  ],
  racing: () => [
    tap('KeyA', 0.08, 0.78), tap('KeyD', 0.22, 0.78), tap('KeyW', 0.9, 0.78), tap('KeyS', 0.77, 0.85),
    tap('Space', 0.9, 0.55), tap('ShiftLeft', 0.78, 0.62),
  ],
  runner: () => [
    swipe('ArrowLeft', 0.5, 0.6, 0.3, 0.6), swipe('ArrowRight', 0.5, 0.6, 0.7, 0.6),
    swipe('ArrowUp', 0.5, 0.65, 0.5, 0.4), swipe('ArrowDown', 0.5, 0.4, 0.5, 0.65), tap('Space', 0.5, 0.5),
  ],
};

export function suggestTemplate(pkg = '', name = '') {
  const k = `${pkg} ${name}`.toLowerCase();
  if (/pubg|bgmi|krafton|callofduty|activision|freefire|garena|codm|fortnite|apex|valorant|standoff|shooter|sniper|battlegrounds|farlight|bloodstrike/.test(k)) return 'shooter';
  if (/mobilelegends|moonton|honorofkings|sgame|wildrift|arena|moba|vainglory|onmyoji/.test(k)) return 'moba';
  if (/asphalt|racing|nfs|needforspeed|carx|drift|realracing|rally|motor|kart/.test(k)) return 'racing';
  if (/subway|templerun|runner|surfers|run/.test(k)) return 'runner';
  return null;
}

export class GameController {
  constructor(view) {
    this.view = view;
    this.active = false;
    this.editing = false;
    this.profile = null;
    this.profileKey = null;
    this.held = new Map(); // control id -> state
    this.joyKeys = new Set();
    this.joy = null; // { down, cur }
    this.aim = null; // { down, cur, idle }
    this.hints = document.createElement('div');
    this.hints.className = 'game-hints';
    view.overlay.appendChild(this.hints);
    this.onLockChange = () => {
      const locked = document.pointerLockElement === this.view.el;
      this.view.el.classList.toggle('mouse-locked', locked);
      if (!locked) this.releaseAim();
    };
    document.addEventListener('pointerlockchange', this.onLockChange);
  }

  // ---------------------------------------------------------------- profile
  async resolveProfileKey() {
    if (this.view.pkg) return this.view.pkg;
    try {
      const fg = await dd.invoke('device:foreground', this.view.serial);
      if (fg) return fg;
    } catch {
      /* ignore */
    }
    return `screen:${this.view.serial}`;
  }

  async loadProfile() {
    this.profileKey = await this.resolveProfileKey();
    const p = state.profiles[this.profileKey];
    this.profile = p ? JSON.parse(JSON.stringify(p)) : defaultProfile();
  }

  async saveProfile() {
    state.profiles = await dd.invoke('profiles:set', this.profileKey, this.profile);
    const name = this.view.pkg ? this.view.name : this.profileKey;
    toast(t('profileSaved', name), 'ok');
  }

  async toggle(force) {
    const on = force ?? !this.active;
    if (on && !this.profile) await this.loadProfile();
    if (on && !this.profile.controls.length) {
      await this.openEditor();
      return;
    }
    this.active = on;
    if (!on) {
      this.releaseAll();
      if (document.pointerLockElement === this.view.el) document.exitPointerLock();
    }
    this.view.el.classList.toggle('game-on', on);
    this.renderHints();
    if (this.view.win.gameBtn) this.view.win.gameBtn.classList.toggle('on', on);
    toast(on ? t('gameOn') : t('gameOff'));
    if (on && this.profile.controls.some((c) => c.type === 'aim')) toast(t('aimHint', keyLabel(this.profile.lockKey)));
  }

  // ---------------------------------------------------------------- geometry
  layout() {
    const vr = this.view.videoRect();
    const er = this.view.el.getBoundingClientRect();
    const box = { left: vr.left - er.left, top: vr.top - er.top, width: vr.width, height: vr.height };
    for (const layer of [this.hints, this.editorLayer]) {
      if (!layer) continue;
      Object.assign(layer.style, { left: box.left + 'px', top: box.top + 'px', width: box.width + 'px', height: box.height + 'px' });
    }
  }

  px(nx, ny) {
    return { x: nx * this.view.videoW, y: ny * this.view.videoH };
  }

  touchN(action, id, nx, ny) {
    const p = this.px(nx, ny);
    this.view.touch(action, id, p.x, p.y);
  }

  pointerIdFor(c) {
    const i = this.profile.controls.indexOf(c);
    return 20 + (i < 0 ? 0 : i % 18);
  }

  // ---------------------------------------------------------------- input routing
  onKey(e, down) {
    if (this.editing) return this.editorKey(e, down);
    if (!this.active || !this.profile) return false;
    if (e.ctrlKey || e.metaKey) return false;
    return this.trigger(e.code, down, e.repeat);
  }

  onPointer(e, down) {
    if (this.editing) return false;
    if (!this.active || document.pointerLockElement !== this.view.el) return false;
    this.trigger('Mouse' + e.button, down, false);
    return true;
  }

  onWheel(e) {
    if (!this.active || this.editing) return false;
    const code = e.deltaY < 0 ? 'WheelUp' : 'WheelDown';
    if (!this.profile.controls.some((c) => c.key === code)) return false;
    this.trigger(code, true, false);
    setTimeout(() => this.trigger(code, false, false), 40);
    return true;
  }

  onMouseMove(e) {
    if (!this.active || this.editing || document.pointerLockElement !== this.view.el) return false;
    const aim = this.profile.controls.find((c) => c.type === 'aim');
    if (!aim) return true;
    const vr = this.view.videoRect();
    const sens = aim.sensitivity || 1;
    const dx = (e.movementX * sens) / vr.width;
    const dy = (e.movementY * sens) / vr.height;
    if (!dx && !dy) return true;
    if (!this.aim || !this.aim.down) {
      this.aim = { down: true, cur: { x: aim.x, y: aim.y } };
      this.touchN(DOWN, AIM_ID, aim.x, aim.y);
    }
    const cur = this.aim.cur;
    cur.x += dx;
    cur.y += dy;
    const rx = (aim.r * this.view.videoH) / this.view.videoW;
    const ry = aim.r;
    const out = Math.abs(cur.x - aim.x) > rx || Math.abs(cur.y - aim.y) > ry || cur.x <= 0.01 || cur.x >= 0.99 || cur.y <= 0.01 || cur.y >= 0.99;
    if (out) {
      // lift and re-center so the camera keeps turning
      this.touchN(UP, AIM_ID, Math.min(0.99, Math.max(0.01, cur.x)), Math.min(0.99, Math.max(0.01, cur.y)));
      this.aim.cur = { x: aim.x, y: aim.y };
      this.touchN(DOWN, AIM_ID, aim.x, aim.y);
    } else {
      this.touchN(MOVE, AIM_ID, cur.x, cur.y);
    }
    clearTimeout(this.aimIdle);
    this.aimIdle = setTimeout(() => this.releaseAim(), 280);
    return true;
  }

  releaseAim() {
    clearTimeout(this.aimIdle);
    if (this.aim && this.aim.down) {
      this.touchN(UP, AIM_ID, this.aim.cur.x, this.aim.cur.y);
      this.aim.down = false;
    }
  }

  trigger(code, down, repeat) {
    const p = this.profile;
    if (code === p.lockKey && p.controls.some((c) => c.type === 'aim')) {
      if (down && !repeat) {
        if (document.pointerLockElement === this.view.el) document.exitPointerLock();
        else this.view.el.requestPointerLock();
      }
      return true;
    }
    let used = false;
    for (const c of p.controls) {
      if (c.type === 'joystick') {
        const dirs = c.keys || {};
        if ([dirs.up, dirs.down, dirs.left, dirs.right].includes(code)) {
          used = true;
          if (down) this.joyKeys.add(code);
          else this.joyKeys.delete(code);
          this.updateJoystick(c);
        }
        continue;
      }
      if (c.key !== code) continue;
      used = true;
      if (repeat) continue;
      if (c.type === 'tap') this.tap(c, down);
      else if (c.type === 'swipe' && down) this.swipe(c);
      else if (c.type === 'macro' && down) this.macro(c);
    }
    return used;
  }

  tap(c, down) {
    const id = this.pointerIdFor(c);
    if (c.turbo) {
      if (down && !this.held.has(c.id)) {
        const period = 1000 / Math.max(1, Math.min(30, c.rate || 10));
        const fire = () => {
          this.touchN(DOWN, id, c.x, c.y);
          setTimeout(() => this.touchN(UP, id, c.x, c.y), Math.min(40, period / 2));
        };
        fire();
        this.held.set(c.id, setInterval(fire, period));
      } else if (!down && this.held.has(c.id)) {
        clearInterval(this.held.get(c.id));
        this.held.delete(c.id);
      }
      return;
    }
    if (down && !this.held.has(c.id)) {
      this.held.set(c.id, true);
      this.touchN(DOWN, id, c.x, c.y);
    } else if (!down && this.held.has(c.id)) {
      this.held.delete(c.id);
      this.touchN(UP, id, c.x, c.y);
    }
  }

  async swipe(c) {
    const id = this.pointerIdFor(c);
    const steps = 8;
    const dur = Math.max(30, c.duration || 200);
    this.touchN(DOWN, id, c.x, c.y);
    for (let i = 1; i <= steps; i++) {
      await sleep(dur / steps);
      this.touchN(MOVE, id, c.x + ((c.x2 - c.x) * i) / steps, c.y + ((c.y2 - c.y) * i) / steps);
    }
    this.touchN(UP, id, c.x2, c.y2);
  }

  async macro(c) {
    if (this.held.has(c.id)) return;
    this.held.set(c.id, true);
    const id = this.pointerIdFor(c);
    for (const s of c.steps || []) {
      this.touchN(DOWN, id, s.x, s.y);
      await sleep(Math.max(20, c.hold || 50));
      this.touchN(UP, id, s.x, s.y);
      await sleep(Math.max(0, c.delay || 120));
    }
    this.held.delete(c.id);
  }

  async updateJoystick(c) {
    const k = c.keys || {};
    let vx = (this.joyKeys.has(k.right) ? 1 : 0) - (this.joyKeys.has(k.left) ? 1 : 0);
    let vy = (this.joyKeys.has(k.down) ? 1 : 0) - (this.joyKeys.has(k.up) ? 1 : 0);
    if (!this.joy) this.joy = { down: false, cur: { x: c.x, y: c.y } };
    if (!vx && !vy) {
      if (this.joy.down) {
        this.touchN(UP, JOY_ID, this.joy.cur.x, this.joy.cur.y);
        this.joy.down = false;
      }
      return;
    }
    const len = Math.hypot(vx, vy);
    vx /= len;
    vy /= len;
    const rx = (c.r * this.view.videoH) / this.view.videoW;
    const target = { x: c.x + vx * rx, y: c.y + vy * c.r };
    if (!this.joy.down) {
      this.joy.down = true;
      this.joy.cur = { x: c.x, y: c.y };
      this.touchN(DOWN, JOY_ID, c.x, c.y);
    }
    // glide to the target in a few steps (some games ignore instant jumps)
    const from = { ...this.joy.cur };
    const token = (this.joyToken = (this.joyToken || 0) + 1);
    for (let i = 1; i <= 3; i++) {
      await sleep(8);
      if (token !== this.joyToken || !this.joy.down) return;
      this.joy.cur = { x: from.x + ((target.x - from.x) * i) / 3, y: from.y + ((target.y - from.y) * i) / 3 };
      this.touchN(MOVE, JOY_ID, this.joy.cur.x, this.joy.cur.y);
    }
  }

  releaseAll() {
    if (!this.profile) return;
    for (const [cid, v] of this.held) {
      const c = this.profile.controls.find((x) => x.id === cid);
      if (typeof v !== 'boolean') clearInterval(v);
      if (c && c.type === 'tap') this.touchN(UP, this.pointerIdFor(c), c.x, c.y);
    }
    this.held.clear();
    this.joyKeys.clear();
    if (this.joy && this.joy.down) {
      this.touchN(UP, JOY_ID, this.joy.cur.x, this.joy.cur.y);
      this.joy.down = false;
    }
    this.releaseAim();
  }

  // ---------------------------------------------------------------- hints overlay
  renderHints() {
    this.layout();
    const show = this.active && !this.editing && state.settings.gameHints !== false && this.profile;
    this.hints.innerHTML = '';
    this.hints.style.display = show ? '' : 'none';
    if (!show) return;
    for (const c of this.profile.controls) {
      const d = document.createElement('div');
      d.className = `ghint ghint-${c.type}`;
      d.style.left = c.x * 100 + '%';
      d.style.top = c.y * 100 + '%';
      if (c.type === 'joystick') {
        d.style.width = d.style.height = `${c.r * 2 * this.view.videoRect().height}px`;
        d.textContent = [c.keys.up, c.keys.left, c.keys.down, c.keys.right].map(keyLabel).join(' ');
      } else if (c.type === 'aim') {
        d.innerHTML = `${icon('crosshair', 14)} ${escapeHtml(keyLabel(this.profile.lockKey))}`;
      } else {
        d.textContent = keyLabel(c.key) + (c.turbo ? ' ⚡' : '');
      }
      this.hints.appendChild(d);
    }
  }

  // ---------------------------------------------------------------- editor
  async openEditor() {
    if (this.editing) return;
    if (!this.profile) await this.loadProfile();
    this.releaseAll();
    if (document.pointerLockElement === this.view.el) document.exitPointerLock();
    this.editing = true;
    this.draft = JSON.parse(JSON.stringify(this.profile));
    this.selected = null;
    this.binding = null;
    this.recording = null;
    const layer = document.createElement('div');
    layer.className = 'game-editor';
    this.editorLayer = layer;
    const bar = document.createElement('div');
    bar.className = 'game-toolbar';
    bar.innerHTML = `
      <button data-add="tap">${icon('tap', 16)}<span>${t('addTap')}</span></button>
      <button data-add="joystick">${icon('joystick', 16)}<span>${t('addJoystick')}</span></button>
      <button data-add="aim">${icon('crosshair', 16)}<span>${t('addAim')}</span></button>
      <button data-add="swipe">${icon('swipe', 16)}<span>${t('addSwipe')}</span></button>
      <button data-add="macro">${icon('macro', 16)}<span>${t('addMacro')}</span></button>
      <span class="gt-sep"></span>
      <button class="gt-layouts">${icon('keyboard', 16)}<span>${t('templates')}</span></button>
      <button class="gt-save">${icon('check', 16)}<span>${t('save')}</span></button>
      <button class="gt-cancel">${icon('close', 16)}<span>${t('cancel')}</span></button>
      <div class="gt-help">${t('editHelp')}</div>`;
    this.toolbar = bar;
    this.view.overlay.appendChild(layer);
    this.view.el.appendChild(bar);
    this.hints.style.display = 'none';
    bar.querySelectorAll('[data-add]').forEach((b) => (b.onclick = () => this.addControl(b.dataset.add)));
    bar.querySelector('.gt-save').onclick = async () => {
      this.profile = this.draft;
      await this.saveProfile();
      this.closeEditor();
      if (this.profile.controls.length && !this.active) this.toggle(true);
      else this.renderHints();
    };
    bar.querySelector('.gt-cancel').onclick = () => this.closeEditor();
    layer.addEventListener('pointerdown', (e) => this.editorPointer(e));
    this.view.el.classList.add('game-editing');
    this.layout();
    this.renderEditor();
    if (this.view.win.editBtn) this.view.win.editBtn.classList.add('on');
    bar.querySelector('.gt-layouts').onclick = () => this.showTemplates();
    if (!this.draft.controls.length) this.showTemplates();
  }

  showTemplates() {
    if (this.chooser) this.chooser.remove();
    const suggested = suggestTemplate(this.view.pkg || this.profileKey, this.view.name);
    const c = document.createElement('div');
    c.className = 'gtemplates';
    const items = [
      ['shooter', 'crosshair', t('tplShooter'), t('tplShooterSub')],
      ['moba', 'joystick', t('tplMoba'), t('tplMobaSub')],
      ['racing', 'gamepad', t('tplRacing'), t('tplRacingSub')],
      ['runner', 'swipe', t('tplRunner'), t('tplRunnerSub')],
      ['empty', 'plus', t('tplEmpty'), ''],
    ];
    c.innerHTML = `<div class="gtpl-card"><div class="gtpl-title">${icon('keyboard', 20)} ${escapeHtml(t('chooseLayout'))}</div><div class="gtpl-grid">${items.map(([k, ic, title, sub]) => `
      <button data-tpl="${k}" class="${k === suggested ? 'suggested' : ''}">${icon(ic, 22)}<b>${escapeHtml(title)}</b><span>${escapeHtml(sub)}</span>${k === suggested ? `<em>${escapeHtml(t('suggested'))}</em>` : ''}</button>`).join('')}</div></div>`;
    c.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      if (e.target === c) close();
    });
    const close = () => {
      c.remove();
      this.chooser = null;
    };
    c.querySelectorAll('[data-tpl]').forEach((b) => (b.onclick = async () => {
      const k = b.dataset.tpl;
      if (k !== 'empty') {
        if (this.draft.controls.length && !(await confirmDialog(t('replaceLayout')))) return;
        this.draft.controls = TEMPLATES[k]();
        this.selected = null;
        this.binding = null;
        this.renderEditor();
      }
      close();
    }));
    this.view.el.appendChild(c);
    this.chooser = c;
  }

  closeEditor() {
    this.editing = false;
    this.binding = null;
    this.recording = null;
    if (this.editorLayer) this.editorLayer.remove();
    if (this.toolbar) this.toolbar.remove();
    if (this.chooser) this.chooser.remove();
    this.chooser = null;
    if (this.props) this.props.remove();
    this.editorLayer = this.toolbar = this.props = null;
    this.view.el.classList.remove('game-editing');
    if (this.view.win.editBtn) this.view.win.editBtn.classList.remove('on');
    this.renderHints();
    this.view.el.focus();
  }

  addControl(type) {
    const n = this.draft.controls.length;
    const base = { id: newId(), type, x: 0.32 + (n % 4) * 0.13, y: 0.3 + (Math.floor(n / 4) % 3) * 0.16 };
    let c;
    if (type === 'tap') c = { ...base, key: null, turbo: false, rate: 10 };
    else if (type === 'joystick') c = { ...base, x: 0.18, y: 0.72, r: 0.12, keys: { up: 'KeyW', left: 'KeyA', down: 'KeyS', right: 'KeyD' } };
    else if (type === 'aim') {
      if (this.draft.controls.some((x) => x.type === 'aim')) return;
      c = { ...base, x: 0.68, y: 0.45, r: 0.2, sensitivity: 1 };
    } else if (type === 'swipe') c = { ...base, x: 0.45, y: 0.6, x2: 0.45, y2: 0.35, key: null, duration: 200 };
    else c = { ...base, key: null, steps: [], delay: 120, hold: 50 };
    this.draft.controls.push(c);
    this.selected = c.id;
    if (type === 'tap' || type === 'swipe' || type === 'macro') this.binding = { id: c.id, field: 'key' };
    if (type === 'macro') this.recording = c.id;
    this.renderEditor();
  }

  editorKey(e, down) {
    if (!down) return true;
    if (this.binding) {
      if (e.code === 'Escape') this.binding = null;
      else this.applyBinding(e.code);
      this.renderEditor();
      return true;
    }
    if (this.recording && e.code === 'Enter') {
      this.recording = null;
      this.renderEditor();
      return true;
    }
    if ((e.code === 'Delete' || e.code === 'Backspace') && this.selected) {
      this.draft.controls = this.draft.controls.filter((c) => c.id !== this.selected);
      this.selected = null;
      this.renderEditor();
      return true;
    }
    return true; // swallow everything while editing
  }

  applyBinding(code) {
    const c = this.draft.controls.find((x) => x.id === this.binding.id);
    if (!c && this.binding.field === 'lockKey') this.draft.lockKey = code;
    else if (c && this.binding.field === 'key') c.key = code;
    else if (c && this.binding.field.startsWith('dir:')) c.keys[this.binding.field.slice(4)] = code;
    this.binding = null;
  }

  editorPointer(e) {
    if (this.binding) {
      e.preventDefault();
      this.applyBinding('Mouse' + e.button);
      this.renderEditor();
      return;
    }
    const lr = this.editorLayer.getBoundingClientRect();
    const nx = (e.clientX - lr.left) / lr.width;
    const ny = (e.clientY - lr.top) / lr.height;
    if (this.recording && e.target === this.editorLayer) {
      const c = this.draft.controls.find((x) => x.id === this.recording);
      if (c) c.steps.push({ x: nx, y: ny });
      this.renderEditor();
      return;
    }
    const w = e.target.closest('[data-cid]');
    if (!w) {
      this.selected = null;
      this.renderEditor();
      return;
    }
    const c = this.draft.controls.find((x) => x.id === w.dataset.cid);
    if (!c) return;
    this.selected = c.id;
    const handle = e.target.dataset.h || 'move';
    const start = { x: e.clientX, y: e.clientY, c: JSON.parse(JSON.stringify(c)) };
    e.preventDefault();
    const move = (ev) => {
      const dx = (ev.clientX - start.x) / lr.width;
      const dy = (ev.clientY - start.y) / lr.height;
      const clamp = (v) => Math.max(0, Math.min(1, v));
      if (handle === 'move') {
        c.x = clamp(start.c.x + dx);
        c.y = clamp(start.c.y + dy);
        if (c.type === 'swipe') {
          c.x2 = clamp(start.c.x2 + dx);
          c.y2 = clamp(start.c.y2 + dy);
        }
      } else if (handle === 'end') {
        c.x2 = clamp(start.c.x2 + dx);
        c.y2 = clamp(start.c.y2 + dy);
      } else if (handle === 'radius') {
        const cx = c.x * lr.width + lr.left;
        const cy = c.y * lr.height + lr.top;
        c.r = Math.max(0.03, Math.min(0.5, Math.hypot(ev.clientX - cx, ev.clientY - cy) / lr.height));
      }
      this.renderEditor(true);
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      this.renderEditor();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    this.renderEditor(true);
  }

  renderEditor(widgetsOnly = false) {
    const layer = this.editorLayer;
    if (!layer) return;
    const lr = layer.getBoundingClientRect();
    layer.innerHTML = '';
    for (const c of this.draft.controls) {
      const sel = c.id === this.selected ? ' sel' : '';
      const d = document.createElement('div');
      d.dataset.cid = c.id;
      d.className = `gctl gctl-${c.type}${sel}`;
      d.style.left = c.x * 100 + '%';
      d.style.top = c.y * 100 + '%';
      if (c.type === 'joystick' || c.type === 'aim') {
        const size = c.r * 2 * lr.height;
        d.style.width = d.style.height = size + 'px';
        d.innerHTML = `<span class="gctl-label">${c.type === 'aim' ? icon('crosshair', 16) : escapeHtml([c.keys.up, c.keys.left, c.keys.down, c.keys.right].map(keyLabel).join(' '))}</span><i class="gctl-radius" data-h="radius"></i>`;
      } else if (c.type === 'swipe') {
        d.innerHTML = `<span class="gctl-label">${escapeHtml(keyLabel(c.key))}</span>`;
        const end = document.createElement('div');
        end.dataset.cid = c.id;
        end.className = `gctl gctl-end${sel}`;
        end.dataset.h = 'end';
        end.style.left = c.x2 * 100 + '%';
        end.style.top = c.y2 * 100 + '%';
        end.textContent = '➜';
        const line = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        line.setAttribute('class', 'gswipe-line');
        line.setAttribute('viewBox', '0 0 100 100');
        line.setAttribute('preserveAspectRatio', 'none');
        line.innerHTML = `<line x1="${c.x * 100}" y1="${c.y * 100}" x2="${c.x2 * 100}" y2="${c.y2 * 100}" />`;
        layer.appendChild(line);
        layer.appendChild(end);
      } else if (c.type === 'macro') {
        d.innerHTML = `<span class="gctl-label">${icon('macro', 14)} ${escapeHtml(keyLabel(c.key))}</span>`;
        (c.steps || []).forEach((s, i) => {
          const dot = document.createElement('div');
          dot.className = 'gstep';
          dot.style.left = s.x * 100 + '%';
          dot.style.top = s.y * 100 + '%';
          dot.textContent = i + 1;
          layer.appendChild(dot);
        });
      } else {
        d.innerHTML = `<span class="gctl-label">${escapeHtml(keyLabel(c.key))}${c.turbo ? ' ⚡' : ''}</span>`;
      }
      layer.appendChild(d);
    }
    if (!widgetsOnly) this.renderProps();
  }

  renderProps() {
    if (this.props) this.props.remove();
    this.props = null;
    const c = this.draft.controls.find((x) => x.id === this.selected);
    if (!c) return;
    const p = document.createElement('div');
    p.className = 'gprop';
    const bindBtn = (field, value, label) => `<label>${label}<button class="gbind${this.binding && this.binding.id === c.id && this.binding.field === field ? ' waiting' : ''}" data-field="${field}">${
      this.binding && this.binding.id === c.id && this.binding.field === field ? t('pressKey') : escapeHtml(keyLabel(value))}</button></label>`;
    let html = '';
    if (c.type === 'joystick') {
      html += ['up', 'left', 'down', 'right'].map((d) => bindBtn('dir:' + d, c.keys[d], { up: '↑', left: '←', down: '↓', right: '→' }[d])).join('');
    } else if (c.type === 'aim') {
      const lockBinding = this.binding && this.binding.field === 'lockKey';
      html += `<label>${t('lockKey')}<button class="gbind${lockBinding ? ' waiting' : ''}" data-field="lockKey">${lockBinding ? t('pressKey') : escapeHtml(keyLabel(this.draft.lockKey))}</button></label>`;
      html += `<label>${t('sensitivity')}<input type="range" min="0.2" max="4" step="0.1" value="${c.sensitivity || 1}" data-num="sensitivity"></label>`;
    } else {
      html += bindBtn('key', c.key, t('key'));
    }
    if (c.type === 'tap') {
      html += `<label class="gcheck"><input type="checkbox" data-bool="turbo" ${c.turbo ? 'checked' : ''}> ${t('turbo')}</label>`;
      if (c.turbo) html += `<label>${t('turboRate')}<input type="number" min="1" max="30" value="${c.rate || 10}" data-num="rate"></label>`;
    }
    if (c.type === 'swipe') html += `<label>${t('duration')}<input type="number" min="30" max="3000" value="${c.duration || 200}" data-num="duration"></label>`;
    if (c.type === 'macro') {
      html += `<label>${t('delay')}<input type="number" min="0" max="5000" value="${c.delay || 120}" data-num="delay"></label>`;
      html += `<div class="gprop-row"><button class="gbtn" data-act="record">${this.recording === c.id ? t('done') : t('recordSteps')}</button><button class="gbtn" data-act="clear">${t('clearSteps')}</button></div>`;
    }
    html += `<div class="gprop-row"><button class="gbtn danger" data-act="delete">${icon('trash', 14)} ${t('delete')}</button></div>`;
    p.innerHTML = html;
    p.querySelectorAll('[data-field]').forEach((b) => (b.onclick = () => {
      this.binding = { id: b.dataset.field === 'lockKey' ? null : c.id, field: b.dataset.field };
      this.renderProps();
    }));
    p.querySelectorAll('[data-num]').forEach((i) => (i.oninput = () => {
      c[i.dataset.num] = parseFloat(i.value);
    }));
    p.querySelectorAll('[data-bool]').forEach((i) => (i.onchange = () => {
      c[i.dataset.bool] = i.checked;
      this.renderEditor();
    }));
    p.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => {
      const a = b.dataset.act;
      if (a === 'delete') {
        this.draft.controls = this.draft.controls.filter((x) => x.id !== c.id);
        this.selected = null;
      } else if (a === 'record') this.recording = this.recording === c.id ? null : c.id;
      else if (a === 'clear') c.steps = [];
      this.renderEditor();
    }));
    p.addEventListener('pointerdown', (e) => e.stopPropagation());
    p.addEventListener('keydown', (e) => e.stopPropagation());
    this.view.el.appendChild(p);
    this.props = p;
  }

  destroy() {
    this.releaseAll();
    document.removeEventListener('pointerlockchange', this.onLockChange);
  }
}
