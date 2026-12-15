// TT Desk Gaming — Gaming Center window.
// Working sections: Gaming Home, Game Library, Android Gaming, PlayStation / Xbox (emulators on the phone,
// PS2, PS3, Xbox and Xbox 360 games found on the phone), Storage Manager (phone storage, drives on the computer and
// the games on them), Controller Center (controllers on the computer), Settings.
// Sections that are not built yet show an honest "not available yet" page with no buttons.
import { state, on, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import * as C from '../controller.js';
import { showConnect } from './connect.js';
import * as L from '../gaming/library.js';
import * as K from '../gaming/consoles.js';
import * as R from '../gaming/route.js';
import { mountControllers, stopControllers } from './controllers.js';
import { mountStorage, stopStorage } from './storage.js';
import { mountLive, stopLive } from './live.js';
import { mountPerf, stopPerf } from './perf.js';

// [id, icon, label key]
const SECTIONS = [
  ['home', 'sparkle', 'gNavHome'],
  ['library', 'library', 'gNavLibrary'],
  ['pc', 'monitor', 'gNavPc'],
  ['steam', 'grid', 'gNavSteam'],
  ['playstation', 'disc', 'gNavPlaystation'],
  ['xbox', 'gamepad', 'gNavXbox'],
  ['android', 'phone', 'gNavAndroid'],
  ['retro', 'joystick', 'gNavRetro'],
  ['live', 'broadcast', 'gNavLive'],
  ['storage', 'drive', 'gNavStorage'],
  ['controllers', 'dpad', 'gNavControllers'],
  ['performance', 'gauge', 'gNavPerformance'],
  ['settings', 'gear', 'gNavSettings'],
];

// Sections planned for later tasks (task IDs refer to TT_DESK_GAMING_PROGRESS.md; not shown to users). Text only.
const PLANNED = {
  pc: { text: 'gPlanPc', methods: ['native-pc'], tasks: 'T04 · T16' },
  steam: { text: 'gPlanSteam', methods: ['native-pc', 'pc-to-phone'], tasks: 'T04' },
  retro: { text: 'gPlanRetro', methods: ['emulation'], tasks: 'T12' },
};

const METHOD_KEYS = {
  'native-pc': ['gMNativePc', 'gMNativePcSub', 'monitor'],
  'compat-layer': ['gMCompat', 'gMCompatSub', 'sparkle'],
  emulation: ['gMEmulation', 'gMEmulationSub', 'disc'],
  'android-native': ['gMAndroid', 'gMAndroidSub', 'phone'],
  'remote-play': ['gMRemote', 'gMRemoteSub', 'wifi'],
  'pc-to-phone': ['gMPcPhone', 'gMPcPhoneSub', 'screen'],
  cloud: ['gMCloud', 'gMCloudSub', 'cloud'],
};

const STATUS_KEYS = {
  [L.STATUS.SUPPORTED]: ['gStSupported', 'ok'],
  [L.STATUS.PARTIAL]: ['gStPartial', 'warn'],
  [L.STATUS.UNSUPPORTED]: ['gStUnsupported', 'bad'],
  [L.STATUS.NOT_TESTED]: ['gStNotTested', 'none'],
};

const PLATFORM_KEYS = {
  [L.PLATFORM.ANDROID]: 'gPlatAndroid',
  [L.PLATFORM.PC]: 'gPlatPc',
  [L.PLATFORM.STEAM]: 'gPlatSteam',
  [L.PLATFORM.PLAYSTATION]: 'gPlatPlaystation',
  [L.PLATFORM.XBOX]: 'gPlatXbox',
  [L.PLATFORM.RETRO]: 'gPlatRetro',
};

let win = null;
let root = null;
let current = 'home';
let query = '';
let platform = 'all';
let selectedId = null;
let offs = [];
let runningSig = '';
// Device capability scan (TT Desk Gaming A1), cached per device
const caps = { serial: null, data: null, loading: false, error: null };
// Console games (PS2, PS3, Xbox, Xbox 360), PS2 BIOS and PS3 system software files found on the device
// (A2, A4, A5), cached per device
const games = { serial: null, data: null, loading: false, error: null };
// Consoles whose games TT Desk finds and starts
const GAME_CONSOLES = ['ps2', 'ps3', 'xbox', 'x360'];
const CONSOLE_PLATFORM = { ps2: L.PLATFORM.PLAYSTATION, ps3: L.PLATFORM.PLAYSTATION, xbox: L.PLATFORM.XBOX, x360: L.PLATFORM.XBOX };
const CONSOLE_PAGE = { ps2: 'playstation', ps3: 'playstation', xbox: 'xbox', x360: 'xbox' };
const CONSOLE_SHORT = { ps2: 'PS2', ps3: 'PS3', xbox: 'Xbox', x360: 'Xbox 360' };
// Sony's official PS3 system software page (TT Desk never provides the file)
const PS3_SYSTEM_SOFTWARE_URL = 'https://www.playstation.com/support/hardware/ps3/system-software/';

export function isGamingOpen() {
  return !!(win && !win.closed);
}

export function openGamingCenter(section = 'home') {
  const wm = C.windowManager();
  if (isGamingOpen()) {
    wm.focus(win);
    show(section);
    return win;
  }
  root = document.createElement('div');
  root.className = 'gaming';
  root.innerHTML = `<nav class="g-nav">
      <div class="g-brand">${fallbackIcon('__gaming__')}<div><b>TT Desk</b><span>${t('gamingCenter')}</span></div></div>
      ${SECTIONS.map(([id, ic, key]) => `<button data-sec="${id}">${icon(ic, 17)}<span>${t(key)}</span>${PLANNED[id] ? '<i class="g-soon"></i>' : ''}</button>`).join('')}
    </nav><section class="g-body"></section>`;
  win = wm.create({
    title: t('gamingCenter'),
    iconHtml: fallbackIcon('__gaming__'),
    width: 1000,
    height: 640,
    content: root,
    kind: 'gaming',
    className: 'dwin-gaming',
    minW: 760,
    minH: 460,
  });
  win.onClose = () => {
    stopControllers();
    stopStorage();
    offs.forEach((off) => off());
    offs = [];
    win = null;
    root = null;
  };
  root.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => show(b.dataset.sec)));
  runningSig = runningSignature();
  offs = [
    on('apps', () => refresh()),
    on('device-selected', () => {
      resetCaps();
      resetGames();
      refresh();
    }),
    on('device-deselected', () => {
      selectedId = null;
      resetCaps();
      resetGames();
      refresh();
    }),
    on('settings', () => ['settings', 'library', 'playstation', 'xbox'].includes(current) && refresh()),
    on('app-icon', ({ pkg, url }) => {
      if (!root) return;
      root.querySelectorAll(`[data-pkg="${CSS.escape(pkg)}"] .g-ico`).forEach((el) => (el.innerHTML = `<img class="app-img" src="${escapeHtml(url)}" alt="" draggable="false">`));
    }),
    // Re-render only when the set of running games changes (focus changes also emit this event)
    on('windows-changed', () => {
      const sig = runningSignature();
      if (sig === runningSig) return;
      runningSig = sig;
      refresh();
    }),
  ];
  show(section);
  return win;
}

