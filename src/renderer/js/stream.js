// A live Android screen inside a desktop window: H.264/H.265 decoding (WebCodecs), mouse/keyboard/touch
// injection, clipboard sync, file drops, flex-display resizing and game controls.
import * as Proto from './protocol.js';
import { androidKeycode, KEYCODE } from './keycodes.js';
import { dd, isDemo } from './bridge.js';
import { state } from './store.js';
import { t } from './i18n.js';
import { toast } from './ui/toast.js';
import { GameController } from './game.js';

const isMac = () => dd.platform === 'darwin';

export class StreamView {
  constructor({ id, serial, mode, pkg, name, win, isTv }) {
    this.id = id;
    this.serial = serial;
    this.mode = mode; // 'app' | 'mirror' | 'blank'
    this.pkg = pkg;
    this.name = name;
    this.win = win;
    this.isTv = !!isTv;
    this.videoW = 0;
    this.videoH = 0;
    this.decoder = null;
    this.codecName = 'h264';
    this.codecStr = '';
    this.pendingConfig = null;
    this.needKey = true;
    this.clipSeq = 1n;
    this.parser = new Proto.DeviceMessageParser();
    this.keysDown = new Set();
    this.mouseDown = false;
    this.lastHover = 0;
    this.sentSize = null;
    this.displayId = null;
    this.closed = false;
    this.ready = false;
    this.build();
    this.game = new GameController(this);
  }

