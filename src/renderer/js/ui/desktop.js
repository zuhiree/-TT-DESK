// Desktop: wallpaper, search bar, clock, now-playing widget and desktop shortcuts.
import { state, on, emit, appByPkg } from '../store.js';
import { dd } from '../bridge.js';
import { t } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { renderWallpaper, wallpaperIsDark } from './wallpaper.js';
import { skinWallpaper } from '../theme.js';
import { formatTime, formatDate, clockWidgetStyle, toggleClockPanel } from './clock.js';
import { openApp, openMirror, openWebSearch, mediaAction } from '../controller.js';
import { appContextMenu, togglePin } from './appmenu.js';
import { contextMenu } from './toast.js';

let els = {};

export function initDesktop(root) {
  root.innerHTML = `
    <canvas class="wallpaper"></canvas>
    <div class="desk-icons"></div>
    <div class="desk-widgets">
      <div class="w-search glass-dark">
        <span class="w-search-ico">${icon('search', 18)}</span>
        <input type="text" spellcheck="false" autocomplete="off">
        <div class="w-search-results glass"></div>
      </div>
      <div class="w-clock"><svg viewBox="0 0 200 200" class="clock-svg"></svg><div class="w-digital"><div class="wd-time"></div><div class="wd-date"></div></div></div>
      <div class="w-media glass-dark">
        <div class="w-media-art"></div>
        <div class="w-media-info">
          <div class="w-media-title"></div>
          <div class="w-media-sub"></div>
          <div class="w-media-ctrls">
            <button data-m="prev">${icon('prev', 18)}</button>
            <button data-m="toggle" class="w-media-play">${icon('play', 18)}</button>
            <button data-m="next">${icon('next', 18)}</button>
          </div>
        </div>
      </div>
    </div>
    <div class="desk-windows"></div>`;
  els = {
    root,
    wall: root.querySelector('.wallpaper'),
    icons: root.querySelector('.desk-icons'),
    search: root.querySelector('.w-search'),
    input: root.querySelector('.w-search input'),
    results: root.querySelector('.w-search-results'),
    clock: root.querySelector('.w-clock'),
    media: root.querySelector('.w-media'),
    windows: root.querySelector('.desk-windows'),
  };
  buildClock();
  setInterval(tickClock, 1000);
  tickClock();
  let rz;
  window.addEventListener('resize', () => {
    clearTimeout(rz);
    rz = setTimeout(() => {
      applyWallpaper();
      applyWidgetPositions();
      renderIcons();
    }, 250);
  });
  els.media.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => mediaAction(b.dataset.m)));
  els.media.querySelector('.w-media-art').onclick = () => state.media && openApp(state.media.pkg);
  setupSearch();
  els.root.addEventListener('contextmenu', (e) => {
    if (e.target === els.wall || e.target === els.icons || e.target === els.windows) {
      e.preventDefault();
      contextMenu(e.clientX, e.clientY, [
        { label: t('phoneScreen'), icon: icon('phone', 16), action: () => openMirror() },
        { label: t('arrangeIcons'), icon: icon('grid', 16), action: () => saveSettings({ desktopLayout: {} }) },
        { label: t('resetWidgets'), icon: icon('refresh', 16), action: () => saveSettings({ widgetLayout: {} }) },
        { separator: true },
        { label: t('skinStore'), icon: icon('palette', 16), action: () => import('./skinstore.js').then((m) => m.openSkinStore()) },
        { label: t('supportShort'), icon: icon('coffee', 16), action: () => import('./support.js').then((m) => m.openSupport()) },
        { label: t('settings'), icon: icon('gear', 16), action: () => import('./settings.js').then((m) => m.openSettings('general')) },
      ]);
    }
  });
  on('apps', renderIcons);
  on('app-icon', renderIcons);
  on('settings', () => {
    applyWallpaper();
    applyWidgets();
    renderIcons();
  });
  on('skin-changed', () => {
    applyWidgets();
    applyWallpaper();
  });
  on('taskbar-layout', () => {
    applyWidgetPositions();
    renderIcons();
  });
  on('media', renderMedia);
  on('device-selected', () => {
    renderIcons();
    renderMedia(null);
  });
  applyWallpaper();
  applyWidgets();
  renderMedia(null);
  makeWidgetDraggable(els.search, 'search');
  makeWidgetDraggable(els.clock, 'clock');
  makeWidgetDraggable(els.media, 'media');
  for (const [key, el] of [['search', els.search], ['clock', els.clock], ['media', els.media]]) {
    makeWidgetResizable(el, key);
    el.addEventListener('contextmenu', (e) => {
      if (e.target.closest('input')) return;
      e.preventDefault();
      e.stopPropagation();
      contextMenu(e.clientX, e.clientY, [
        key === 'clock' ? { label: t('clockSettings'), icon: icon('clock', 16), action: () => toggleClockPanel(els.clock) } : null,
        { label: t('widgetResetSize'), icon: icon('resize', 16), action: () => setWidgetScale(key, 1) },
        { label: t('resetWidgets'), icon: icon('refresh', 16), action: () => saveSettings({ widgetLayout: {}, widgetScale: {} }) },
        { label: t('widgetHide'), icon: icon('eyeOff', 16), action: () => saveSettings({ widgets: { ...(state.settings.widgets || {}), [key]: false } }) },
      ]);
    });
  }
  return els.windows;
}

