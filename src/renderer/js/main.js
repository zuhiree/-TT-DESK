import { dd, isDemo, enableDemo } from './bridge.js';
import { state, emit } from './store.js';
import { setLang } from './i18n.js';
import { WindowManager } from './windows.js';
import * as C from './controller.js';
import { initDesktop } from './ui/desktop.js';
import { initTaskbar, toggleNotifications } from './ui/taskbar.js';
import { initDrawer, toggleDrawer, isOpen as drawerOpen } from './ui/drawer.js';
import { initConnect, showConnect, refreshTools } from './ui/connect.js';
import { closeMenu, toast } from './ui/toast.js';
import { t } from './i18n.js';
import { applyTheme, initLook } from './theme.js';
import { initGlyphs } from './ui/glyphs.js';

const params = new URLSearchParams(location.search);

async function boot() {
  if (params.get('demo')) enableDemo();
  state.info = await dd.invoke('app:info').catch(() => ({}));
  state.settings = await dd.invoke('settings:get');
  // demo / screenshots only: start with some settings, e.g. ?demo=1&settings={"taskbarPos":"left"}
  if (isDemo() && params.get('settings')) {
    try {
      state.settings = await dd.invoke('settings:set', JSON.parse(params.get('settings')));
    } catch {
      /* ignore */
    }
  }
  state.profiles = await dd.invoke('profiles:get').catch(() => ({}));
  const sysLang = String(state.info.locale || navigator.language || 'en').toLowerCase().startsWith('ar') ? 'ar' : 'en';
  setLang(params.get('lang') || state.settings.lang || sysLang);
  document.body.classList.toggle('mac', dd.platform === 'darwin');
  // Active skin: a missing or damaged skin falls back to the default look (and says so)
  state.skinActive = await dd.invoke('skins:active').catch(() => null);
  applyTheme(state.skinActive ? state.skinActive.skin : null);
  initLook();
  initGlyphs();

  const app = document.getElementById('app');
  app.innerHTML = '<div id="desktop"></div><div class="taskbar"></div>';
  const layer = initDesktop(document.getElementById('desktop'));
  const wm = new WindowManager(layer);
  C.initController(wm);
  initTaskbar(app.querySelector('.taskbar'), wm);
  initDrawer(app);
  initConnect(app);
  emit('settings', state.settings);

  await refreshTools();
  const devices = await C.refreshDevices();
  C.startDevicePolling();
  const ready = devices.filter((d) => d.state === 'device');
  const preferred = ready.find((d) => d.serial === (params.get('serial') || state.settings.lastSerial)) || (ready.length === 1 || params.get('serial') ? ready[0] : null);
  if (preferred && (params.get('demo') || !isDemo())) {
    try {
      await C.selectDevice(preferred.serial);
      showConnect(false);
    } catch {
      showConnect(true);
    }
  } else showConnect(true);

  if (params.get('open')) {
    // used by screenshots / quick testing: ?demo=1&open=com.spotify.music,__mirror__,drawer
    for (const what of params.get('open').split(',')) {
      if (what === 'drawer') toggleDrawer(true);
      else if (what === 'notifications') toggleNotifications(true);
      else if (what === 'settings') import('./ui/settings.js').then((m) => m.openSettings('general'));
      else if (what.startsWith('skins')) await import('./ui/skinstore.js').then((m) => m.openSkinStore(what.split(':').slice(1).join(':') || 'discover'));
      else if (what === '__mirror__') await C.openMirror();
      else await C.openApp(what);
    }
  }
  installShortcuts(wm);
  for (const e of (state.skinActive && state.skinActive.errors) || []) toast(t('skSkinError', e.id || ''), 'error', 8000);
  setTimeout(() => import('./ui/skinstore.js').then((m) => m.checkSkinUpdates()), 6000);
  dd.on('app:update', ({ version, url }) => {
    toast(t('updateAvailable', version), 'ok', 20000, { label: t('downloadUpdate'), onClick: () => dd.invoke('shell:external', url) });
  });
}

function installShortcuts(wm) {
  window.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const stop = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (mod && e.shiftKey && e.code === 'KeyA') {
      stop();
      toggleDrawer();
    } else if (e.code === 'F11' || (mod && e.shiftKey && e.code === 'KeyF')) {
      stop();
      const fsWin = wm.windows.find((w) => w.fullscreen);
      if (fsWin) C.toggleWindowFullscreen(fsWin);
      else dd.invoke('window:fullscreen').catch(() => {});
    } else if (mod && e.code === 'KeyG') {
      const v = C.focusedStream();
      if (!v) return;
      stop();
      if (e.shiftKey) {
        if (v.game.editing) v.game.closeEditor();
        else v.game.openEditor();
      } else v.game.toggle();
    } else if (mod && e.code === 'KeyW' && !e.shiftKey) {
      stop();
      if (wm.focused) wm.close(wm.focused);
    } else if (e.code === 'Escape') {
      closeMenu();
      if (drawerOpen()) {
        stop();
        toggleDrawer(false);
      }
    }
  }, true);
}

boot().catch((e) => {
  console.error(e);
  document.getElementById('app').innerHTML = `<pre class="fatal">${String(e && e.stack ? e.stack : e)}</pre>`;
});