function show(section) {
  if (!root) return;
  current = SECTIONS.some(([id]) => id === section) ? section : 'home';
  root.querySelectorAll('[data-sec]').forEach((b) => b.classList.toggle('active', b.dataset.sec === current));
  const body = root.querySelector('.g-body');
  body.scrollTop = 0;
  if (current !== 'controllers') stopControllers();
  if (current !== 'storage') stopStorage();
  if (current !== 'live') stopLive();
  if (current !== 'performance') stopPerf();
  if (current === 'home') renderHome(body);
  else if (current === 'library') renderLibrary(body);
  else if (current === 'android') renderAndroid(body);
  else if (current === 'playstation' || current === 'xbox') renderConsoles(body, current);
  else if (current === 'settings') renderSettings(body);
  else if (current === 'live') mountLive(body, { header });
  else if (current === 'performance') mountPerf(body, { header, isActive: () => !!root && current === 'performance' });
  else if (current === 'controllers') mountControllers(body, { header, isActive: () => !!root && current === 'controllers' });
  else if (current === 'storage') {
    if (state.serial && !capsReady() && !caps.loading && !caps.error) scanCaps();
    mountStorage(body, {
      header,
      isActive: () => !!root && current === 'storage',
      phone: () => {
        if (!state.serial) return null;
        const c = capsReady();
        const g = gamesReady();
        return { name: deviceName(), storage: c && c.storage, counts: g && g.consoles ? Object.fromEntries(GAME_CONSOLES.map((id) => [id, (g.consoles[id] || []).length])) : null };
      },
      openLibrary: () => show('library'),
      // after a copy: look for games on the phone again, and optionally show them in the Library
      findOnPhone: (open) => {
        scanGames(true);
        if (open) show('library');
      },
    });
  }
  else renderPlanned(body, current);
}

function refresh() {
  if (!root) return;
  const body = root.querySelector('.g-body');
  if (current === 'library') renderLibraryResults(body);
  else if (['home', 'android', 'settings', 'playstation', 'xbox'].includes(current)) show(current);
}

// ------------------------------------------------------------------ data

function runningPkgs() {
  const wm = C.windowManager();
  if (!wm) return [];
  return [...new Set(wm.windows.filter((w) => w.kind === 'stream' && !w.closed && w.pkg).map((w) => w.pkg))].sort();
}

function runningGameIds() {
  const wm = C.windowManager();
  if (!wm) return [];
  return [...new Set(wm.windows.filter((w) => w.kind === 'stream' && !w.closed && w.gameId).map((w) => w.gameId))].sort();
}

function runningSignature() {
  return `${runningPkgs().join(',')}|${runningGameIds().join(',')}`;
}

function launchersFor(consoleId) {
  const pref = state.settings.gamingEmulators && state.settings.gamingEmulators[consoleId];
  return K.gameLaunchers(consoleId, capsReady(), state.apps, pref || null);
}

function consoleEntries(consoleId) {
  const g = gamesReady();
  if (!g || !g.consoles || !g.consoles[consoleId]) return [];
  return L.buildEmulatedLibrary(g.consoles[consoleId], {
    serial: state.serial,
    consoleId,
    platform: CONSOLE_PLATFORM[consoleId],
    device: state.device,
    launcher: launchersFor(consoleId)[0] || null,
    tests: state.settings.gamingTests || {},
    runningIds: runningGameIds(),
  });
}

function libraryEntries() {
  const android = L.buildAndroidLibrary(state.apps, {
    isGame: C.isGameApp,
    serial: state.serial,
    device: state.device,
    profiles: state.profiles,
    runningPkgs: runningPkgs(),
  });
  return L.sortEntries([...android, ...GAME_CONSOLES.flatMap(consoleEntries)]);
}

function deviceName() {
  const d = state.device || {};
  return d.model || state.serial || '';
}

// T16a: every page asks route.js how a game runs and which one button it gets
function routeOf(g) {
  return R.gameRoute(g, { connectedSerial: state.serial });
}

function play(entry) {
  if (!entry) return;
  if (!R.canStart(routeOf(entry))) return;
  if (entry.launch.kind === L.LAUNCH.ANDROID_APP) C.openApp(entry.launch.pkg);
  else if (entry.launch.kind === L.LAUNCH.EMULATOR) C.openEmulatorGame({ gameId: entry.id, title: entry.title, emulatorName: entry.emulator.name, launch: entry.launch });
}

// Label of the start button: "Play" only for games that are known to work; "Try" otherwise; "Show window" when running
function playLabel(g) {
  const r = routeOf(g);
  return r && r.label ? t(r.label) : '';
}

function startable(g) {
  return R.canStart(routeOf(g));
}

// The sentence for a game that has no start button, from its route
function whyText(g, r = routeOf(g)) {
  switch (r && r.why) {
    case R.WHY.NOT_YET: return t('gWhyNotYet');
    case R.WHY.NO_DEVICE: return t('gWhyNoDevice');
    case R.WHY.OTHER_DEVICE: return t('gWhyOtherDevice', (g.storage && g.storage.deviceName) || '');
    case R.WHY.NO_EMULATOR: return t('gNoEmulatorFor', CONSOLE_SHORT[g.console] || '');
    case R.WHY.NO_FOLDERS: return t('gWhyNoFolders', r.engine || '', t(CONSOLE_PAGE[g.console] === 'xbox' ? 'gNavXbox' : 'gNavPlaystation'));
    default: return t('gCannotPlay');
  }
}

// The "Start" line of the details panel
function startText(g, r = routeOf(g)) {
  if (r.action === R.ACTION.SHOW) return t('gLaunchRunning');
  if (r.action === R.ACTION.PLAY) return t('gLaunchReady');
  if (r.action === R.ACTION.TRY) return t(g.status === L.STATUS.UNSUPPORTED ? 'gLaunchTryFailed' : 'gLaunchTry');
  return whyText(g, r);
}

// One start button for a game, or nothing; cls is the page's own button class
function startButton(g, cls, size = 'btn-small') {
  const r = routeOf(g);
  if (!R.canStart(r)) return '';
  return `<button class="btn${size ? ` ${size}` : ''} btn-primary ${cls}" data-id="${escapeHtml(g.id)}" data-action="${r.action}">${icon('play', size === 'btn-small' ? 13 : 15)}${escapeHtml(t(r.label))}</button>`;
}

// The user's own result after playing: 'works' | 'fails' | null (clear)
async function recordTest(g, result) {
  const tests = { ...(state.settings.gamingTests || {}) };
  const key = L.testKey(g.launch ? g.launch.serial : g.storage.serial, g.console, g.storage.location);
  if (result) tests[key] = { result, emulator: g.emulator ? g.emulator.id : null, at: new Date().toISOString() };
  else delete tests[key];
  // keep the 1000 most recent results
  const keys = Object.keys(tests);
  if (keys.length > 1000) keys.sort((a, b) => String(tests[a].at).localeCompare(String(tests[b].at))).slice(0, keys.length - 1000).forEach((k) => delete tests[k]);
  state.settings = await dd.invoke('settings:set', { gamingTests: tests });
  emit('settings', state.settings);
}

// ------------------------------------------------------------------ small pieces

function header(title, sub, extra = '') {
  return `<header class="g-head"><div><h2>${escapeHtml(title)}</h2>${sub ? `<p>${escapeHtml(sub)}</p>` : ''}</div>${extra}</header>`;
}