export function applyWallpaper() {
  const s = state.settings;
  // A wallpaper from a skin or wallpaper pack; if its file is missing the default wallpaper is drawn
  // (while a skin is being previewed, its own wallpaper is shown whatever the setting)
  const sw = s.wallpaper === 'skin' || state.skinTrial ? skinWallpaper(state.skinActive) : null;
  if (sw) {
    renderWallpaper(els.wall, 'custom', sw.url);
    document.body.classList.toggle('dark-wall', sw.dark);
    return;
  }
  const name = s.wallpaper === 'skin' ? 'petals' : s.wallpaper;
  renderWallpaper(els.wall, name, name === 'custom' ? `ddicon://wallpaper/current?v=${encodeURIComponent(s.customWallpaper || '')}` : null);
  document.body.classList.toggle('dark-wall', wallpaperIsDark(name));
}

function applyWidgets() {
  const w = state.settings.widgets || {};
  els.search.style.display = w.search === false ? 'none' : '';
  els.clock.style.display = w.clock === false ? 'none' : '';
  els.media.style.display = w.media === false ? 'none' : '';
  els.input.placeholder = t('searchPlaceholder');
  els.clock.classList.toggle('digital', clockWidgetStyle() === 'digital');
  tickClock();
  applyWidgetPositions();
  applyWidgetScale();
}

async function saveSettings(patch) {
  state.settings = await dd.invoke('settings:set', patch);
  emit('settings', state.settings);
}

// ------------------------------------------------------------------ movable widgets
function widgetArea() {
  return els.root.querySelector('.desk-widgets').getBoundingClientRect();
}

function applyWidgetPositions() {
  const layout = state.settings.widgetLayout || {};
  const a = widgetArea();
  for (const [key, el] of [['search', els.search], ['clock', els.clock], ['media', els.media]]) {
    const p = layout[key];
    if (!p) {
      el.classList.remove('floating');
      Object.assign(el.style, { left: '', top: '', right: '', insetInlineStart: '', insetInlineEnd: '' });
      continue;
    }
    el.classList.add('floating');
    const box = el.getBoundingClientRect();
    const w = box.width || el.offsetWidth || 200;
    const h = box.height || el.offsetHeight || 100;
    Object.assign(el.style, {
      insetInlineStart: 'auto', insetInlineEnd: 'auto', right: 'auto',
      left: Math.max(0, Math.min(a.width - w, p.x * a.width)) + 'px',
      top: Math.max(0, Math.min(a.height - h, p.y * a.height)) + 'px',
    });
  }
}

// ------------------------------------------------------------------ widget size
const SCALE_MIN = 0.6;
const SCALE_MAX = 1.8;

function widgetScale(key) {
  const v = (state.settings.widgetScale || {})[key];
  return Number.isFinite(v) ? Math.min(SCALE_MAX, Math.max(SCALE_MIN, v)) : 1;
}

// The widget grows from the corner it is attached to, so it never slides off the screen
function scaleOrigin(key, el) {
  const rtl = document.documentElement.dir === 'rtl';
  const start = rtl ? 'right' : 'left';
  const end = rtl ? 'left' : 'right';
  if (el.classList.contains('floating')) return 'top left';
  return key === 'media' ? `center ${end}` : `top ${start}`;
}

function applyWidgetScale() {
  for (const [key, el] of [['search', els.search], ['clock', els.clock], ['media', els.media]]) {
    const s = widgetScale(key);
    el.style.transformOrigin = scaleOrigin(key, el);
    el.style.transform = s === 1 ? '' : `scale(${s})`;
  }
}

function setWidgetScale(key, s) {
  const all = { ...(state.settings.widgetScale || {}) };
  if (s === 1) delete all[key];
  else all[key] = Math.round(s * 100) / 100;
  saveSettings({ widgetScale: all });
}

