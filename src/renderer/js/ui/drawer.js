// App drawer (launcher) with search
import { state, on } from '../store.js';
import { t } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { openApp, openMirror } from '../controller.js';
import { appContextMenu } from './appmenu.js';
import { dropAppAt } from './desktop.js';

let el;
let input;
let grid;

export function initDrawer(root) {
  el = document.createElement('div');
  el.className = 'drawer';
  el.innerHTML = `<div class="drawer-panel glass">
      <div class="drawer-grid"></div>
      <div class="drawer-search"><span>${icon('search', 18)}</span><input type="text" spellcheck="false" autocomplete="off"><button class="drawer-skins" title="${t('skinStore')}">${icon('palette', 16)}<span>${t('skinStore')}</span></button></div>
    </div>`;
  root.appendChild(el);
  input = el.querySelector('input');
  el.querySelector('.drawer-skins').onclick = () => {
    toggleDrawer(false);
    import('./skinstore.js').then((m) => m.openSkinStore());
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
  on('app-icon', ({ pkg, url }) => {
    const img = grid.querySelector(`[data-pkg="${CSS.escape(pkg)}"] .d-app-ico`);
    if (img) img.innerHTML = `<img class="app-img" src="${url}" alt="" draggable="false">`;
  });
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
    render();
    setTimeout(() => input.focus(), 30);
  }
}

function tile(app, onOpen) {
  const b = document.createElement('button');
  b.className = 'd-app';
  b.dataset.pkg = app.pkg;
  b.innerHTML = `<div class="d-app-ico">${app.pkg === '__mirror__' ? fallbackIcon('__mirror__') : appIconHtml(app)}</div><div class="d-app-name">${escapeHtml(app.name)}</div>`;
  b.onclick = () => {
    if (b.dataset.dragged) return;
    toggleDrawer(false);
    onOpen();
  };
  // drag an app out of the drawer onto the desktop (or the taskbar to pin it)
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || app.pkg === '__mirror__') return;
    const sx = e.clientX;
    const sy = e.clientY;
    let ghost = null;
    const move = (ev) => {
      if (!ghost && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      if (!ghost) {
        ghost = document.createElement('div');
        ghost.className = 'drag-ghost';
        ghost.innerHTML = b.querySelector('.d-app-ico').innerHTML;
        document.body.appendChild(ghost);
        toggleDrawer(false);
      }
      ghost.style.left = ev.clientX + 'px';
      ghost.style.top = ev.clientY + 'px';
      const tb = document.querySelector('.taskbar');
      if (tb) tb.classList.toggle('drop-target', ev.clientY >= tb.getBoundingClientRect().top);
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (!ghost) return;
      ghost.remove();
      document.querySelector('.taskbar')?.classList.remove('drop-target');
      b.dataset.dragged = '1';
      setTimeout(() => delete b.dataset.dragged, 300);
      dropAppAt(app.pkg, ev.clientX, ev.clientY);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  });
  b.oncontextmenu = (e) => {
    e.preventDefault();
    if (app.pkg !== '__mirror__') appContextMenu(e.clientX, e.clientY, app);
  };
  return b;
}

function section(title, apps) {
  if (!apps.length) return;
  const h = document.createElement('div');
  h.className = 'd-section';
  h.textContent = title;
  grid.appendChild(h);
  const g = document.createElement('div');
  g.className = 'd-grid';
  for (const a of apps) g.appendChild(tile(a, () => (a.pkg === '__mirror__' ? openMirror() : openApp(a.pkg))));
  grid.appendChild(g);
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
  const sys = state.apps.filter((a) => a.system && match(a));
  const user = state.apps.filter((a) => !a.system && match(a));
  if (match(mirror)) sys.unshift(mirror);
  if (!sys.length && !user.length) {
    grid.innerHTML = `<div class="d-empty">${icon('search', 28)}<span>${t('noApps')}</span></div>`;
    return;
  }
  section(t('systemApps'), sys);
  section(t('userApps'), user);
}