function statusBadge(status) {
  const [key, tone] = STATUS_KEYS[status] || STATUS_KEYS[L.STATUS.NOT_TESTED];
  return `<span class="g-badge g-st-${tone}">${escapeHtml(t(key))}</span>`;
}

function platformBadge(p) {
  return `<span class="g-badge g-plat">${escapeHtml(t(PLATFORM_KEYS[p] || p))}</span>`;
}

function gameIcon(entry) {
  if (entry.method === L.METHOD.EMULATION.id) return `<span class="g-disc-tile">${icon('disc', 24)}<em>${escapeHtml((entry.console || '').toUpperCase())}</em></span>`;
  return appIconHtml({ pkg: entry.pkg, name: entry.title, icon: entry.icon });
}

function noDeviceBlock() {
  return `<div class="g-empty">${icon('phone', 30)}<b>${escapeHtml(t('gNoDevice'))}</b><span>${escapeHtml(t('gNoDeviceSub'))}</span>
    <button class="btn btn-primary g-connect">${icon('usb', 15)}${escapeHtml(t('gConnectDevice'))}</button></div>`;
}

function wireConnect(scope) {
  scope.querySelectorAll('.g-connect').forEach((b) => (b.onclick = () => showConnect(true)));
}

// ------------------------------------------------------------------ Gaming Home

function renderHome(body) {
  const d = state.device;
  const games = state.serial ? libraryEntries() : [];
  const running = games.filter((g) => g.running);
  const deviceCard = state.serial && d
    ? `<div class="g-card-box"><h4>${icon('phone', 16)}${escapeHtml(t('gDeviceCard'))}</h4>
        <div class="g-big">${escapeHtml(deviceName())}</div>
        <div class="g-muted">${escapeHtml(t('gAndroidVersion', d.android || '?'))} · ${escapeHtml(d.canWindows === false ? t('gDispPhoneShort') : t('gDispWindowShort'))}</div></div>`
    : `<div class="g-card-box">${noDeviceBlock()}</div>`;
  const libCard = `<div class="g-card-box"><h4>${icon('library', 16)}${escapeHtml(t('gNavLibrary'))}</h4>
      <div class="g-big">${state.serial ? (state.appsLoading && !state.apps.length ? '…' : games.length) : '—'}</div>
      <div class="g-muted">${escapeHtml(t('gGamesInLibrary'))}</div>
      <button class="btn btn-small g-open-lib">${icon('library', 14)}${escapeHtml(t('gOpenLibrary'))}</button></div>`;
  const playingCard = `<div class="g-card-box g-wide"><h4>${icon('play', 14)}${escapeHtml(t('gPlayingNow'))}</h4>
      ${running.length ? `<div class="g-rows">${running.map((g) => `<div class="g-row" data-pkg="${escapeHtml(g.pkg)}"><div class="g-ico">${gameIcon(g)}</div>
        <div class="g-row-txt"><b>${escapeHtml(g.title)}</b><span>${escapeHtml(t('gRunsOnDevice', deviceName()))}</span></div>
        <button class="btn btn-small g-show" data-id="${escapeHtml(g.id)}">${escapeHtml(t('gShowWindow'))}</button></div>`).join('')}</div>`
    : `<div class="g-muted">${escapeHtml(t('gNothingRunning'))}</div>`}</div>`;
  const legend = Object.entries(METHOD_KEYS).map(([id, [label, sub, ic]]) => {
    const st = R.methodState(id);
    const [cls, key] = { available: [' live', 'gAvailableNow'], partial: [' partly', 'gEmuPartly'], official: [' partly', 'gViaOfficial'] }[st] || ['', 'gNotYet'];
    return `<div class="g-method${cls}" data-method="${id}" data-state="${st}"><div class="g-method-ico">${icon(ic, 18)}</div><div><b>${escapeHtml(t(label))}</b>
      <span>${escapeHtml(t(sub))}</span><em>${escapeHtml(t(key))}</em></div></div>`;
  }).join('');
  body.innerHTML = `<div class="g-hero"><div><h1>${escapeHtml(t('gHomeTitle'))}</h1><p>${escapeHtml(t('gHomeSub'))}</p></div>${icon('gamepad', 64, 'g-hero-ico')}</div>
    <div class="g-cards">${deviceCard}${libCard}${playingCard}</div>
    <h3 class="g-h3">${escapeHtml(t('gWhereRuns'))}</h3><div class="g-methods">${legend}</div>`;
  wireConnect(body);
  body.querySelector('.g-open-lib').onclick = () => show('library');
  body.querySelectorAll('.g-show').forEach((b) => (b.onclick = () => {
    const g = running.find((x) => x.id === b.dataset.id);
    if (g) play(g);
  }));
}

// ------------------------------------------------------------------ Game Library

function renderLibrary(body) {
  body.innerHTML = `${header(t('gNavLibrary'), t('gLibrarySub'), `<button class="btn btn-small g-refresh" title="${escapeHtml(t('gRefreshGames'))}">${icon('refresh', 14)}${escapeHtml(t('refresh'))}</button>`)}
    <div class="g-toolbar"><label class="g-search">${icon('search', 16)}<input type="text" spellcheck="false" autocomplete="off"></label><div class="g-chips"></div></div>
    <div class="g-lib"><div class="g-results"></div><aside class="g-details"></aside></div>`;
  const input = body.querySelector('.g-search input');
  input.placeholder = t('gSearchGames');
  input.value = query;
  input.oninput = () => {
    query = input.value;
    renderLibraryResults(body);
  };
  body.querySelector('.g-refresh').onclick = () => {
    if (!state.serial) return;
    C.loadApps(true);
    scanGames(true);
  };
  // the capability scan also lists installed packages, which tells which emulator can start the console games
  if (state.serial && !capsReady() && !caps.loading && !caps.error) scanCaps();
  if (state.serial && !gamesReady() && !games.loading && !games.error) scanGames();
  renderLibraryResults(body);
}

