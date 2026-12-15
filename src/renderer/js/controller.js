// Device controller: polling, app launching, sessions (windows, phone screen, audio).
import { dd, isDemo } from './bridge.js';
import { state, emit, on, appByPkg } from './store.js';
import { t } from './i18n.js';
import { StreamView } from './stream.js';
import { AudioPlayer } from './audio.js';
import { appIconHtml, fallbackIcon, icon } from './icons.js';
import { toast } from './ui/toast.js';
import * as Proto from './protocol.js';
import { suggestTemplate } from './game.js';
import * as PL from './padlink.js';

const GAME_RE = /game|pubg|bgmi|krafton|callofduty|activision|tencent|garena|freefire|supercell|roblox|mojang|minecraft|moonton|mobilelegends|asphalt|gameloft|netmarble|mihoyo|hoyoverse|genshin|rockstar|epicgames|ubisoft|konami|ea\.gp|miniclip|kiloo|subway|imangi|codm|fortnite|racing|carx/i;

export function isGameApp(pkg, name = '') {
  return GAME_RE.test(`${pkg} ${name}`) || !!suggestTemplate(pkg, name);
}

const handlers = new Map(); // session id -> fn(evt)
let wm = null;
let sessionCounter = 1;
let audio = null; // { id, player }
const timers = {};

export function initController(windowManager) {
  wm = windowManager;
  dd.on('session:event', (evt) => {
    const h = handlers.get(evt.id);
    if (h) h(evt);
  });
  // TT Live Studio (T08a): the window being streamed keeps its picture size and shows a LIVE badge
  dd.on('live:event', applyLiveState);
  dd.on('apps:icon', ({ pkg, url }) => {
    const a = appByPkg(pkg);
    if (a) {
      a.icon = url;
      emit('app-icon', { pkg, url });
    }
  });
  on('padlink', refreshPadButtons);
}

// ------------------------------------------------------------------ controllers to the device (TT Desk Gaming A3b)

// The controller button shows on device windows while a controller is connected to the computer (or in use)
function refreshPadButtons() {
  if (!wm) return;
  const any = PL.hasControllers();
  for (const w of wm.windows) {
    if (!w.padBtn || w.closed) continue;
    const held = PL.attachedFor(w.view);
    w.padBtn.hidden = !any && !held;
    w.padBtn.classList.toggle('on', held);
    w.padBtn.title = held ? t('padStopTitle') : t('padSendTitle');
  }
}

export async function togglePadLink(view) {
  const r = await PL.toggle(view);
  const dev = state.device ? state.device.model : state.serial;
  if (r === 'ok') toast(t('padSent', view.name, dev), 'info', 6000);
  else if (r === 'off') toast(t('padStopped', view.name));
  else if (r === 'no-controller') toast(t('padNone'), 'error', 6000);
  else if (r === 'non-standard') toast(t('padNonStandard'), 'error', 8000);
  else if (r === 'unsupported') toast(t('padUnsupported', dev), 'error', 10000);
  else if (r === 'unknown') toast(t('padUnknown', dev), 'error', 8000);
  else if (r === 'not-ready') toast(t('padNotReady'), 'error');
  refreshPadButtons();
  return r;
}

// ------------------------------------------------------------------ polling
export async function refreshDevices() {
  try {
    const r = await dd.invoke('devices:list');
    state.adbOk = r.adb;
    state.devices = r.devices;
  } catch {
    state.devices = [];
  }
  emit('devices', state.devices);
  if (state.serial && !state.devices.some((d) => d.serial === state.serial && d.state === 'device')) {
    const name = state.device ? state.device.model : state.serial;
    deselectDevice();
    toast(t('sessionEnded', name), 'error');
  }
  return state.devices;
}

export function startDevicePolling() {
  clearInterval(timers.devices);
  refreshDevices();
  timers.devices = setInterval(refreshDevices, 2500);
}

