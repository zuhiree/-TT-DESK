// App drawer (launcher) with search. Apps can be pinned to the top of the list and dragged into any
// order; dragging an app out of the panel drops it on the desktop (or on the taskbar to pin it).
// Skins choose how it looks: a centred panel, a Start menu next to the start button, or full screen.
import { state, on, emit, appByPkg } from '../store.js';
import { t } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { openApp, openMirror, toggleScreen } from '../controller.js';
import { appContextMenu } from './appmenu.js';
import { dropAppAt, overTaskbar } from './desktop.js';

let el;
let input;
let grid;
let panel;

export function initDrawer(root) {
  el = document.createElement('div');
  el.className = 'drawer';
  el.innerHTML = `<div class="drawer-panel glass">
      <div class="drawer-grid"></div>
      <div class="drawer-search"><span>${icon('search', 18)}</span><input type="text" spellcheck="false" autocomplete="off"><button class="drawer-skins" title="${t('skinStore')}">${icon('palette', 16)}<span>${t('skinStore')}</span></button></div>
      <div class="drawer-foot">
        <div class="df-device">${icon('phone', 18)}<span></span></div>
        <button class="df-btn" data-a="skins" title="${t('skinStore')}">${icon('palette', 17)}</button>
        <button class="df-btn" data-a="settings" title="${t('settings')}">${icon('gear', 17)}</button>
        <button class="df-btn" data-a="power" title="${t('screenOff')}">${icon('power', 17)}</button>
      </div>
    </div>`;
  root.appendChild(el);
  panel = el.querySelector('.drawer-panel');
  input = el.querySelector('input');
  const skins = () => {
    toggleDrawer(false);
    import('./skinstore.js').then((m) => m.openSkinStore());
  };
  el.querySelector('.drawer-skins').onclick = skins;
  el.querySelector('[data-a=skins]').onclick = skins;
  el.querySelector('[data-a=settings]').onclick = () => {
    toggleDrawer(false);
    import('./settings.js').then((m) => m.openSettings('general'));
  };
  el.querySelector('[data-a=power]').onclick = () => {
    toggleDrawer(false);
    toggleScreen();
  };
  grid = el.querySelector('.drawer-grid');
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) toggleDrawer(false);
  });
  input.addEventListener('input', render);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') toggleDrawer(false);
    if (e.key === 'Enter') {
      const first = grid.querySelector('.d-app');
      if (first) first.click();
    }
  });
  on('apps', () => isOpen() && render());
  on('settings', () => isOpen() && render());
  on('app-icon', ({ pkg }) => {
    const ico = grid.querySelector(`[data-pkg="${CSS.escape(pkg)}"] .d-app-ico`);
    const app = appByPkg(pkg);
    if (ico && app) ico.innerHTML = appIconHtml(app);
  });
  window.addEventListener('resize', () => isOpen() && placePanel());
}

export function isOpen() {
  return el && el.classList.contains('open');
}

export function toggleDrawer(force) {
  const open = force ?? !isOpen();
  el.classList.toggle('open', open);
  if (open) {
    input.placeholder = t('searchApps');
    input.value = '';
    el.querySelector('.df-device span').textContent = (state.device && state.device.model) || '';
    render();
    placePanel();
    setTimeout(() => input.focus(), 30);
  }
}

// Start-menu skins open the panel next to the start button, on whichever side the taskbar is
function placePanel() {
  panel.style.left = panel.style.top = '';
  const start = document.querySelector('[data-item=start]');
  if (!document.body.classList.contains('skin-launcher-menu') || !start || !start.isConnected) return;
  const a = el.getBoundingClientRect();
  const s = start.getBoundingClientRect();
  const w = panel.offsetWidth;
  const h = panel.offsetHeight;
  const cl = document.body.classList;
  let x;
  let y;
  if (cl.contains('tb-pos-left')) {
    x = 10;
    y = s.top - a.top - 10;
  } else if (cl.contains('tb-pos-right')) {
    x = a.width - w - 10;
    y = s.top - a.top - 10;
  } else {
    x = (document.documentElement.dir === 'rtl' ? s.right - w : s.left) - a.left;
    y = cl.contains('tb-pos-top') ? 10 : a.height - h - 10;
  }
  panel.style.left = Math.max(10, Math.min(a.width - w - 10, x)) + 'px';
  panel.style.top = Math.max(10, Math.min(a.height - h - 10, y)) + 'px';
}

async function saveSettings(patch) {
  state.settings = await dd.invoke('settings:set', patch);
  emit('settings', state.settings);
}

function tile(app, onOpen, section) {
  const b = document.createElement('button');
  b.className = 'd-app';
  b.dataset.pkg = app.pkg;
  b.innerHTML = `<div class="d-app-ico">${app.pkg === '__mirror__' ? fallbackIcon('__mirror__') : appIconHtml(app)}</div><div class="d-app-name">${escapeHtml(app.name)}</div>`;
  b.onclick = () => {
    if (b.dataset.dragged) return;
    toggleDrawer(false);
    onOpen();
  };
  b.addEventListener('pointerdown', (e) => startDrag(e, b, app, section));
  b.oncontextmenu = (e) => {
    e.preventDefault();
    if (app.pkg !== '__mirror__') appContextMenu(e.clientX, e.clientY, app);
  };
  return b;
}