function renderLibraryResults(body) {
  const results = body.querySelector('.g-results');
  const details = body.querySelector('.g-details');
  const chips = body.querySelector('.g-chips');
  if (!results) return;
  body.querySelector('.g-refresh').disabled = !state.serial || state.appsLoading || games.loading;
  body.querySelector('.g-toolbar').classList.toggle('hidden', !state.serial);
  if (!state.serial) {
    chips.innerHTML = '';
    results.innerHTML = noDeviceBlock();
    details.innerHTML = '';
    details.classList.add('hidden');
    wireConnect(results);
    return;
  }
  details.classList.remove('hidden');
  if (state.appsLoading && !state.apps.length) {
    chips.innerHTML = '';
    results.innerHTML = `<div class="g-empty"><div class="spinner"></div><span>${escapeHtml(t('gLoadingGames'))}</span></div>`;
    details.innerHTML = '';
    return;
  }
  const all = libraryEntries();
  const counts = L.platformCounts(all);
  if (platform !== 'all' && !counts[platform]) platform = 'all';
  chips.innerHTML = Object.keys(counts).map((p) => `<button class="g-chip${p === platform ? ' active' : ''}" data-plat="${p}">${escapeHtml(p === 'all' ? t('gAll') : t(PLATFORM_KEYS[p] || p))}<span>${counts[p]}</span></button>`).join('');
  chips.querySelectorAll('[data-plat]').forEach((b) => (b.onclick = () => {
    platform = b.dataset.plat;
    renderLibraryResults(body);
  }));
  const list = L.filterEntries(all, { query, platform });
  if (!all.length) {
    results.innerHTML = `<div class="g-empty">${icon('gamepad', 30)}<b>${escapeHtml(t('gNoGames', deviceName()))}</b><span>${escapeHtml(t('gNoGamesHint'))}</span></div>`;
    if (games.loading) results.insertAdjacentHTML('afterbegin', `<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gFindingGames'))}</span></div>`);
  } else if (!list.length) {
    results.innerHTML = `<div class="g-empty">${icon('search', 28)}<span>${escapeHtml(t('gNoMatch'))}</span></div>`;
  } else {
    results.innerHTML = `${games.loading ? `<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gFindingGames'))}</span></div>` : ''}<div class="g-grid">${list.map((g) => `<button class="g-game${g.id === selectedId ? ' selected' : ''}" data-id="${escapeHtml(g.id)}" data-pkg="${escapeHtml(g.pkg)}">
        <div class="g-ico">${gameIcon(g)}</div>${g.running ? `<i class="g-live" title="${escapeHtml(t('gRunning'))}"></i>` : ''}
        <b>${escapeHtml(g.title)}</b><div class="g-badges">${platformBadge(g.platform)}${statusBadge(g.status)}</div></button>`).join('')}</div>`;
    results.querySelectorAll('.g-game').forEach((b) => {
      b.onclick = () => {
        selectedId = b.dataset.id;
        results.querySelectorAll('.g-game').forEach((x) => x.classList.toggle('selected', x === b));
        renderDetails(details, all.find((g) => g.id === selectedId));
      };
      b.ondblclick = () => play(all.find((g) => g.id === b.dataset.id));
    });
  }
  if (selectedId && !all.some((g) => g.id === selectedId)) selectedId = null;
  renderDetails(details, all.find((g) => g.id === selectedId) || null);
}

function field(label, value) {
  return `<div class="g-field"><dt>${escapeHtml(label)}</dt><dd>${value}</dd></div>`;
}

function renderDetails(host, g) {
  if (!g) {
    host.innerHTML = `<div class="g-empty g-empty-small">${icon('info', 24)}<span>${escapeHtml(t('gSelectGame'))}</span></div>`;
    return;
  }
  if (g.method === L.METHOD.EMULATION.id) {
    renderEmulatedDetails(host, g);
    return;
  }
  const d = state.device || {};
  const [mLabel, mSub] = METHOD_KEYS[g.method] || ['', ''];
  const r = routeOf(g);
  const where = (who) => (who === 'device' ? t('gOnDevice', g.storage.deviceName) : who === 'pc' ? t('gOnPc') : t('gUnknown'));
  host.innerHTML = `<div class="g-d-head"><div class="g-ico g-ico-big">${gameIcon(g)}</div><div><h3>${escapeHtml(g.title)}</h3>
      <div class="g-badges">${platformBadge(g.platform)}${statusBadge(g.status)}</div></div></div>
    ${R.canStart(r) ? startButton(g, 'g-play', '') : `<div class="g-note g-why" data-why="${escapeHtml(r.why)}">${escapeHtml(whyText(g, r))}</div>`}
    <dl class="g-fields">
      ${field(t('gFMethod'), `<b>${escapeHtml(t(mLabel))}</b><small>${escapeHtml(t(mSub))}</small>`)}
      ${field(t('gFRunsOn'), escapeHtml(where(r.runsOn)))}
      ${field(t('gFEncodedOn'), escapeHtml(where(r.encodedOn)))}
      ${field(t('gFStatus'), `${escapeHtml(t(STATUS_KEYS[g.status][0]))}<small>${escapeHtml(g.statusSource === L.STATUS_SOURCE.INSTALLED_NATIVE ? t('gSrcInstalled', g.storage.deviceName) : '')}</small>`)}
      ${field(t('gFDisplay'), escapeHtml(g.display === 'window' ? t('gDispWindow') : t('gDispPhone', d.android || '?')))}
      ${field(t('gFLaunch'), escapeHtml(startText(g, r)))}
      ${field(t('gFStorage'), `${escapeHtml(g.storage.deviceName)}<small>${escapeHtml(g.storage.location)}</small>`)}
      ${field(t('gFArch'), escapeHtml(g.cpuArch || t('gNotReported')))}
      ${field(t('gFKeyboard'), escapeHtml(g.controls.keyboardMouse === 'saved' ? t('gKbSaved') : t('gKbAvailable')))}
      ${field(t('gFGamepad'), escapeHtml(t('gPadFromWindow')))}
    </dl>`;
  const btn = host.querySelector('.g-play');
  if (btn) btn.onclick = () => play(g);
}

function fmtSize(bytes) {
  if (!bytes) return '';
  return bytes >= 1073741824 ? `${(bytes / 1073741824).toFixed(2)} GB` : `${Math.round(bytes / 1048576)} MB`;
}

function testSourceText(g) {
  if (g.statusSource !== L.STATUS_SOURCE.TESTED_BY_YOU || !g.test) return t('gSrcNotTested');
  const emu = (K.EMULATORS.find((e) => e.id === g.test.emulator) || {}).name || '?';
  const when = g.test.at ? new Date(g.test.at).toLocaleDateString() : '';
  return t(g.test.result === L.TEST.WORKS ? 'gSrcWorks' : 'gSrcFails', emu, when);
}

function identifiedKey(g) {
  if (g.identifiedBy === 'folder') return 'gIdFolder';
  if (g.identifiedBy === 'xex-folder') return 'gIdXexFolder';
  if (g.identifiedBy === 'ps3-folder') return 'gIdPs3Folder';
  return { ps2: 'gIdDisc', ps3: 'gIdDiscPs3', xbox: 'gIdDiscXbox', x360: 'gIdDiscX360' }[g.console] || 'gIdDisc';
}