export async function selectDevice(serial) {
  state.serial = serial;
  state.device = await dd.invoke('device:info', serial);
  state.apps = [];
  state.notifications = [];
  state.media = null;
  state.battery = null;
  dd.invoke('settings:set', { lastSerial: serial }).catch(() => {});
  emit('device-selected', state.device);
  loadApps(false);
  pollStatus();
  pollNotifications();
  pollMedia();
  clearInterval(timers.status);
  clearInterval(timers.notif);
  clearInterval(timers.media);
  timers.status = setInterval(pollStatus, 30000);
  timers.notif = setInterval(pollNotifications, 20000);
  timers.media = setInterval(pollMedia, 4000);
  if (state.settings.audioOnConnect && state.device.canAudio) toggleAudio(true);
  if (!state.device.canWindows) toast(t('noWindowsTv', state.device.android), 'info', 6000);
  if (state.device.inputMaybeBlocked) toast(t('xiaomiInput'), 'error', 15000);
  else if (state.device.family === 'oppo') toast(t('oppoInput'), 'info', 12000);
}

export function deselectDevice() {
  clearInterval(timers.status);
  clearInterval(timers.notif);
  clearInterval(timers.media);
  for (const w of [...wm.windows]) if (w.kind === 'stream') wm.close(w);
  if (audio) toggleAudio(false);
  state.serial = null;
  state.device = null;
  state.apps = [];
  emit('device-deselected');
}

export async function loadApps(refresh) {
  if (!state.serial) return;
  state.appsLoading = true;
  emit('apps', state.apps);
  try {
    state.apps = await dd.invoke('apps:list', state.serial, refresh);
  } catch (e) {
    toast(e.message, 'error');
  }
  state.appsLoading = false;
  emit('apps', state.apps);
}

async function pollStatus() {
  if (!state.serial) return;
  try {
    state.battery = await dd.invoke('device:battery', state.serial);
    emit('battery', state.battery);
  } catch {
    /* ignore */
  }
}

export async function pollNotifications() {
  if (!state.serial) return;
  try {
    const list = await dd.invoke('device:notifications', state.serial);
    state.notifications = list.filter((n) => !state.dismissed.has(n.key + '|' + n.when));
    emit('notifications', state.notifications);
  } catch {
    /* ignore */
  }
}

async function pollMedia() {
  if (!state.serial || document.hidden) return;
  try {
    const m = await dd.invoke('device:media', state.serial);
    state.media = m.current;
    emit('media', state.media);
  } catch {
    /* ignore */
  }
}

export async function mediaAction(action) {
  const code = { toggle: 85, next: 87, prev: 88 }[action];
  if (!state.serial || !code) return;
  await dd.invoke('device:key', state.serial, code).catch(() => {});
  setTimeout(pollMedia, 500);
}

// ------------------------------------------------------------------ windows
function presetSize(forceLandscape = false) {
  const area = wm.area();
  const p = forceLandscape ? 'game' : state.settings.windowPreset;
  let w;
  let h;
  if (p === 'game') [w, h] = [1120, 630];
  else if (p === 'desktop') [w, h] = [1180, 700];
  else if (p === 'tablet') [w, h] = [960, 600];
  else [w, h] = [400, 800];
  const f = Math.min(1, (area.w - 40) / w, (area.h - 70) / h);
  return { w: Math.round(w * f), h: Math.round(h * f) };
}