function makeWidgetResizable(el, key) {
  const h = document.createElement('div');
  h.className = 'w-resize';
  h.title = t('widgetResize');
  h.innerHTML = icon('resize', 13);
  el.appendChild(h);
  h.addEventListener('dblclick', () => setWidgetScale(key, 1));
  h.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    const rtl = document.documentElement.dir === 'rtl';
    const start = widgetScale(key);
    const base = el.offsetWidth;
    const sx = e.clientX;
    const sy = e.clientY;
    el.classList.add('resizing');
    let cur = start;
    const move = (ev) => {
      // dragging away from the widget makes it bigger, towards it smaller
      const dx = (ev.clientX - sx) * (rtl ? -1 : 1) * (key === 'media' && !el.classList.contains('floating') ? -1 : 1);
      const dy = ev.clientY - sy;
      cur = Math.min(SCALE_MAX, Math.max(SCALE_MIN, start + (dx + dy) / 2 / base));
      el.style.transform = `scale(${cur})`;
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.classList.remove('resizing');
      setWidgetScale(key, cur);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
}

function makeWidgetDraggable(el, key) {
  let dragged = false;
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('input, button, .w-search-results, .w-resize')) return;
    const a = widgetArea();
    const r = el.getBoundingClientRect();
    const sx = e.clientX;
    const sy = e.clientY;
    const ox = r.left - a.left;
    const oy = r.top - a.top;
    let moved = false;
    dragged = false;
    const move = (ev) => {
      const dx = ev.clientX - sx;
      const dy = ev.clientY - sy;
      if (!moved && Math.hypot(dx, dy) < 5) return;
      if (!moved) {
        moved = true;
        el.classList.add('floating', 'dragging');
        Object.assign(el.style, { insetInlineStart: 'auto', insetInlineEnd: 'auto', right: 'auto', transformOrigin: 'top left' });
      }
      el.style.left = Math.max(0, Math.min(a.width - r.width, ox + dx)) + 'px';
      el.style.top = Math.max(0, Math.min(a.height - r.height, oy + dy)) + 'px';
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      el.classList.remove('dragging');
      if (!moved) return;
      dragged = true;
      setTimeout(() => (dragged = false), 0);
      const layout = { ...(state.settings.widgetLayout || {}) };
      layout[key] = { x: parseFloat(el.style.left) / a.width, y: parseFloat(el.style.top) / a.height };
      saveSettings({ widgetLayout: layout });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  // a drag must not also count as a click (e.g. on the album art)
  el.addEventListener('click', (e) => {
    if (dragged) {
      e.stopPropagation();
      e.preventDefault();
    }
  }, true);
}

// ------------------------------------------------------------------ desktop icons (free placement)
const CELL_W = 100;
const CELL_H = 104;
const ORIGIN_X = 18;
const ORIGIN_Y = 140;

function iconArea() {
  const r = els.icons.getBoundingClientRect();
  return { left: r.left, top: r.top, w: r.width, h: r.height };
}

function freeSlot(taken, a) {
  const rtl = document.documentElement.dir === 'rtl';
  const rows = Math.max(1, Math.floor((a.h - ORIGIN_Y - 8) / CELL_H));
  for (let i = 0; i < 400; i++) {
    const col = Math.floor(i / rows);
    const row = i % rows;
    const x = rtl ? a.w - ORIGIN_X - (col + 1) * CELL_W : ORIGIN_X + col * CELL_W;
    const y = ORIGIN_Y + row * CELL_H;
    if (!taken.some((p) => Math.abs(p.x - x) < CELL_W * 0.7 && Math.abs(p.y - y) < CELL_H * 0.7)) return { x, y };
  }
  return { x: ORIGIN_X, y: ORIGIN_Y };
}

function clampPos(x, y, a) {
  return { x: Math.max(0, Math.min(a.w - CELL_W, x)), y: Math.max(0, Math.min(a.h - CELL_H, y)) };
}

export function renderIcons() {
  const list = (state.settings.pinnedDesktop || []).filter((p) => p === '__mirror__' || appByPkg(p));
  els.icons.innerHTML = '';
  if (!state.serial) return;
  const a = iconArea();
  const layout = state.settings.desktopLayout || {};
  const items = list.map((pkg) => ({ pkg, pos: layout[pkg] ? clampPos(layout[pkg].x * a.w, layout[pkg].y * a.h, a) : null }));
  const taken = items.filter((i) => i.pos).map((i) => i.pos);
  for (const it of items) {
    if (!it.pos) {
      it.pos = freeSlot(taken, a);
      taken.push(it.pos);
    }
  }
  for (const { pkg, pos } of items) {
    const app = pkg === '__mirror__' ? { pkg, name: t('phoneScreen') } : appByPkg(pkg);
    const b = document.createElement('button');
    b.className = 'desk-icon';
    b.dataset.pkg = pkg;
    b.style.left = pos.x + 'px';
    b.style.top = pos.y + 'px';
    b.innerHTML = `<div class="desk-icon-img">${pkg === '__mirror__' ? fallbackIcon('__mirror__') : appIconHtml(app)}</div><div class="desk-icon-label">${escapeHtml(app.name)}</div>`;
    const open = () => (pkg === '__mirror__' ? openMirror() : openApp(pkg));
    b.ondblclick = () => {
      if (!b.dataset.dragged) open();
    };
    b.onkeydown = (e) => {
      if (e.key === 'Enter') open();
    };
    b.oncontextmenu = (e) => {
      e.preventDefault();
      if (pkg === '__mirror__') {
        contextMenu(e.clientX, e.clientY, [
          { label: t('open'), icon: icon('phone', 16), action: () => openMirror() },
          { label: t('removeDesktop'), icon: icon('trash', 16), action: () => togglePin('pinnedDesktop', pkg) },
        ]);
      } else appContextMenu(e.clientX, e.clientY, app);
    };
    b.addEventListener('pointerdown', (e) => startIconDrag(e, b, pkg, pos));
    els.icons.appendChild(b);
  }
}

function startIconDrag(e, b, pkg, pos) {
  if (e.button !== 0) return;
  const a = iconArea();
  const sx = e.clientX;
  const sy = e.clientY;
  let moved = false;
  let cur = { ...pos };
  const move = (ev) => {
    const dx = ev.clientX - sx;
    const dy = ev.clientY - sy;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    moved = true;
    b.classList.add('dragging');
    cur = clampPos(pos.x + dx, pos.y + dy, a);
    b.style.left = cur.x + 'px';
    b.style.top = cur.y + 'px';
  };
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    b.classList.remove('dragging');
    if (!moved) return;
    b.dataset.dragged = '1';
    setTimeout(() => delete b.dataset.dragged, 400);
    if (pkg !== '__mirror__' && overTaskbar(ev.clientX, ev.clientY)) {
      if (!(state.settings.pinnedTaskbar || []).includes(pkg)) togglePin('pinnedTaskbar', pkg);
      renderIcons();
      return;
    }
    // snap lightly to an 8px grid and keep positions relative to the desktop size
    const x = Math.round(cur.x / 8) * 8;
    const y = Math.round(cur.y / 8) * 8;
    // freeze the other icons where they are, so nothing else moves
    const layout = { ...(state.settings.desktopLayout || {}) };
    for (const el of els.icons.querySelectorAll('.desk-icon')) {
      if (el.dataset.pkg && !layout[el.dataset.pkg]) layout[el.dataset.pkg] = { x: parseFloat(el.style.left) / a.w, y: parseFloat(el.style.top) / a.h };
    }
    layout[pkg] = { x: x / a.w, y: y / a.h };
    saveSettings({ desktopLayout: layout });
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

// The taskbar can be on any side of the screen (or be a dock), so test the point against its box
export function overTaskbar(x, y) {
  const tb = document.querySelector('.taskbar');
  if (!tb) return false;
  const r = tb.getBoundingClientRect();
  const m = 8;
  return x >= r.left - m && x <= r.right + m && y >= r.top - m && y <= r.bottom + m;
}

// Used by the app drawer: drop an app on the desktop (or on the taskbar to pin it)
export async function dropAppAt(pkg, clientX, clientY) {
  if (overTaskbar(clientX, clientY)) {
    if (!(state.settings.pinnedTaskbar || []).includes(pkg)) await togglePin('pinnedTaskbar', pkg);
    return;
  }
  const a = iconArea();
  const pos = clampPos(clientX - a.left - CELL_W / 2, clientY - a.top - 30, a);
  const pinned = state.settings.pinnedDesktop || [];
  const layout = { ...(state.settings.desktopLayout || {}), [pkg]: { x: pos.x / a.w, y: pos.y / a.h } };
  await saveSettings({ desktopLayout: layout, pinnedDesktop: pinned.includes(pkg) ? pinned : [...pinned, pkg] });
}

// ------------------------------------------------------------------ clock
function buildClock() {
  const svg = els.clock.querySelector('svg');
  let ticks = '';
  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI) / 30;
    const big = i % 5 === 0;
    const r1 = big ? 78 : 84;
    ticks += `<line x1="${100 + Math.sin(a) * r1}" y1="${100 - Math.cos(a) * r1}" x2="${100 + Math.sin(a) * 90}" y2="${100 - Math.cos(a) * 90}" class="${big ? 'tk-big' : 'tk'}"/>`;
  }
  svg.innerHTML = `
    <defs><radialGradient id="cf" cx="50%" cy="40%" r="65%"><stop offset="0" stop-color="#2a3550"/><stop offset="1" stop-color="#0d1322"/></radialGradient></defs>
    <circle cx="100" cy="100" r="97" fill="url(#cf)" class="clock-face"/>
    ${ticks}
    <line class="h-hour" x1="100" y1="108" x2="100" y2="52"/>
    <line class="h-min" x1="100" y1="112" x2="100" y2="30"/>
    <line class="h-sec" x1="100" y1="118" x2="100" y2="24"/>
    <circle cx="100" cy="100" r="5" class="clock-pin"/>`;
}

