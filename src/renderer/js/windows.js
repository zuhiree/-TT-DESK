// Desktop window manager: drag, resize (8 edges, optional aspect lock), minimize, maximize, focus order.
import { icon } from './icons.js';
import { t } from './i18n.js';
import { emit } from './store.js';

const BAR = 38;
let zTop = 10;
let nextId = 1;

export class DWindow {
  constructor(wm, opts) {
    this.wm = wm;
    this.id = opts.id || `w${nextId++}`;
    this.opts = opts;
    this.title = opts.title || '';
    this.iconHtml = opts.iconHtml || '';
    this.minimized = false;
    this.maximized = false;
    this.fullscreen = false;
    this.aspect = opts.aspect || null; // body width / height
    this.onClose = opts.onClose || (() => {});
    this.onKey = opts.onKey || null;
    this.kind = opts.kind || 'panel';
    this.pkg = opts.pkg || null;
    this.build();
  }

  build() {
    const el = document.createElement('div');
    el.className = 'dwin opening ' + (this.opts.className || '');
    el.innerHTML = `
      <div class="dwin-bar">
        <div class="dwin-icon">${this.iconHtml}</div>
        <div class="dwin-title"></div>
        <div class="dwin-tools"></div>
        <div class="dwin-ctrls">
          <button class="wbtn" data-a="min" title="${t('minimize')}">${icon('minimize', 16)}</button>
          <button class="wbtn" data-a="max" title="${t('maximize')}">${icon('maximize', 14)}</button>
          <button class="wbtn wbtn-close" data-a="close" title="${t('close')}">${icon('close', 16)}</button>
        </div>
      </div>
      <div class="dwin-body"></div>
      ${['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'].map((d) => `<div class="rs rs-${d}" data-d="${d}"></div>`).join('')}`;
    this.el = el;
    if (this.pkg) el.dataset.pkg = this.pkg;
    this.bar = el.querySelector('.dwin-bar');
    this.body = el.querySelector('.dwin-body');
    this.tools = el.querySelector('.dwin-tools');
    this.setTitle(this.title);
    if (this.opts.content) this.body.appendChild(this.opts.content);
    el.addEventListener('animationend', () => el.classList.remove('opening'), { once: true });
    el.addEventListener('pointerdown', () => this.wm.focus(this), true);
    this.bar.addEventListener('pointerdown', (e) => this.startDrag(e));
    this.bar.addEventListener('dblclick', (e) => {
      if (!e.target.closest('button')) this.wm.toggleMaximize(this);
    });
    el.querySelector('[data-a=min]').onclick = () => this.wm.minimize(this);
    el.querySelector('[data-a=max]').onclick = () => this.wm.toggleMaximize(this);
    el.querySelector('[data-a=close]').onclick = () => this.wm.close(this);
    el.querySelectorAll('.rs').forEach((h) => h.addEventListener('pointerdown', (e) => this.startResize(e, h.dataset.d)));
  }

  setTitle(title) {
    this.title = title;
    this.el.querySelector('.dwin-title').textContent = title;
    emit('windows-changed');
  }

  setIcon(html) {
    this.iconHtml = html;
    this.el.querySelector('.dwin-icon').innerHTML = html;
    emit('windows-changed');
  }

  addTool(html, title, onClick, cls = '') {
    const b = document.createElement('button');
    b.className = 'wbtn wtool ' + cls;
    b.title = title;
    b.innerHTML = html;
    b.onclick = (e) => {
      e.stopPropagation();
      onClick(e, b);
    };
    this.tools.appendChild(b);
    return b;
  }

  setRect(x, y, w, h) {
    this.x = Math.round(x);
    this.y = Math.round(y);
    this.w = Math.round(w);
    this.h = Math.round(h);
    Object.assign(this.el.style, { left: this.x + 'px', top: this.y + 'px', width: this.w + 'px', height: this.h + 'px' });
  }

  bodySize() {
    return { w: this.w, h: this.h - BAR };
  }