function nextId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${sessionCounter++}`;
}

function streamWindow({ mode, pkg, name, iconHtml, width, height, aspect, isGame = false }) {
  const id = nextId(mode);
  const win = wm.create({
    title: name,
    iconHtml,
    width,
    height,
    kind: 'stream',
    pkg,
    aspect,
    className: 'dwin-stream',
    minW: 240,
    minH: 220,
  });
  const view = new StreamView({ id, serial: state.serial, mode, pkg, name, win, isTv: state.device && state.device.isTv });
  win.view = view;
  win.sessionId = id;
  win.body.appendChild(view.el);
  win.opts.onFocus = () => setTimeout(() => view.el.focus({ preventScroll: true }), 0);
  win.padBtn = win.addTool(icon('joystick', 16), t('padSendTitle'), () => togglePadLink(view), 'wtool-pad');
  win.padBtn.hidden = !PL.hasControllers();
  win.gameBtn = win.addTool(isGame ? `${icon('keyboard', 17)}<span>${t('keyboardBtn')}</span>` : icon('gamepad', 17), t('gameControls'), () => view.game.toggle(), isGame ? 'wtool-label' : '');
  win.editBtn = win.addTool(icon('pencil', 15), t('editControls'), () => (view.game.editing ? view.game.closeEditor() : view.game.openEditor()));
  if (mode === 'mirror') win.addTool(icon('rotate', 15), t('rotate'), () => view.send(Proto.simple(Proto.MSG.ROTATE_DEVICE)));
  else {
    // swap portrait/landscape window shape (the Android display follows the window)
    win.addTool(icon('rotate', 15), t('rotateWindow'), () => {
      if (win.maximized || win.fullscreen) return;
      const b = win.bodySize();
      win.setBodySize(b.h, b.w, { keepCenter: true });
    });
  }
  win.addTool(icon('expand', 15), t('fullscreen'), () => toggleWindowFullscreen(win));
  let userClosed = false;
  win.onClose = () => {
    userClosed = true;
    handlers.delete(id);
    PL.release(view);
    view.destroy();
    dd.invoke('session:stop', id).catch(() => {});
  };
  handlers.set(id, (evt) => {
    if (evt.type === 'closed') {
      handlers.delete(id);
      if (!userClosed && PL.justAttached(view)) {
        // scrcpy ends the session when the device refuses the virtual controller
        PL.markFailed(view.serial);
        PL.release(view);
        toast(t('padFailed', state.device ? state.device.model : view.serial), 'error', 12000);
        wm.close(win);
        return;
      }
      PL.release(view);
      if (!userClosed && !win.starting) {
        toast(view.ready ? t('sessionEnded', name) : t('failedStart', name, evt.error || evt.reason), 'error', 6000);
        wm.close(win);
      }
      return;
    }
    if (evt.type === 'log' && /INJECT_EVENTS/.test(evt.line)) showInputBlocked(view);
    view.handleEvent(evt);
  });
  setTimeout(() => view.el.focus({ preventScroll: true }), 50);
  return { id, win, view };
}

// The device refused injected input (Xiaomi "USB debugging (Security settings)" is off)
function showInputBlocked(view) {
  if (view.el.querySelector('.stream-banner')) return;
  const b = document.createElement('div');
  b.className = 'stream-banner';
  const fam = state.device && state.device.family;
  const msg = fam === 'xiaomi' ? t('xiaomiInput') : fam === 'oppo' ? t('oppoInput') : t('genericInput');
  b.innerHTML = `<span>${msg}</span><button title="${t('close')}">${icon('close', 14)}</button>`;
  b.querySelector('button').onclick = () => b.remove();
  b.addEventListener('pointerdown', (e) => e.stopPropagation());
  view.el.appendChild(b);
  if (!state.inputBlockedWarned) {
    state.inputBlockedWarned = true;
    toast(msg, 'error', 15000);
  }
}

export function toggleWindowFullscreen(win) {
  const fs = wm.toggleFullscreen(win);
  dd.invoke('window:fullscreen', fs).catch(() => {});
}

async function startSession(id, opts, win) {
  win.starting = true;
  try {
    const r = await dd.invoke('session:start', id, state.serial, opts);
    win.starting = false;
    if (state.settings.screenOffOnConnect && !state.screenOff && win.view) {
      win.view.send(Proto.setDisplayPower(false));
      state.screenOff = true;
      emit('screen-power', false);
    }
    return r;
  } catch (e) {
    win.starting = false;
    let msg = e.message;
    if (msg === 'adb-missing') msg = t('errAdbMissing');
    if (msg === 'server-missing') msg = t('errServerMissing');
    toast(t('failedStart', win.title, msg), 'error', 7000);
    handlers.delete(id);
    wm.close(win);
    return null;
  }
}

export function findMirror() {
  return wm.find((w) => w.kind === 'stream' && w.view && w.view.mode === 'mirror' && !w.closed);
}

export async function openMirror(startApp) {
  if (!state.serial) return;
  const existing = findMirror();
  if (existing) {
    wm.focus(existing);
    if (startApp) existing.view.send(Proto.startApp(startApp));
    return;
  }
  const d = state.device || {};
  const area = wm.area();
  const portrait = !d.width || d.height >= d.width;
  const aspect = d.width && d.height ? (portrait ? Math.min(d.width, d.height) / Math.max(d.width, d.height) : Math.max(d.width, d.height) / Math.min(d.width, d.height)) : 9 / 19.5;
  let bh = area.h * 0.84;
  let bw = bh * aspect;
  if (bw > area.w * 0.85) {
    bw = area.w * 0.85;
    bh = bw / aspect;
  }
  const { id, win } = streamWindow({ mode: 'mirror', name: t('phoneScreen'), iconHtml: fallbackIcon('__mirror__'), width: bw, height: bh, aspect });
  await startSession(id, { mode: 'mirror', startApp: startApp || null }, win);
}

// opts.game forces the game window shape (used by the Gaming Center for console emulators); opts.name is a fallback title
export async function openApp(pkg, where = 'auto', opts = {}) {
  if (!state.serial) return;
  const app = appByPkg(pkg) || { pkg, name: opts.name || pkg };
  const d = state.device || {};
  if (where === 'main' || (where === 'auto' && !d.canWindows)) {
    const mirror = findMirror();
    if (mirror) {
      wm.focus(mirror);
      mirror.view.send(Proto.startApp(pkg));
    } else if (d.canWindows === false) {
      await openMirror(pkg);
    } else {
      await dd.invoke('apps:launch-main', state.serial, pkg).catch((e) => toast(e.message, 'error'));
      openMirror();
    }
    return;
  }
  if (where === 'native' || (where === 'auto' && state.settings.openMode === 'native')) {
    try {
      await dd.invoke('native:open', state.serial, { mode: 'app', pkg, title: app.name });
    } catch (e) {
      toast(e.message === 'scrcpy-not-found' ? t('compScrcpy') + ': ' + t('missing') : e.message, 'error');
    }
    return;
  }
  const restart = where === 'restart';
  const existing = wm.find((w) => w.kind === 'stream' && w.pkg === pkg && !w.closed);
  if (existing && !restart) {
    wm.focus(existing);
    return;
  }
  if (existing) wm.close(existing);
  const isGame = opts.game ?? isGameApp(pkg, app.name);
  const size = presetSize(isGame);
  const { id, win, view } = streamWindow({ mode: 'app', pkg, name: app.name, iconHtml: appIconHtml(app), width: size.w, height: size.h, isGame });
  const disp = view.initialDisplay(state.settings);
  const saved = state.profiles[pkg];
  if (isGame && !(saved && saved.controls && saved.controls.length)) toast(t('gameTip', app.name), 'info', 7000);
  // "+pkg" makes the server force-stop the app first, so it starts fresh inside the window
  // game windows are opened ready for TT Live Studio (a keyframe every 2 seconds)
  win.streamReady = !!isGame;
  await startSession(id, { mode: 'app', ...disp, startApp: restart ? `+${pkg}` : pkg, streamReady: !!isGame }, win);
}

// Opens a web page in a new Android window (virtual display) — used by the desktop search bar
// opts.game (T11): the page is a game service (Xbox Cloud Gaming, remote play): a game window, ready for TT Live Studio
export async function openWebSearch(query, opts = {}) {
  if (!state.serial) return;
  const url = /^https?:\/\//i.test(query) ? query : `https://www.google.com/search?q=${encodeURIComponent(query)}`;
  if (!state.device.canWindows) {
    await dd.invoke('device:open-url', state.serial, null, url).catch(() => {});
    openMirror();
    return;
  }
  const game = !!opts.game;
  // a game service already open in a window is brought to the front instead of being opened twice
  const open = game && wm.find((w) => w.kind === 'stream' && !w.closed && w.webUrl === url);
  if (open) {
    wm.focus(open);
    return;
  }
  const size = presetSize(game);
  const { id, win, view } = streamWindow({ mode: 'blank', name: opts.name || query, iconHtml: fallbackIcon('com.android.chrome', 'browser'), width: size.w, height: size.h, isGame: game });
  win.webUrl = url;
  if (game) win.streamReady = true;
  const disp = view.initialDisplay(state.settings);
  const r = await startSession(id, { mode: 'blank', ...disp, streamReady: game }, win);
  if (!r) return;
  // the virtual display is created right after the connection: wait for its id (logged by the server)
  for (let i = 0; i < 40 && r.displayId == null && view.displayId == null && !win.closed; i++) await new Promise((res) => setTimeout(res, 100));
  const displayId = r.displayId ?? view.displayId;
  await dd.invoke('device:open-url', state.serial, displayId ?? null, url).catch((e) => toast(e.message, 'error'));
}