function tickClock() {
  const svg = els.clock.querySelector('svg');
  const d = new Date();
  if (els.clock.classList.contains('digital')) {
    els.clock.querySelector('.wd-time').textContent = formatTime(d);
    els.clock.querySelector('.wd-date').textContent = formatDate(d, 'long');
  }
  const s = d.getSeconds();
  const m = d.getMinutes() + s / 60;
  const h = (d.getHours() % 12) + m / 60;
  svg.querySelector('.h-hour').setAttribute('transform', `rotate(${h * 30} 100 100)`);
  svg.querySelector('.h-min').setAttribute('transform', `rotate(${m * 6} 100 100)`);
  svg.querySelector('.h-sec').setAttribute('transform', `rotate(${s * 6} 100 100)`);
}

// ------------------------------------------------------------------ media
function renderMedia(m) {
  const title = els.media.querySelector('.w-media-title');
  const sub = els.media.querySelector('.w-media-sub');
  const art = els.media.querySelector('.w-media-art');
  const play = els.media.querySelector('.w-media-play');
  if (!m) {
    title.textContent = t('nothingPlaying');
    sub.textContent = t('nothingPlayingSub');
    art.innerHTML = `<div class="art-empty">${icon('note', 34)}</div>`;
    play.innerHTML = icon('play', 18);
    els.media.classList.remove('playing');
    return;
  }
  const app = appByPkg(m.pkg) || { pkg: m.pkg, name: m.pkg };
  title.textContent = m.title || app.name;
  sub.textContent = m.artist || app.name;
  art.innerHTML = `<div class="art-app">${appIconHtml(app)}</div>`;
  play.innerHTML = icon(m.playing ? 'pause' : 'play', 18);
  els.media.classList.toggle('playing', !!m.playing);
}