function renderEmulatedDetails(host, g) {
  const d = state.device || {};
  const [mLabel] = METHOD_KEYS[g.method];
  const r = routeOf(g);
  const emuName = g.emulator ? g.emulator.name : null;
  let action;
  if (R.canStart(r)) {
    action = startButton(g, 'g-play', '');
    if (r.action === R.ACTION.TRY && g.status === L.STATUS.NOT_TESTED) action += `<div class="g-muted g-small">${escapeHtml(t('gTryNote', emuName))}</div>`;
  } else {
    action = `<div class="g-note g-why" data-why="${escapeHtml(r.why)}">${escapeHtml(whyText(g, r))}</div>`;
    if (r.next === 'console-page') {
      const page = CONSOLE_PAGE[g.console] || 'playstation';
      action += `<button class="btn btn-small g-go-ps">${icon(page === 'xbox' ? 'gamepad' : 'disc', 14)}${escapeHtml(t(page === 'xbox' ? 'gNavXbox' : 'gNavPlaystation'))}</button>`;
    }
  }
  const testBtns = g.emulator ? `<div class="g-test"><span>${escapeHtml(t('gDidItWork'))}</span>
      <button class="btn btn-small g-t-works${g.test && g.test.result === 'works' ? ' active' : ''}">${icon('check', 13)}${escapeHtml(t('gItWorks'))}</button>
      <button class="btn btn-small g-t-fails${g.test && g.test.result === 'fails' ? ' active' : ''}">${icon('close', 13)}${escapeHtml(t('gItFails'))}</button>
      ${g.test ? `<button class="btn btn-small g-t-clear">${escapeHtml(t('gClearResult'))}</button>` : ''}</div>` : '';
  host.innerHTML = `<div class="g-d-head"><div class="g-ico g-ico-big">${gameIcon(g)}</div><div><h3>${escapeHtml(g.title)}</h3>
      <div class="g-badges">${platformBadge(g.platform)}${statusBadge(g.status)}</div></div></div>
    ${action}${testBtns}
    <dl class="g-fields">
      ${field(t('gFMethod'), `<b>${escapeHtml(t(mLabel))}</b><small>${escapeHtml(emuName ? t('gEmuRunsIn', emuName, g.storage.deviceName) : t('gEmuNone'))}</small>`)}
      ${field(t('gFRunsOn'), escapeHtml(t('gOnDevice', g.storage.deviceName)))}
      ${field(t('gFEncodedOn'), escapeHtml(t('gOnDevice', g.storage.deviceName)))}
      ${field(t('gFStatus'), `${escapeHtml(t(STATUS_KEYS[g.status][0]))}<small>${escapeHtml(testSourceText(g))}</small>`)}
      ${field(t('gFLaunch'), escapeHtml(startText(g, r)))}
      ${field(t('gFConsole'), escapeHtml((K.CONSOLES.find((c) => c.id === g.console) || {}).name || ''))}
      ${field(t(g.console === 'ps2' ? 'gFDiscId' : 'gFTitleId'), escapeHtml(g.discId || t('gNotReported')))}
      ${g.fileTitle && g.fileTitle !== g.title ? field(t('gFFileName'), escapeHtml(g.fileTitle)) : ''}
      ${field(t('gFIdentified'), escapeHtml(t(identifiedKey(g))))}
      ${field(t('gFDisplay'), escapeHtml(g.display === 'window' ? t('gDispWindow') : t('gDispPhone', d.android || '?')))}
      ${field(t('gFStorage'), `${escapeHtml(g.storage.deviceName)}${g.storage.size ? ` · ${escapeHtml(fmtSize(g.storage.size))}` : ''}<small class="g-path">${escapeHtml(g.storage.location)}</small>`)}
      ${field(t('gFKeyboard'), escapeHtml(t('gKbEmu')))}
      ${field(t('gFGamepad'), escapeHtml(t('gPadFromWindow')))}
    </dl>`;
  const btn = host.querySelector('.g-play');
  if (btn) btn.onclick = () => play(g);
  const go = host.querySelector('.g-go-ps');
  if (go) go.onclick = () => show(CONSOLE_PAGE[g.console] || 'playstation');
  const wire = (sel, result) => {
    const b = host.querySelector(sel);
    if (b) b.onclick = () => recordTest(g, result);
  };
  wire('.g-t-works', L.TEST.WORKS);
  wire('.g-t-fails', L.TEST.FAILS);
  wire('.g-t-clear', null);
}

// ------------------------------------------------------------------ Android Gaming

function renderAndroid(body) {
  if (!state.serial || !state.device) {
    body.innerHTML = header(t('gNavAndroid'), t('gAndroidSub')) + noDeviceBlock();
    wireConnect(body);
    return;
  }
  const d = state.device;
  const yn = (v) => escapeHtml(v ? t('yes') : t('no'));
  const games = libraryEntries();
  const facts = [
    [t('gFMaker'), escapeHtml([d.manufacturer, d.brand && d.brand !== d.manufacturer ? d.brand : ''].filter(Boolean).join(' · ') || t('gNotReported'))],
    [t('gFModel'), escapeHtml(d.model || t('gNotReported'))],
    [t('gFAndroid'), escapeHtml(d.android ? `${d.android}${d.sdk ? ` (API ${d.sdk})` : ''}` : t('gNotReported'))],
    [t('gFArch'), escapeHtml(d.abi || t('gNotReported'))],
    [t('gFScreen'), escapeHtml(d.width && d.height ? `${d.width} × ${d.height}${d.density ? ` · ${d.density} dpi` : ''}` : t('gNotReported'))],
    [t('gFAppsInWindows'), yn(d.canWindows !== false)],
    [t('gFDeviceAudio'), yn(!!d.canAudio)],
    [t('gFTvBox'), yn(!!d.isTv)],
  ];
  body.innerHTML = `${header(t('gNavAndroid'), t('gAndroidSub'), `<button class="btn btn-small g-mirror">${icon('phone', 14)}${escapeHtml(t('gOpenPhoneScreen'))}</button>`)}
    <div class="g-card-box"><h4>${icon('phone', 16)}${escapeHtml(deviceName())}</h4><dl class="g-fields g-fields-2">${facts.map(([k, v]) => field(k, v)).join('')}</dl></div>
    <div class="g-caps-host"></div>
    <h3 class="g-h3">${escapeHtml(t('gAndroidGames'))}</h3>
    ${games.length ? `<div class="g-rows">${games.map((g) => `<div class="g-row" data-pkg="${escapeHtml(g.pkg)}"><div class="g-ico">${gameIcon(g)}</div>
        <div class="g-row-txt"><b>${escapeHtml(g.title)}</b><span>${escapeHtml(g.controls.keyboardMouse === 'saved' ? t('gKbSaved') : t('gMAndroid'))}</span></div>
        ${g.running ? `<i class="g-live" title="${escapeHtml(t('gRunning'))}"></i>` : ''}
        ${startButton(g, 'g-row-play')}</div>`).join('')}</div>`
    : `<div class="g-muted">${escapeHtml(state.appsLoading ? t('gLoadingGames') : t('gNoGames', deviceName()))}</div>`}`;
  body.querySelector('.g-mirror').onclick = () => C.openMirror();
  renderCapsCard(body.querySelector('.g-caps-host'));
  body.querySelectorAll('.g-row-play').forEach((b) => (b.onclick = () => play(games.find((g) => g.id === b.dataset.id))));
}

// ------------------------------------------------------------------ device capability scan (A1)

function resetCaps() {
  caps.serial = null;
  caps.data = null;
  caps.loading = false;
  caps.error = null;
}

async function scanCaps(force = false) {
  const serial = state.serial;
  if (!serial) return null;
  if (!force && caps.serial === serial && (caps.data || caps.loading)) return caps.data;
  caps.serial = serial;
  caps.loading = true;
  caps.error = null;
  if (force) caps.data = null;
  try {
    const data = await dd.invoke('device:caps', serial);
    if (caps.serial === serial) caps.data = data;
  } catch (e) {
    if (caps.serial === serial) caps.error = e.message || String(e);
  }
  if (caps.serial === serial) caps.loading = false;
  emit('gaming-data');
  if (root && ['android', 'playstation', 'xbox'].includes(current)) show(current);
  else if (root && current === 'library') refresh();
  return caps.data;
}

function capsReady() {
  return caps.serial === state.serial && caps.data ? caps.data : null;
}

// ------------------------------------------------------------------ console games on the device (A2, A4)

function resetGames() {
  games.serial = null;
  games.data = null;
  games.loading = false;
  games.error = null;
}

function gamesReady() {
  return games.serial === state.serial && games.data ? games.data : null;
}