  build() {
    const el = document.createElement('div');
    el.className = 'stream';
    el.tabIndex = 0;
    el.innerHTML = `
      <canvas class="stream-canvas"></canvas>
      <div class="stream-overlay"></div>
      <div class="stream-loading"><div class="spinner"></div><div class="stream-loading-text"></div></div>
      <div class="stream-drop">${t('dropHere')}</div>`;
    this.el = el;
    this.canvas = el.querySelector('canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false, desynchronized: true });
    this.overlay = el.querySelector('.stream-overlay');
    this.loadingText = el.querySelector('.stream-loading-text');
    this.loadingText.textContent = t('starting', this.name);
    this.bindInput();
    this.ro = new ResizeObserver(() => this.onResize());
    this.ro.observe(el);
  }

  // ------------------------------------------------------------------ session events
  handleEvent(evt) {
    switch (evt.type) {
      case 'video-codec':
        this.codecName = evt.codec;
        break;
      case 'video-session':
        this.setVideoSize(evt.width, evt.height, evt.clientResized);
        break;
      case 'video-packet':
        this.videoPacket(evt);
        break;
      case 'control-data':
        for (const m of this.parser.push(new Uint8Array(evt.data))) {
          if (m.type === 'clipboard' && m.text) dd.invoke('clipboard:write', m.text).catch(() => {});
        }
        break;
      case 'display':
        this.displayId = evt.id;
        break;
      case 'demo-start':
        this.startDemo();
        break;
      default:
        break;
    }
  }

  setVideoSize(w, h, clientResized) {
    const changed = w !== this.videoW || h !== this.videoH;
    this.videoW = w;
    this.videoH = h;
    if (changed && this.mode === 'mirror') {
      // keep the window's aspect ratio in sync with the device orientation
      this.win.aspect = w / h;
      const cur = this.win.bodySize();
      const area = this.win.wm.area();
      let bh = Math.min(cur.h, area.h * 0.86);
      if (this.win.maximized) return this.game.layout();
      let bw = bh * (w / h);
      if (bw > area.w * 0.9) {
        bw = area.w * 0.9;
        bh = bw / (w / h);
      }
      this.win.setBodySize(bw, bh, { keepCenter: true });
    }
    if (clientResized) this.sentSize = { w, h };
    this.game.layout();
  }

  ensureDecoder(config) {
    const codec = this.codecName === 'h265' ? Proto.h265CodecString(config) : Proto.h264CodecString(config);
    if (this.decoder && this.decoder.state === 'configured' && codec === this.codecStr) return;
    if (this.decoder) {
      try {
        this.decoder.close();
      } catch {
        /* ignore */
      }
    }
    this.codecStr = codec;
    this.decoder = new VideoDecoder({
      output: (frame) => this.drawFrame(frame),
      error: (e) => {
        console.warn('decoder error', e);
        this.decoder = null;
        this.needKey = true;
        this.send(Proto.simple(Proto.MSG.RESET_VIDEO));
      },
    });
    this.decoder.configure({ codec, optimizeForLatency: true, hardwareAcceleration: 'no-preference' });
  }

  videoPacket({ config, key, pts, data }) {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    if (config) {
      this.pendingConfig = bytes;
      try {
        this.ensureDecoder(bytes);
      } catch (e) {
        console.warn(e);
      }
      this.needKey = true;
      return;
    }
    if (!this.decoder || this.decoder.state !== 'configured') return;
    if (this.needKey && !key) return;
    let buf = bytes;
    if (this.pendingConfig) {
      buf = new Uint8Array(this.pendingConfig.length + bytes.length);
      buf.set(this.pendingConfig, 0);
      buf.set(bytes, this.pendingConfig.length);
      this.pendingConfig = null;
    }
    this.needKey = false;
    try {
      this.decoder.decode(new EncodedVideoChunk({ type: key ? 'key' : 'delta', timestamp: pts, data: buf }));
    } catch (e) {
      console.warn(e);
      this.needKey = true;
    }
  }

  // frames per second shown in this window (Performance Center, T06): counted once a second
  countFrame() {
    const now = performance.now();
    if (!this.fpsAt) this.fpsAt = now;
    this.fpsCount = (this.fpsCount || 0) + 1;
    if (now - this.fpsAt >= 1000) {
      this.fpsNow = Math.round((this.fpsCount * 1000) / (now - this.fpsAt));
      this.fpsCount = 0;
      this.fpsAt = now;
    }
  }

  drawFrame(frame) {
    this.countFrame(); // frames received from the phone
    try {
      const w = frame.displayWidth;
      const h = frame.displayHeight;
      if (this.canvas.width !== w || this.canvas.height !== h) {
        this.canvas.width = w;
        this.canvas.height = h;
        this.game.layout();
      }
      this.ctx.drawImage(frame, 0, 0, w, h);
      if (!this.ready) {
        this.ready = true;
        this.el.classList.add('ready');
        // the window may have been resized/maximized while the app was starting: sync the display now
        this.sentSize = null;
        this.onResize();
        // games with saved keyboard controls start with the controls switched on
        const saved = this.pkg && state.profiles[this.pkg];
        if (saved && saved.controls && saved.controls.length && !this.game.active) this.game.toggle(true);
      }
    } finally {
      frame.close();
    }
  }

  // ------------------------------------------------------------------ control
  send(bytes) {
    if (this.closed) return;
    dd.control(this.id, bytes);
  }

  touch(action, pointerId, px, py, buttons = 0, actionButton = 0, pressure = 1) {
    if (!this.videoW) return;
    this.send(Proto.injectTouch(action, pointerId, px, py, this.videoW, this.videoH, action === Proto.ACTION.UP ? 0 : pressure, actionButton, buttons));
  }

  key(keycode, meta = 0) {
    this.send(Proto.injectKeycode(0, keycode, 0, meta));
    this.send(Proto.injectKeycode(1, keycode, 0, meta));
  }

  back() {
    this.send(Proto.backOrScreenOn(0));
    this.send(Proto.backOrScreenOn(1));
  }

  async pasteFromComputer() {
    const text = await dd.invoke('clipboard:read').catch(() => '');
    if (text) this.send(Proto.setClipboard(this.clipSeq++, text, true));
  }

  // Displayed video rectangle inside the element (canvas uses object-fit: contain)
  videoRect() {
    const r = this.el.getBoundingClientRect();
    if (!this.videoW || !this.videoH) return { left: r.left, top: r.top, width: r.width, height: r.height, scale: 1 };
    const scale = Math.min(r.width / this.videoW, r.height / this.videoH);
    const width = this.videoW * scale;
    const height = this.videoH * scale;
    return { left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2, width, height, scale };
  }

  toVideo(clientX, clientY) {
    const vr = this.videoRect();
    const x = (clientX - vr.left) / vr.scale;
    const y = (clientY - vr.top) / vr.scale;
    return { x: Math.max(0, Math.min(this.videoW - 1, x)), y: Math.max(0, Math.min(this.videoH - 1, y)), inside: x >= 0 && y >= 0 && x < this.videoW && y < this.videoH };
  }

  // ------------------------------------------------------------------ input
  bindInput() {
    const el = this.el;
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      el.focus({ preventScroll: true });
      if (e.target.closest('.game-editor, .game-toolbar, .gprop, .gtemplates')) return;
      if (this.game.onPointer(e, true)) return;
      const p = this.toVideo(e.clientX, e.clientY);
      if (e.button === 0) {
        if (!p.inside) return;
        this.mouseDown = true;
        el.setPointerCapture(e.pointerId);
        this.touch(Proto.ACTION.DOWN, Proto.POINTER_ID_MOUSE, p.x, p.y, Proto.BUTTON.PRIMARY, Proto.BUTTON.PRIMARY);
      } else if (e.button === 2) {
        this.back();
      } else if (e.button === 1) {
        e.preventDefault();
        this.key(KEYCODE.HOME);
      } else if (e.button === 3) {
        this.key(KEYCODE.APP_SWITCH);
      } else if (e.button === 4) {
        this.send(Proto.simple(Proto.MSG.EXPAND_NOTIFICATION_PANEL));
      }
    });
    el.addEventListener('pointermove', (e) => {
      if (this.game.onMouseMove(e)) return;
      if (this.mouseDown) {
        const p = this.toVideo(e.clientX, e.clientY);
        this.touch(Proto.ACTION.MOVE, Proto.POINTER_ID_MOUSE, p.x, p.y, Proto.BUTTON.PRIMARY, 0);
      } else if (e.pointerType === 'mouse' && !this.game.editing) {
        const now = performance.now();
        if (now - this.lastHover < 30) return;
        this.lastHover = now;
        const p = this.toVideo(e.clientX, e.clientY);
        if (p.inside) this.touch(Proto.ACTION.HOVER_MOVE, Proto.POINTER_ID_MOUSE, p.x, p.y, 0, 0);
      }
    });
    const up = (e) => {
      if (this.game.onPointer(e, false)) return;
      if (e.button === 0 && this.mouseDown) {
        this.mouseDown = false;
        const p = this.toVideo(e.clientX, e.clientY);
        this.touch(Proto.ACTION.UP, Proto.POINTER_ID_MOUSE, p.x, p.y, 0, Proto.BUTTON.PRIMARY);
      }
    };
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.game.onWheel(e)) return;
      const p = this.toVideo(e.clientX, e.clientY);
      const unit = e.deltaMode === 1 ? 1 / 3 : e.deltaMode === 2 ? 3 : 1 / 100;
      this.send(Proto.injectScroll(p.x, p.y, this.videoW, this.videoH, -e.deltaX * unit, -e.deltaY * unit, 0));
    }, { passive: false });
    el.addEventListener('keydown', (e) => this.onKey(e, true));
    el.addEventListener('keyup', (e) => this.onKey(e, false));
    el.addEventListener('blur', () => this.releaseKeys());

    // file drops
    el.addEventListener('dragover', (e) => {
      e.preventDefault();
      el.classList.add('dropping');
    });
    el.addEventListener('dragleave', () => el.classList.remove('dropping'));
    el.addEventListener('drop', async (e) => {
      e.preventDefault();
      el.classList.remove('dropping');
      const paths = [...e.dataTransfer.files].map((f) => dd.pathForFile(f)).filter(Boolean);
      if (!paths.length) return;
      try {
        const res = await dd.invoke('files:push', this.serial, paths);
        const pushed = res.filter((r) => r.kind === 'push' && r.ok).length;
        if (pushed) toast(t('filesPushed', pushed));
        for (const r of res.filter((x) => x.kind === 'install')) toast(r.ok ? t('apkInstalled', r.name) : t('installFailed', r.output || r.name), r.ok ? 'ok' : 'error');
      } catch (err) {
        toast(err.message, 'error');
      }
    });
  }

  metaState(e) {
    let m = 0;
    if (e.shiftKey) m |= Proto.META.SHIFT_ON | Proto.META.SHIFT_LEFT_ON;
    if (e.altKey) m |= Proto.META.ALT_ON | Proto.META.ALT_LEFT_ON;
    if (e.ctrlKey || (isMac() && e.metaKey)) m |= Proto.META.CTRL_ON | Proto.META.CTRL_LEFT_ON;
    if (e.getModifierState && e.getModifierState('CapsLock')) m |= Proto.META.CAPS_LOCK_ON;
    return m;
  }

  onKey(e, down) {
    if (e.defaultPrevented) return;
    if (this.game.onKey(e, down)) {
      e.preventDefault();
      return;
    }
    const ctrlLike = e.ctrlKey || (isMac() && e.metaKey);
    // paste from the computer clipboard
    if (down && ctrlLike && e.code === 'KeyV') {
      e.preventDefault();
      this.pasteFromComputer();
      return;
    }
    // printable characters are sent as text (non-ASCII through the clipboard, e.g. Arabic)
    if (down && e.key.length === 1 && !ctrlLike && !e.altKey && !(e.metaKey && !isMac())) {
      e.preventDefault();
      if (this.isTv && e.code === 'Space') {
        this.key(KEYCODE.DPAD_CENTER);
        return;
      }
      if (/^[\x20-\x7e]$/.test(e.key)) this.send(Proto.injectText(e.key));
      else this.send(Proto.setClipboard(this.clipSeq++, e.key, true));
      return;
    }
    if (!down && e.key.length === 1 && !this.keysDown.has(e.code)) return;
    let code = androidKeycode(e.code);
    if (e.code === 'Escape') code = KEYCODE.BACK;
    if (this.isTv && (e.code === 'Enter' || e.code === 'NumpadEnter')) code = KEYCODE.DPAD_CENTER;
    if (!code) return;
    e.preventDefault();
    const meta = this.metaState(e);
    if (down) {
      this.keysDown.add(e.code);
      this.send(Proto.injectKeycode(0, code, e.repeat ? 1 : 0, meta));
    } else if (this.keysDown.has(e.code)) {
      this.keysDown.delete(e.code);
      this.send(Proto.injectKeycode(1, code, 0, meta));
    }
  }

  releaseKeys() {
    for (const c of this.keysDown) {
      const code = c === 'Escape' ? KEYCODE.BACK : androidKeycode(c);
      if (code) this.send(Proto.injectKeycode(1, code, 0, 0));
    }
    this.keysDown.clear();
    this.game.releaseAll();
    if (this.mouseDown) this.mouseDown = false;
  }

  // ------------------------------------------------------------------ flex display
  initialDisplay(settings) {
    const dpr = window.devicePixelRatio || 1;
    const { w, h } = this.win.bodySize();
    const scale = Number(settings.uiScale) || 1;
    const max = Number(settings.appMaxSize) || 1920;
    let dw = Math.round(w * dpr);
    let dh = Math.round(h * dpr);
    const f = Math.min(1, max / Math.max(dw, dh));
    dw = Math.round(dw * f) & ~1;
    dh = Math.round(dh * f) & ~1;
    this.dispScale = f * dpr;
    const dpi = Math.round(160 * dpr * f * scale);
    this.sentSize = { w: dw, h: dh };
    return { width: dw, height: dh, dpi: Math.max(80, Math.min(640, dpi)) };
  }

  onResize() {
    this.game.layout();
    if (this.mode !== 'app' && this.mode !== 'blank') return;
    // while this window is live (TT Live Studio), the phone's picture keeps its size; the window just scales it
    if (this.liveLock) return;
    if (!state.settings.flexDisplay || this.demo) return;
    clearTimeout(this.resizeTimer);
    this.resizeTimer = setTimeout(() => {
      if (this.closed || this.win.minimized || !this.ready) return;
      const r = this.el.getBoundingClientRect();
      if (r.width < 50 || r.height < 50) return;
      const s = this.dispScale || window.devicePixelRatio || 1;
      const w = Math.round(r.width * s) & ~1;
      const h = Math.round(r.height * s) & ~1;
      if (this.sentSize && Math.abs(this.sentSize.w - w) < 4 && Math.abs(this.sentSize.h - h) < 4) return;
      this.sentSize = { w, h };
      this.send(Proto.resizeDisplay(w, h));
    }, 220);
  }

  // ------------------------------------------------------------------ demo mode (no device)
  startDemo() {
    this.demo = true;
    const r = this.el.getBoundingClientRect();
    if (this.mode === 'mirror') {
      const d = state.device || {};
      const dw = d.width || 1080;
      const dh = d.height || 2340;
      const f = 1170 / Math.max(dw, dh);
      this.setVideoSize(Math.round(dw * f), Math.round(dh * f));
    } else {
      this.setVideoSize(Math.max(360, Math.round(r.width)), Math.max(360, Math.round(r.height)));
    }
    this.canvas.width = this.videoW;
    this.canvas.height = this.videoH;
    this.ready = true;
    this.el.classList.add('ready');
    this.ripples = [];
    const draw = () => {
      if (this.closed) return;
      drawDemoScreen(this.ctx, this.videoW, this.videoH, this.name, this.mode, this.ripples);
      this.countFrame();
      this.demoRaf = requestAnimationFrame(draw);
    };
    draw();
    this.send = (bytes) => {
      // demo: keep the last control messages (lets the controller forwarding be checked without a device)
      const log = (window.__ttSent ||= []);
      log.push([this.id, Array.from(bytes)]);
      if (log.length > 2000) log.splice(0, log.length - 2000);
      if (bytes[0] === Proto.MSG.INJECT_TOUCH_EVENT && bytes[1] === Proto.ACTION.DOWN) {
        const dv = new DataView(bytes.buffer, bytes.byteOffset);
        this.ripples.push({ x: dv.getInt32(10), y: dv.getInt32(14), t: performance.now() });
      }
    };
  }

  destroy() {
    this.closed = true;
    this.ro.disconnect();
    cancelAnimationFrame(this.demoRaf);
    this.game.destroy();
    try {
      if (this.decoder) this.decoder.close();
    } catch {
      /* ignore */
    }
  }
}