  // Resize so that the body has the given size, keeping the window inside the desktop
  setBodySize(bw, bh, { keepCenter = false } = {}) {
    const area = this.wm.area();
    let w = bw;
    let h = bh + BAR;
    const maxW = area.w - 16;
    const maxH = area.h - 16;
    if (w > maxW || h > maxH) {
      const s = Math.min(maxW / w, (maxH - BAR) / (h - BAR));
      w = Math.round(w * s);
      h = Math.round((h - BAR) * s) + BAR;
    }
    let x = this.x;
    let y = this.y;
    if (keepCenter) {
      x = this.x + (this.w - w) / 2;
      y = this.y + (this.h - h) / 2;
    }
    x = Math.max(4, Math.min(x, area.w - w - 4));
    y = Math.max(4, Math.min(y, area.h - h - 4));
    this.setRect(x, y, w, h);
  }

  startDrag(e) {
    if (e.button !== 0 || e.target.closest('button') || this.fullscreen) return;
    e.preventDefault();
    const sx = e.clientX;
    const sy = e.clientY;
    let ox = this.x;
    let oy = this.y;
    if (this.maximized) {
      // un-maximize under the cursor
      const prev = this.prevRect;
      this.wm.toggleMaximize(this);
      ox = Math.max(0, sx - this.wm.area().left - prev.w / 2);
      oy = 0;
      this.setRect(ox, oy, prev.w, prev.h);
    }
    const area = this.wm.area();
    this.el.classList.add('dragging');
    const move = (ev) => {
      const nx = Math.max(-this.w + 80, Math.min(area.w - 80, ox + ev.clientX - sx));
      const ny = Math.max(0, Math.min(area.h - BAR, oy + ev.clientY - sy));
      this.setRect(nx, ny, this.w, this.h);
    };
    const up = () => {
      this.el.classList.remove('dragging');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }

  startResize(e, dir) {
    if (e.button !== 0 || this.maximized || this.fullscreen) return;
    e.preventDefault();
    e.stopPropagation();
    const sx = e.clientX;
    const sy = e.clientY;
    const r0 = { x: this.x, y: this.y, w: this.w, h: this.h };
    const minW = this.opts.minW || 260;
    const minH = this.opts.minH || 200;
    this.el.classList.add('resizing');
    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      let { x, y, w, h } = r0;
      if (dir.includes('e')) w = r0.w + dx;
      if (dir.includes('s')) h = r0.h + dy;
      if (dir.includes('w')) w = r0.w - dx;
      if (dir.includes('n')) h = r0.h - dy;
      w = Math.max(minW, w);
      h = Math.max(minH, h);
      if (this.aspect) {
        // keep body aspect ratio; the dominant drag direction decides
        if (dir === 'n' || dir === 's' || (dir.length === 2 && Math.abs(dy) > Math.abs(dx))) w = Math.round((h - BAR) * this.aspect);
        else h = Math.round(w / this.aspect) + BAR;
      }
      if (dir.includes('w')) x = r0.x + r0.w - w;
      if (dir.includes('n')) y = r0.y + r0.h - h;
      this.setRect(x, Math.max(0, y), w, h);
    };
    const up = () => {
      this.el.classList.remove('resizing');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  }
}

export class WindowManager {
  constructor(layer) {
    this.layer = layer;
    this.windows = [];
    this.focused = null;
    window.addEventListener('resize', () => {
      for (const w of this.windows) if (w.maximized) this.fillArea(w);
    });
  }

  area() {
    const r = this.layer.getBoundingClientRect();
    return { left: r.left, top: r.top, w: r.width, h: r.height };
  }

  create(opts) {
    const w = new DWindow(this, opts);
    const area = this.area();
    const bw = opts.width || 480;
    const bh = (opts.height || 640) + BAR;
    const pos = this.placement(Math.min(bw, area.w - 16), Math.min(bh, area.h - 16));
    w.setRect(opts.x ?? pos.x, opts.y ?? pos.y, bw, bh);
    if (bw > area.w - 16 || bh > area.h - 16) w.setBodySize(bw, bh - BAR);
    this.layer.appendChild(w.el);
    this.windows.push(w);
    this.focus(w);
    emit('windows-changed');
    return w;
  }