async function scanGames(force = false) {
  const serial = state.serial;
  if (!serial) return null;
  if (!force && games.serial === serial && (games.data || games.loading)) return games.data;
  games.serial = serial;
  games.loading = true;
  games.error = null;
  if (root && ['library', 'playstation', 'xbox'].includes(current)) refresh();
  try {
    const data = await dd.invoke('games:scan', serial);
    if (games.serial === serial) games.data = data;
  } catch (e) {
    if (games.serial === serial) games.error = e.message || String(e);
  }
  if (games.serial === serial) games.loading = false;
  emit('gaming-data');
  if (root && ['library', 'playstation', 'xbox', 'home'].includes(current)) refresh();
  return games.data;
}

function fmtGB(mb) {
  return mb == null ? null : `${(mb / 1024).toFixed(mb >= 10240 ? 0 : 1)} GB`;
}

function capsFacts(c) {
  const soc = c.soc || {};
  const chip = [soc.manufacturer, soc.model].filter(Boolean).join(' ') || soc.platform || soc.hardware;
  const v = c.vulkan && c.vulkan.version;
  return [
    [t('gCapChip'), chip || null],
    [t('gCapGpu'), c.gpu ? c.gpu.renderer : null],
    [t('gCapVulkan'), v ? `${v.major}.${v.minor}` : c.vulkan && c.vulkan.supported === false ? t('gCapNoVulkan') : null],
    [t('gCapRam'), fmtGB(c.ramMB)],
    [t('gCapAbi'), c.abis && c.abis.length ? c.abis.join(', ') : null],
    [t('gCapArmv81'), c.armv81 == null ? null : c.armv81 ? t('yes') : t('no')],
    [t('gCapAndroid'), c.release ? `${c.release}${c.sdk ? ` (API ${c.sdk})` : ''}` : null],
    [t('gCapStorage'), c.storage ? t('gCapFreeOf', fmtGB(c.storage.freeMB), fmtGB(c.storage.totalMB)) : null],
  ];
}

function renderCapsCard(host) {
  if (!host) return;
  const c = capsReady();
  if (!c && !caps.loading && !caps.error) scanCaps();
  const head = `<h4>${icon('gauge', 16)}${escapeHtml(t('gCapTitle'))}</h4>`;
  const btn = `<button class="btn btn-small g-rescan">${icon('refresh', 14)}${escapeHtml(t('gRescan'))}</button>`;
  if (caps.loading || (!c && !caps.error)) {
    host.innerHTML = `<div class="g-card-box">${head}<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gScanning'))}</span></div></div>`;
    return;
  }
  if (caps.error) {
    host.innerHTML = `<div class="g-card-box">${head}<div class="g-note">${escapeHtml(t('gScanFailed', caps.error))}</div>${btn}</div>`;
  } else {
    host.innerHTML = `<div class="g-card-box">${head}<dl class="g-fields g-fields-2">${capsFacts(c).map(([k, v]) => field(k, escapeHtml(v == null ? t('gNotReported') : v))).join('')}</dl>
      <p class="g-muted g-small">${escapeHtml(t('gCapNote'))}</p>${btn}</div>`;
  }
  host.querySelector('.g-rescan').onclick = () => scanCaps(true);
}

// ------------------------------------------------------------------ PlayStation / Xbox on the Android device (A1)

const READY_KEYS = {
  ready: ['gRdReady', 'ok'],
  try: ['gRdTry', 'warn'],
  get: ['gRdGet', 'none'],
  below: ['gRdBelow', 'bad'],
  unknown: ['gRdUnknown', 'none'],
  'no-scan': ['gRdNoScan', 'none'],
  impossible: ['gRdImpossible', 'bad'],
};
const VERDICT_KEYS = { meets: ['gVMeets', 'ok'], below: ['gVBelow', 'bad'], unknown: ['gVUnknown', 'none'] };
const FILE_KEYS = { [K.FILES.PS2_BIOS]: 'gFilesPs2', [K.FILES.PS3_FIRMWARE]: 'gFilesPs3', [K.FILES.XBOX_SYSTEM]: 'gFilesXbox', [K.FILES.NONE]: 'gFilesNone' };
const CHECK_KEYS = { android: 'gChkAndroid', arm64: 'gChkArm64', armv81: 'gChkArmv81', vulkan: 'gChkVulkan', ram: 'gChkRam', gpu: 'gChkGpu' };

function badge(key, tone) {
  return `<span class="g-badge g-st-${tone}">${escapeHtml(t(key))}</span>`;
}

function checkChip(c) {
  const mark = c.ok === true ? 'ok' : c.ok === false ? 'bad' : 'none';
  const sym = c.ok === true ? '✓' : c.ok === false ? '✗' : '?';
  const have = c.have ? ` · ${c.have}` : '';
  return `<span class="g-chk g-chk-${mark}" title="${escapeHtml(t(CHECK_KEYS[c.key] || c.key, c.need))}${escapeHtml(have)}">${sym} ${escapeHtml(t(CHECK_KEYS[c.key] || c.key, c.need))}</span>`;
}

function emulatorRow(e, showFiles = false) {
  const em = e.emulator;
  const [vk, vt] = VERDICT_KEYS[e.verdict];
  const badges = [
    e.installed ? badge('gInstalled', 'ok') : badge('gNotInstalled', 'none'),
    capsReady() ? badge(em.req ? vk : 'gVNoReq', em.req ? vt : 'none') : '',
    em.maturity === 'experimental' ? badge('gExperimental', 'warn') : '',
    e.recommended === true ? badge('gVRecommended', 'ok') : '',
  ].join('');
  const checks = e.checks.length ? `<div class="g-chks">${e.checks.map(checkChip).join('')}</div>` : '';
  const action = optionButtons(R.emulatorActions(e), 'g-emu-open');
  let note = !e.installed && e.verdict === 'below' ? `<div class="g-muted g-small">${escapeHtml(t('gBelowNote'))}</div>` : '';
  if (showFiles) note += `<div class="g-muted g-small">${escapeHtml(t(FILE_KEYS[em.files]))}</div>`;
  return `<div class="g-emu"><div class="g-emu-main"><div class="g-emu-name"><b>${escapeHtml(em.name)}</b>${em.license ? `<small>${escapeHtml(t('gOpenSource', em.license))}</small>` : ''}</div>
      <div class="g-badges g-badges-left">${badges}</div>${checks}${note}</div><div class="g-emu-actions">${action}</div></div>`;
}

// Buttons for a console-page row, from route.js. Each is registered so one click handler runs it (runOption).
const OPTION_CLS = { [R.OPTION.OPEN_PAGE]: 'g-rm-web', [R.OPTION.INSTALL]: 'g-emu-play', [R.OPTION.WEBSITE]: 'g-emu-web' };
const OPTION_ICON = { [R.OPTION.OPEN]: 'play', [R.OPTION.OPEN_PAGE]: 'play', [R.OPTION.INSTALL]: 'download', [R.OPTION.WEBSITE]: 'external' };
let optionSeq = 0;
const options = new Map();