// TT Desk Gaming: starts a console game file in an emulator app on the device, inside a new TT Desk window.
// launch = library entry .launch { serial, pkg, path, spec }; the emulator runs on the phone, TT Desk shows it.
// If the emulator refuses the hand-over, the emulator itself is opened in the window so the game can be picked there.
export async function openEmulatorGame({ gameId, title, emulatorName, launch }) {
  if (!state.serial || !launch || launch.serial !== state.serial) return;
  const spec = { ...launch.spec, path: launch.path };
  const d = state.device || {};
  if (d.canWindows === false) {
    // Android 9 or older: no separate windows, the game opens on the phone screen
    try {
      await dd.invoke('emu:launch', state.serial, { ...spec, displayId: null });
    } catch (e) {
      toast(t('gLaunchFailedMain', emulatorName, e.message), 'error', 9000);
    }
    openMirror();
    return;
  }
  const running = wm.find((w) => w.kind === 'stream' && w.gameId === gameId && !w.closed);
  if (running) {
    wm.focus(running);
    return;
  }
  // one emulator, one game: a window already showing this emulator is closed first
  wm.windows.filter((w) => w.kind === 'stream' && w.pkg === launch.pkg && !w.closed).forEach((w) => wm.close(w));
  const app = appByPkg(launch.pkg) || { pkg: launch.pkg, name: emulatorName };
  const size = presetSize(true);
  const { id, win, view } = streamWindow({ mode: 'blank', pkg: launch.pkg, name: title, iconHtml: appIconHtml(app), width: size.w, height: size.h, isGame: true });
  win.gameId = gameId;
  win.streamReady = true; // console games can go live from TT Live Studio
  emit('windows-changed');
  const disp = view.initialDisplay(state.settings);
  const r = await startSession(id, { mode: 'blank', ...disp, streamReady: true }, win);
  if (!r) return;
  for (let i = 0; i < 40 && r.displayId == null && view.displayId == null && !win.closed; i++) await new Promise((res) => setTimeout(res, 100));
  if (win.closed) return;
  const displayId = r.displayId ?? view.displayId ?? null;
  try {
    await dd.invoke('emu:launch', state.serial, { ...spec, displayId });
  } catch (e) {
    view.send(Proto.startApp(launch.pkg));
    toast(t('gLaunchFallback', emulatorName, e.message), 'error', 10000);
  }
}