  // Finds a spot for a new window that overlaps the visible windows as little as possible
  placement(bw, bh) {
    const area = this.area();
    const visible = this.windows.filter((x) => !x.minimized && !x.maximized && !x.closed);
    const cx = (area.w - bw) / 2;
    const cy = (area.h - bh) / 2;
    let best = { x: Math.max(8, cx), y: Math.max(8, cy), score: Infinity };
    const stepX = Math.max(24, (area.w - bw) / 12);
    const stepY = Math.max(24, (area.h - bh) / 6);
    for (let y = 8; y <= Math.max(8, area.h - bh - 8); y += stepY) {
      for (let x = 8; x <= Math.max(8, area.w - bw - 8); x += stepX) {
        let overlap = 0;
        for (const o of visible) {
          const ox = Math.max(0, Math.min(x + bw, o.x + o.w) - Math.max(x, o.x));
          const oy = Math.max(0, Math.min(y + bh, o.y + o.h) - Math.max(y, o.y));
          overlap += ox * oy;
        }
        const score = overlap + Math.hypot(x - cx, y - cy) * 2;
        if (score < best.score) best = { x, y, score };
      }
    }
    return best;
  }

  focus(w) {
    if (!w) return;
    if (this.focused === w && w.el.style.zIndex == zTop) return;
    w.el.style.zIndex = ++zTop;
    this.windows.forEach((x) => x.el.classList.toggle('focused', x === w));
    this.focused = w;
    if (w.minimized) this.restore(w);
    emit('windows-changed');
    if (w.opts.onFocus) w.opts.onFocus();
  }

  minimize(w) {
    w.minimized = true;
    w.el.classList.add('minimized');
    if (this.focused === w) {
      this.focused = null;
      const visible = this.windows.filter((x) => !x.minimized);
      if (visible.length) this.focus(visible.reduce((a, b) => (+a.el.style.zIndex > +b.el.style.zIndex ? a : b)));
    }
    emit('windows-changed');
  }

  restore(w) {
    w.minimized = false;
    w.el.classList.remove('minimized');
    this.focus(w);
  }

  fillArea(w) {
    const a = this.area();
    w.setRect(0, 0, a.w, a.h);
  }

  toggleMaximize(w) {
    if (w.maximized) {
      w.maximized = false;
      w.el.classList.remove('maximized');
      const p = w.prevRect;
      w.setRect(p.x, p.y, p.w, p.h);
    } else {
      w.prevRect = { x: w.x, y: w.y, w: w.w, h: w.h };
      w.maximized = true;
      w.el.classList.add('maximized');
      this.fillArea(w);
    }
    const b = w.el.querySelector('[data-a=max]');
    b.innerHTML = w.maximized ? icon('restore', 14) : icon('maximize', 14);
    b.title = w.maximized ? t('restore') : t('maximize');
    emit('windows-changed');
  }

  toggleFullscreen(w) {
    w.fullscreen = !w.fullscreen;
    w.el.classList.toggle('fullscreen', w.fullscreen);
    document.body.classList.toggle('has-fullscreen-window', this.windows.some((x) => x.fullscreen));
    this.focus(w);
    return w.fullscreen;
  }

  close(w) {
    if (w.closed) return;
    w.closed = true;
    w.el.classList.add('closing');
    setTimeout(() => w.el.remove(), 140);
    this.windows = this.windows.filter((x) => x !== w);
    if (this.focused === w) {
      this.focused = null;
      const top = this.windows.filter((x) => !x.minimized).sort((a, b) => b.el.style.zIndex - a.el.style.zIndex)[0];
      if (top) this.focus(top);
    }
    if (w.fullscreen) document.body.classList.toggle('has-fullscreen-window', this.windows.some((x) => x.fullscreen));
    try {
      w.onClose();
    } catch (e) {
      console.error(e);
    }
    emit('windows-changed');
  }

  find(pred) {
    return this.windows.find(pred) || null;
  }
}

export const BAR_HEIGHT = BAR;