function optionButtons(actions, openCls) {
  return actions.map((a) => {
    const id = `o${++optionSeq}`;
    options.set(id, a);
    const cls = a.kind === R.OPTION.OPEN ? openCls : OPTION_CLS[a.kind];
    return `<button class="btn btn-small${a.primary ? ' btn-primary' : ''} ${cls}" data-opt="${id}" data-kind="${a.kind}"${a.pkg ? ` data-pkg="${escapeHtml(a.pkg)}"` : ''}${a.url ? ` data-url="${escapeHtml(a.url)}"` : ''}${a.kind === R.OPTION.OPEN ? ` data-game="${a.game ? '1' : '0'}"` : ''}>${icon(OPTION_ICON[a.kind], 13)}${escapeHtml(t(a.label))}</button>`;
  }).join('');
}

function runOption(a) {
  if (!a) return;
  if (a.kind === R.OPTION.OPEN) C.openApp(a.pkg, 'auto', { game: !!a.game, name: a.name });
  else if (a.kind === R.OPTION.OPEN_PAGE) C.openWebSearch(a.url, { game: true, name: a.name });
  else if (a.kind === R.OPTION.INSTALL) C.openWebSearch(K.playStoreUrl(a.pkg));
  else if (a.kind === R.OPTION.WEBSITE) dd.invoke('shell:external', a.url);
}

const RM_METHOD = { 'remote-play': ['gMRemote', 'ok'], cloud: ['gMCloud', 'ok'], companion: ['gRmCompanion', 'none'] };

// One official way to reach an impossible console (T11): what it is, what it needs, and a real action
function remoteRow(o) {
  const [mk, mt] = RM_METHOD[o.method];
  const badges = [badge(mk, mt), o.kind === 'app' ? (o.installed ? badge('gInstalled', 'ok') : badge('gNotInstalled', 'none')) : badge('gRmInBrowser', 'none')].join('');
  const action = optionButtons(R.remoteActions(o), 'g-rm-open');
  const lines = [o.what && `<div class="g-small">${escapeHtml(t(o.what))}</div>`, o.needs && `<div class="g-muted g-small">${escapeHtml(t('gRmNeeds', t(o.needs)))}</div>`, o.note && `<div class="g-muted g-small">${escapeHtml(t(o.note))}</div>`,
    o.androidOk === false && `<div class="g-note g-rm-old">${escapeHtml(t('gRmOldAndroid', (state.device && state.device.android) || (capsReady() && capsReady().release) || '?'))}</div>`].filter(Boolean).join('');
  return `<div class="g-emu${o.optional ? ' g-rm-optional' : ''}" data-rm="${escapeHtml(o.id)}"><div class="g-emu-main"><div class="g-emu-name"><b>${escapeHtml(o.name)}</b>${o.kind === 'web' ? `<small>${escapeHtml(o.url.replace(/^https:\/\/www\./, ''))}</small>` : ''}</div>
      <div class="g-badges g-badges-left">${badges}</div>${lines}</div><div class="g-emu-actions">${action}</div></div>`;
}

function consoleCard(r) {
  const con = r.console;
  const [rk, rt] = READY_KEYS[r.status];
  if (r.status === 'impossible') {
    const opts = K.remoteOptions(con.alternative, capsReady(), state.apps);
    return `<div class="g-con g-con-off"><div class="g-con-head"><h3>${escapeHtml(con.name)}</h3>${badge(rk, rt)}</div>
      <p class="g-muted">${escapeHtml(t(con.alternative === 'ps-remote' ? 'gAltPs' : 'gAltXbox'))}</p>
      <div class="g-emus g-remote">${opts.map(remoteRow).join('')}</div>
      <p class="g-muted g-small">${icon('info', 13)} ${escapeHtml(t('gRmBlack'))}</p></div>`;
  }
  // System files: one line for the console when every emulator needs the same, otherwise one line per emulator
  const kinds = [...new Set(r.emulators.map((e) => e.emulator.files))];
  const files = kinds.length === 1 ? `<p class="g-muted g-small">${icon('info', 13)} ${escapeHtml(t(FILE_KEYS[kinds[0]]))}</p>` : '';
  return `<div class="g-con"><div class="g-con-head"><h3>${escapeHtml(con.name)}</h3>${badge(rk, rt)}</div>
    <div class="g-emus">${r.emulators.map((e) => emulatorRow(e, kinds.length > 1)).join('')}</div>${files}
    ${GAME_CONSOLES.includes(con.id) ? gamesBlock(con.id) : ''}</div>`;
}

const GAMES_SHOWN = 6;
const NO_GAMES_KEY = { ps2: 'gNoPs2Games', ps3: 'gNoPs3Games', xbox: 'gNoXboxGames', x360: 'gNoX360Games' };

// Games of one console found on the device, on its console card
function gamesBlock(consoleId) {
  const launchers = launchersFor(consoleId);
  const g = gamesReady();
  const head = `<div class="g-games-head"><h4>${icon('library', 15)}${escapeHtml(t('gConsoleGames', CONSOLE_SHORT[consoleId], deviceName()))}</h4>
    <button class="btn btn-small g-find-games"${games.loading ? ' disabled' : ''}>${icon('refresh', 13)}${escapeHtml(t('gFindAgain'))}</button></div>`;
  const wrap = (inner) => `<div class="g-games" data-console="${consoleId}">${head}${inner}</div>`;
  if (games.loading) return wrap(`<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gFindingGames'))}</span></div>`);
  if (games.error) return wrap(`<div class="g-note">${escapeHtml(t('gFindFailed', games.error))}</div>`);
  if (!g) return wrap('');
  const entries = consoleEntries(consoleId);
  const chooser = launchers.length > 1
    ? `<label class="g-emu-pick">${escapeHtml(t('gStartWith'))}<select class="g-emu-select" data-console="${consoleId}">${launchers.map((l) => `<option value="${escapeHtml(l.id)}">${escapeHtml(l.name)}</option>`).join('')}</select></label>`
    : '';
  let bios = '';
  if (consoleId === 'ps2') {
    const found = (g.bios && g.bios.ps2) || [];
    bios = found.length
      ? `<div class="g-bios g-bios-ok">${icon('check', 14)}<div><b>${escapeHtml(t('gBiosFound', found.length))}</b><span class="g-path">${escapeHtml(found.map((b) => b.path).join(' · '))}</span><span>${escapeHtml(t('gBiosPoint'))}</span></div></div>`
      : `<div class="g-bios g-bios-none">${icon('info', 14)}<div><b>${escapeHtml(t('gBiosMissing'))}</b><span>${escapeHtml(t('gBiosHow'))}</span></div></div>`;
  } else if (consoleId === 'ps3') {
    // PS3 system software (PS3UPDAT.PUP): only reported, installed inside the emulator
    const found = (g.firmware && g.firmware.ps3) || [];
    const versions = [...new Set(found.map((f) => f.version).filter(Boolean))].join(', ');
    bios = found.length
      ? `<div class="g-bios g-bios-ok">${icon('check', 14)}<div><b>${escapeHtml(versions ? t('gPupFound', versions) : t('gPupFoundNoVer'))}</b><span class="g-path">${escapeHtml(found.map((f) => f.path).join(' · '))}</span><span>${escapeHtml(t('gPupInstall'))}</span></div></div>`
      : `<div class="g-bios g-bios-none">${icon('info', 14)}<div><b>${escapeHtml(t('gPupMissing'))}</b><span>${escapeHtml(t('gPupHow'))}</span>
          <button class="btn btn-small g-pup-page">${icon('external', 13)}${escapeHtml(t('gPupPage'))}</button></div></div>`;
  }
  const list = entries.length
    ? `<div class="g-rows">${entries.slice(0, GAMES_SHOWN).map((e) => `<div class="g-row"><div class="g-ico">${gameIcon(e)}</div>
        <div class="g-row-txt"><b>${escapeHtml(e.title)}</b><span>${escapeHtml([e.discId, fmtSize(e.storage.size)].filter(Boolean).join(' · '))}</span></div>
        ${statusBadge(e.status)}${e.running ? `<i class="g-live" title="${escapeHtml(t('gRunning'))}"></i>` : ''}
        ${startButton(e, 'g-game-play')}</div>`).join('')}</div>
      ${entries.length > GAMES_SHOWN ? `<button class="btn btn-small g-all-games" data-console="${consoleId}">${escapeHtml(t('gShowAllGames', entries.length))}</button>` : ''}`
    : `<div class="g-muted">${escapeHtml(t(NO_GAMES_KEY[consoleId], deviceName()))}</div>`;
  const noEmu = entries.length && !launchers.length ? `<div class="g-note">${escapeHtml(t('gNoEmulatorFor', CONSOLE_SHORT[consoleId]))}</div>` : '';
  const skipped = consoleId === 'ps2' && g.skipped && g.skipped.limit ? `<div class="g-muted g-small">${escapeHtml(t('gScanLimit', g.skipped.limit))}</div>` : '';
  return wrap(`${chooser}${noEmu}${list}${skipped}${bios}
    <p class="g-muted g-small">${icon('drive', 13)} ${escapeHtml(t('gAddGamesTip'))}</p>`);
}