// ------------------------------------------------------------------ device actions
export function focusedStream() {
  const w = wm.focused;
  return w && w.kind === 'stream' && w.view && !w.closed ? w.view : null;
}

export function deviceKey(name) {
  const v = focusedStream();
  const codes = { back: 4, home: 3, recents: 187, volUp: 24, volDown: 25 };
  if (name === 'back' && v) return v.back();
  if (v && (name === 'home' || name === 'recents')) return v.key(codes[name]);
  if (state.serial) dd.invoke('device:key', state.serial, codes[name]).catch(() => {});
}

export function toggleScreen() {
  const views = wm.windows.filter((w) => w.kind === 'stream' && w.view && w.view.ready).map((w) => w.view);
  if (!views.length) {
    openMirror();
    return;
  }
  state.screenOff = !state.screenOff;
  views[0].send(Proto.setDisplayPower(!state.screenOff));
  emit('screen-power', !state.screenOff);
}

export async function toggleAudio(force) {
  const on = force ?? !audio;
  if (!on) {
    if (audio) {
      handlers.delete(audio.id);
      dd.invoke('session:stop', audio.id).catch(() => {});
      audio.player.close();
      audio = null;
    }
    state.audioOn = false;
    emit('audio', false);
    return;
  }
  if (audio || !state.serial) return;
  if (!state.device.canAudio) {
    toast(t('audioUnsupported'), 'error');
    return;
  }
  const id = nextId('audio');
  const player = new AudioPlayer();
  audio = { id, player };
  state.audioOn = true;
  emit('audio', true);
  handlers.set(id, (evt) => {
    if (evt.type === 'audio-packet') player.packet(evt);
    else if (evt.type === 'audio-disabled') {
      toast(evt.reason || t('audioUnsupported'), 'error', 6000);
      toggleAudio(false);
    } else if (evt.type === 'closed' && audio && audio.id === id) {
      handlers.delete(id);
      player.close();
      audio = null;
      state.audioOn = false;
      emit('audio', false);
    }
  });
  if (isDemo()) return;
  try {
    await dd.invoke('session:start', id, state.serial, { mode: 'audio' });
  } catch (e) {
    toast(e.message, 'error');
    toggleAudio(false);
  }
}