// ------------------------------------------------------------------ search
function setupSearch() {
  let sel = 0;
  let items = [];
  const render = () => {
    const q = els.input.value.trim().toLowerCase();
    if (!q) {
      els.results.classList.remove('open');
      return;
    }
    const apps = state.apps.filter((a) => a.name.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q)).slice(0, 6);
    items = [...apps.map((a) => ({ kind: 'app', app: a })), { kind: 'web', q: els.input.value.trim() }];
    sel = Math.min(sel, items.length - 1);
    els.results.innerHTML = items.map((it, i) => (it.kind === 'app'
      ? `<div class="sr-item${i === sel ? ' sel' : ''}" data-i="${i}"><div class="sr-ico">${appIconHtml(it.app)}</div><span>${escapeHtml(it.app.name)}</span></div>`
      : `<div class="sr-item${i === sel ? ' sel' : ''}" data-i="${i}"><div class="sr-ico sr-web">${icon('globe', 18)}</div><span>${escapeHtml(t('searchWeb', it.q))}</span></div>`)).join('');
    els.results.classList.add('open');
    els.results.querySelectorAll('.sr-item').forEach((el) => (el.onmousedown = (e) => {
      e.preventDefault();
      choose(items[+el.dataset.i]);
    }));
  };
  const choose = (it) => {
    if (!it) return;
    els.input.value = '';
    els.results.classList.remove('open');
    els.input.blur();
    if (it.kind === 'app') openApp(it.app.pkg);
    else openWebSearch(it.q);
  };
  els.input.addEventListener('input', () => {
    sel = 0;
    render();
  });
  els.input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') sel = Math.min(items.length - 1, sel + 1);
    else if (e.key === 'ArrowUp') sel = Math.max(0, sel - 1);
    else if (e.key === 'Enter') return choose(items[sel]);
    else if (e.key === 'Escape') {
      els.input.value = '';
      els.input.blur();
    } else return;
    e.preventDefault();
    render();
  });
  els.input.addEventListener('blur', () => setTimeout(() => els.results.classList.remove('open'), 120));
  els.input.addEventListener('focus', render);
}