// Drag inside the panel to change the order (within the same section); drag out of it to drop the
// app on the desktop or the taskbar.
function startDrag(e, b, app, section) {
  if (e.button !== 0) return;
  const sx = e.clientX;
  const sy = e.clientY;
  const reorder = !input.value.trim();
  const g = b.parentElement;
  const startOrder = [...g.children].map((c) => c.dataset.pkg);
  let ghost = null;
  let outside = false;
  const move = (ev) => {
    if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
    if (!ghost) {
      ghost = document.createElement('div');
      ghost.className = 'drag-ghost';
      ghost.innerHTML = b.querySelector('.d-app-ico').innerHTML;
      document.body.appendChild(ghost);
      b.classList.add('d-dragging');
    }
    ghost.style.left = ev.clientX + 'px';
    ghost.style.top = ev.clientY + 'px';
    const r = panel.getBoundingClientRect();
    const inside = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
    if (!inside && !outside && app.pkg !== '__mirror__') {
      // leaving the panel: put the list back and carry the app to the desktop
      outside = true;
      for (const pkg of startOrder) {
        const c = g.querySelector(`[data-pkg="${CSS.escape(pkg)}"]`);
        if (c) g.appendChild(c);
      }
      toggleDrawer(false);
    }
    if (outside) {
      const tb = document.querySelector('.taskbar');
      if (tb) tb.classList.toggle('drop-target', overTaskbar(ev.clientX, ev.clientY));
      return;
    }
    if (!reorder) return;
    ghost.style.visibility = 'hidden';
    const under = document.elementFromPoint(ev.clientX, ev.clientY);
    ghost.style.visibility = '';
    const over = under && under.closest('.d-app');
    if (!over || over === b || over.parentElement !== g) return;
    const or = over.getBoundingClientRect();
    const after = document.documentElement.dir === 'rtl' ? ev.clientX < or.left + or.width / 2 : ev.clientX > or.left + or.width / 2;
    g.insertBefore(b, after ? over.nextSibling : over);
  };
  const up = (ev) => {
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    b.classList.remove('d-dragging');
    if (!ghost) return;
    ghost.remove();
    document.querySelector('.taskbar')?.classList.remove('drop-target');
    b.dataset.dragged = '1';
    setTimeout(() => delete b.dataset.dragged, 300);
    if (outside) {
      dropAppAt(app.pkg, ev.clientX, ev.clientY);
      return;
    }
    const order = [...g.children].map((c) => c.dataset.pkg);
    if (order.join() === startOrder.join()) return;
    if (section === 'pinned') saveSettings({ drawerPinned: order });
    else {
      // one list for every section: the sections never share an app
      const rest = (state.settings.drawerOrder || []).filter((p) => !order.includes(p));
      saveSettings({ drawerOrder: [...order, ...rest] });
    }
  };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
}

function section(title, apps, key) {
  if (!apps.length) return;
  const h = document.createElement('div');
  h.className = 'd-section';
  h.innerHTML = key === 'pinned' ? `${icon('pin', 13)}<span>${escapeHtml(title)}</span>` : escapeHtml(title);
  grid.appendChild(h);
  const g = document.createElement('div');
  g.className = 'd-grid';
  g.dataset.section = key;
  for (const a of apps) g.appendChild(tile(a, () => (a.pkg === '__mirror__' ? openMirror() : openApp(a.pkg)), key));
  grid.appendChild(g);
}

// The user's order first, then the rest as the phone lists them
export function orderApps(apps, order) {
  const idx = new Map((order || []).map((p, i) => [p, i]));
  return apps
    .map((a, i) => ({ a, i }))
    .sort((x, y) => {
      const ix = idx.has(x.a.pkg) ? idx.get(x.a.pkg) : Infinity;
      const iy = idx.has(y.a.pkg) ? idx.get(y.a.pkg) : Infinity;
      return ix === iy ? x.i - y.i : ix - iy;
    })
    .map((x) => x.a);
}

function render() {
  const q = input.value.trim().toLowerCase();
  grid.innerHTML = '';
  if (state.appsLoading && !state.apps.length) {
    grid.innerHTML = `<div class="d-empty"><div class="spinner"></div>${t('loadingApps')}</div>`;
    return;
  }
  const match = (a) => !q || a.name.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q);
  const mirror = { pkg: '__mirror__', name: t('phoneScreen') };
  const pinnedList = (state.settings.drawerPinned || []).map((p) => (p === '__mirror__' ? mirror : appByPkg(p))).filter(Boolean);
  const pinnedSet = new Set(pinnedList.map((a) => a.pkg));
  const order = state.settings.drawerOrder || [];
  const all = orderApps([mirror, ...state.apps], order);
  const pinned = pinnedList.filter(match);
  const sys = all.filter((a) => (a.pkg === '__mirror__' || a.system) && !pinnedSet.has(a.pkg) && match(a));
  const user = all.filter((a) => a.pkg !== '__mirror__' && !a.system && !pinnedSet.has(a.pkg) && match(a));
  if (!pinned.length && !sys.length && !user.length) {
    grid.innerHTML = `<div class="d-empty">${icon('search', 28)}<span>${t('noApps')}</span></div>`;
    return;
  }
  section(t('pinnedApps'), pinned, 'pinned');
  section(t('systemApps'), sys, 'system');
  section(t('userApps'), user, 'user');
}