function wireGames(body) {
  body.querySelectorAll('.g-find-games').forEach((b) => (b.onclick = () => scanGames(true)));
  body.querySelectorAll('.g-pup-page').forEach((b) => (b.onclick = () => dd.invoke('shell:external', PS3_SYSTEM_SOFTWARE_URL)));
  body.querySelectorAll('.g-emu-select').forEach((sel) => {
    const consoleId = sel.dataset.console;
    sel.value = (launchersFor(consoleId)[0] || {}).id || '';
    sel.onchange = async () => {
      state.settings = await dd.invoke('settings:set', { gamingEmulators: { ...(state.settings.gamingEmulators || {}), [consoleId]: sel.value } });
      emit('settings', state.settings);
    };
  });
  const entries = GAME_CONSOLES.flatMap(consoleEntries);
  body.querySelectorAll('.g-game-play').forEach((b) => (b.onclick = () => play(entries.find((e) => e.id === b.dataset.id))));
  body.querySelectorAll('.g-all-games').forEach((b) => (b.onclick = () => {
    platform = CONSOLE_PLATFORM[b.dataset.console];
    show('library');
  }));
}

function renderConsoles(body, family) {
  options.clear(); // the buttons of the previous render are gone
  const title = t(family === 'playstation' ? 'gNavPlaystation' : 'gNavXbox');
  if (!state.serial || !state.device) {
    body.innerHTML = header(title, t('gConsolesSub')) + noDeviceBlock();
    wireConnect(body);
    return;
  }
  const c = capsReady();
  if (!c && !caps.loading && !caps.error) scanCaps();
  const scanLine = caps.loading
    ? `<div class="g-inline-load"><div class="spinner spinner-small"></div><span>${escapeHtml(t('gScanning'))}</span></div>`
    : caps.error
      ? `<div class="g-note">${escapeHtml(t('gScanFailed', caps.error))}</div>`
      : `<div class="g-scanline">${icon('phone', 15)}<span>${escapeHtml(t('gCheckedOn', deviceName()))}${c && c.gpu ? ` · ${escapeHtml(c.gpu.renderer)}` : ''}${c && c.ramMB ? ` · ${escapeHtml(fmtGB(c.ramMB))}` : ''}</span></div>`;
  const cards = K.consolesFor(family).map((con) => consoleCard(K.consoleReadiness(con.id, c, state.apps))).join('');
  body.innerHTML = `${header(title, t('gConsolesSub'), `<button class="btn btn-small g-rescan">${icon('refresh', 14)}${escapeHtml(t('gRescan'))}</button>`)}
    <div class="g-howruns">${icon('disc', 18)}<div><b>${escapeHtml(t('gMEmulation'))} · ${escapeHtml(t('gRunsOnDevice', deviceName()))}</b><span>${escapeHtml(t('gConsolesHow'))}</span></div></div>
    ${scanLine}
    <div class="g-cons">${cards}</div>
    <p class="g-legal">${icon('lock', 13)} ${escapeHtml(t('gLegalNote'))}</p>`;
  body.querySelector('.g-rescan').disabled = caps.loading;
  body.querySelector('.g-rescan').onclick = () => scanCaps(true);
  // emulators, and (T11) the makers' own Remote Play / Cloud gaming: every button runs the action route.js gave it
  body.querySelectorAll('[data-opt]').forEach((b) => (b.onclick = () => runOption(options.get(b.dataset.opt))));
  if (!gamesReady() && !games.loading && !games.error) scanGames();
  wireGames(body);
}

// ------------------------------------------------------------------ Settings

function renderSettings(body) {
  const hints = !!state.settings.gameHints;
  body.innerHTML = `${header(t('gNavSettings'), t('gSettingsSub'))}
    <div class="g-card-box g-settings">
      <label class="set-check"><input type="checkbox" class="g-hints" ${hints ? 'checked' : ''}><span class="switch"></span><span>${escapeHtml(t('gameHints'))}</span></label>
      <p class="g-muted">${escapeHtml(t('gSettingsNote'))}</p>
      <div class="g-actions"><button class="btn btn-small g-set-windows">${icon('gear', 14)}${escapeHtml(t('gOpenWindowSettings'))}</button>
        <button class="btn btn-small g-set-video">${icon('screen', 14)}${escapeHtml(t('gOpenVideoSettings'))}</button></div>
    </div>`;
  body.querySelector('.g-hints').onchange = async (e) => {
    state.settings = await dd.invoke('settings:set', { gameHints: e.target.checked });
    emit('settings', state.settings);
  };
  body.querySelector('.g-set-windows').onclick = () => import('./settings.js').then((m) => m.openSettings('windowsTab'));
  body.querySelector('.g-set-video').onclick = () => import('./settings.js').then((m) => m.openSettings('videoTab'));
}

// ------------------------------------------------------------------ planned sections (no buttons)

function renderPlanned(body, id) {
  const p = PLANNED[id];
  const label = (SECTIONS.find(([s]) => s === id) || [])[2];
  const methods = p.methods.map((m) => {
    const [l, sub, ic] = METHOD_KEYS[m];
    return `<div class="g-method"><div class="g-method-ico">${icon(ic, 18)}</div><div><b>${escapeHtml(t(l))}</b><span>${escapeHtml(t(sub))}</span></div></div>`;
  }).join('');
  body.innerHTML = `${header(t(label), '')}
    <div class="g-planned"><span class="g-badge g-st-none">${escapeHtml(t('gNotYet'))}</span>
      <p>${escapeHtml(t(p.text))}</p>
      ${methods ? `<h4>${escapeHtml(t('gHowItWillRun'))}</h4><div class="g-methods g-methods-1">${methods}</div>` : ''}
      <p class="g-muted">${escapeHtml(t('gComingLater'))}</p></div>`;
}