function drawDemoScreen(ctx, w, h, name, mode, ripples) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#101826');
  g.addColorStop(1, '#1b2b44');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  const u = Math.min(w, h) / 20;
  ctx.fillStyle = '#2b6cf6';
  ctx.fillRect(0, 0, w, u * 2.6);
  ctx.fillStyle = '#fff';
  ctx.font = `600 ${u * 0.9}px system-ui, sans-serif`;
  ctx.fillText(mode === 'mirror' ? 'Demo device' : name, u, u * 1.65);
  for (let i = 0; i < 7; i++) {
    const y = u * 3.4 + i * u * 2.6;
    if (y > h - u) break;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    roundRect(ctx, u * 0.6, y, w - u * 1.2, u * 2.1, u * 0.5);
    ctx.fill();
    ctx.fillStyle = `hsl(${(i * 47) % 360} 70% 60%)`;
    ctx.beginPath();
    ctx.arc(u * 1.8, y + u * 1.05, u * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillRect(u * 3, y + u * 0.6, w * 0.45, u * 0.35);
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(u * 3, y + u * 1.2, w * 0.3, u * 0.3);
  }
  const now = performance.now();
  for (const r of ripples) {
    const age = (now - r.t) / 500;
    if (age > 1) continue;
    ctx.strokeStyle = `rgba(120,200,255,${1 - age})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(r.x, r.y, 10 + age * 50, 0, Math.PI * 2);
    ctx.stroke();
  }
  while (ripples.length && now - ripples[0].t > 600) ripples.shift();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export { isDemo };