export async function forceStop(app) {
  await dd.invoke('apps:force-stop', state.serial, app.pkg).catch((e) => toast(e.message, 'error'));
  for (const w of wm.windows.filter((x) => x.pkg === app.pkg)) wm.close(w);
  toast(t('stopped', app.name));
}

export async function uninstall(app) {
  const r = await dd.invoke('apps:uninstall', state.serial, app.pkg).catch((e) => ({ ok: false, output: e.message }));
  if (r.ok) {
    toast(t('uninstalled', app.name), 'ok');
    state.apps = state.apps.filter((a) => a.pkg !== app.pkg);
    emit('apps', state.apps);
  } else toast(r.output || 'error', 'error');
}

export function applyLiveState(st) {
  state.live = st || null;
  if (!wm) return;
  const active = st && ['connecting', 'live', 'reconnecting', 'stopping'].includes(st.status);
  for (const w of wm.windows) {
    if (w.kind !== 'stream' || !w.view || w.closed) continue;
    const on = !!(active && w.view.id === st.sessionId);
    const was = !!w.view.liveLock;
    w.view.liveLock = on;
    w.el.classList.toggle('dwin-live', on && st.status === 'live');
    w.el.classList.toggle('dwin-live-wait', on && st.status !== 'live');
    if (was && !on) w.view.onResize(); // back to following the window size
  }
  emit('live-state', state.live);
}

// Open windows that can go live (game windows, opened ready for streaming)
export function liveWindows() {
  if (!wm) return [];
  return wm.windows.filter((w) => w.kind === 'stream' && !w.closed && w.view && w.streamReady).map((w) => ({ sessionId: w.view.id, name: w.view.name || w.title }));
}

// The picture of a window offered to TT Live Studio (T09a overlay preview): its canvas and video size
export function liveWindowView(sessionId) {
  const w = wm && wm.windows.find((x) => x.kind === 'stream' && !x.closed && x.view && x.view.id === sessionId && x.streamReady);
  return w ? { canvas: w.view.canvas, width: w.view.videoW || 0, height: w.view.videoH || 0 } : null;
}

export function windowManager() {
  return wm;
}
