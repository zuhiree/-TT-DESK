// TT Desk Gaming — Gaming Center window.
// Working sections: Gaming Home, Game Library, Android Gaming, Settings.
// Sections that are not built yet show an honest "not available yet" page with no buttons.
import { state, on, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import * as C from '../controller.js';
import { showConnect } from './connect.js';
import * as L from '../gaming/library.js';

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
  playstation: { text: 'gPlanPlaystation', methods: ['remote-play', 'emulation'], tasks: 'T11 · T13' },
  xbox: { text: 'gPlanXbox', methods: ['remote-play', 'cloud', 'emulation'], tasks: 'T11 · T13' },
  retro: { text: 'gPlanRetro', methods: ['emulation'], tasks: 'T12' },
  live: { text: 'gPlanLive', methods: [], tasks: 'T07 · T08 · T09 · T10' },
  storage: { text: 'gPlanStorage', methods: [], tasks: 'T05 · T17' },
  controllers: { text: 'gPlanControllers', methods: [], tasks: 'T02 · T03' },
  performance: { text: 'gPlanPerformance', methods: [], tasks: 'T06' },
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
    offs.forEach((off) => off());
    offs = [];
    win = null;
    root = null;
  };
  root.querySelectorAll('[data-sec]').forEach((b) => (b.onclick = () => show(b.dataset.sec)));
  runningSig = runningPkgs().join(',');
  offs = [
    on('apps', () => refresh()),
    on('device-selected', () => refresh()),
    on('device-deselected', () => {
      selectedId = null;
      refresh();
    }),
    on('settings', () => current === 'settings' && refresh()),
    on('app-icon', ({ pkg, url }) => {
      if (!root) return;
      root.querySelectorAll(`[data-pkg="${CSS.escape(pkg)}"] .g-ico`).forEach((el) => (el.innerHTML = `<img class="app-img" src="${escapeHtml(url)}" alt="" draggable="false">`));
    }),
    // Re-render only when the set of running games changes (focus changes also emit this event)
    on('windows-changed', () => {
      const sig = runningPkgs().join(',');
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
  if (current === 'home') renderHome(body);
  else if (current === 'library') renderLibrary(body);
  else if (current === 'android') renderAndroid(body);
  else if (current === 'settings') renderSettings(body);
  else renderPlanned(body, current);
}

function refresh() {
  if (!root) return;
  const body = root.querySelector('.g-body');
  if (current === 'library') renderLibraryResults(body);
  else if (current === 'home' || current === 'android' || current === 'settings') show(current);
}

// ------------------------------------------------------------------ data

function runningPkgs() {
  const wm = C.windowManager();
  if (!wm) return [];
  return [...new Set(wm.windows.filter((w) => w.kind === 'stream' && !w.closed && w.pkg).map((w) => w.pkg))].sort();
}

function libraryEntries() {
  return L.buildAndroidLibrary(state.apps, {
    isGame: C.isGameApp,
    serial: state.serial,
    device: state.device,
    profiles: state.profiles,
    runningPkgs: runningPkgs(),
  });
}

function deviceName() {
  const d = state.device || {};
  return d.model || state.serial || '';
}

function play(entry) {
  if (!L.canPlay(entry, { connectedSerial: state.serial })) return;
  if (entry.launch.kind === L.LAUNCH.ANDROID_APP) C.openApp(entry.launch.pkg);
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
    const live = id === L.METHOD.ANDROID_NATIVE.id;
    return `<div class="g-method${live ? ' live' : ''}"><div class="g-method-ico">${icon(ic, 18)}</div><div><b>${escapeHtml(t(label))}</b>
      <span>${escapeHtml(t(sub))}</span><em>${escapeHtml(live ? t('gAvailableNow') : t('gNotYet'))}</em></div></div>`;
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
    if (state.serial) C.loadApps(true);
  };
  renderLibraryResults(body);
}

function renderLibraryResults(body) {
  const results = body.querySelector('.g-results');
  const details = body.querySelector('.g-details');
  const chips = body.querySelector('.g-chips');
  if (!results) return;
  body.querySelector('.g-refresh').disabled = !state.serial || state.appsLoading;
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
  } else if (!list.length) {
    results.innerHTML = `<div class="g-empty">${icon('search', 28)}<span>${escapeHtml(t('gNoMatch'))}</span></div>`;
  } else {
    results.innerHTML = `<div class="g-grid">${list.map((g) => `<button class="g-game${g.id === selectedId ? ' selected' : ''}" data-id="${escapeHtml(g.id)}" data-pkg="${escapeHtml(g.pkg)}">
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
  const d = state.device || {};
  const [mLabel, mSub] = METHOD_KEYS[g.method] || ['', ''];
  const playable = L.canPlay(g, { connectedSerial: state.serial });
  const where = (who) => (who === 'device' ? t('gOnDevice', g.storage.deviceName) : who === 'pc' ? t('gOnPc') : t('gUnknown'));
  host.innerHTML = `<div class="g-d-head"><div class="g-ico g-ico-big">${gameIcon(g)}</div><div><h3>${escapeHtml(g.title)}</h3>
      <div class="g-badges">${platformBadge(g.platform)}${statusBadge(g.status)}</div></div></div>
    ${playable
      ? `<button class="btn btn-primary g-play">${icon('play', 15)}${escapeHtml(g.running ? t('gShowWindow') : t('gPlay'))}</button>`
      : `<div class="g-note">${escapeHtml(t('gCannotPlay'))}</div>`}
    <dl class="g-fields">
      ${field(t('gFMethod'), `<b>${escapeHtml(t(mLabel))}</b><small>${escapeHtml(t(mSub))}</small>`)}
      ${field(t('gFRunsOn'), escapeHtml(where(g.runsOn)))}
      ${field(t('gFEncodedOn'), escapeHtml(where(g.encodedOn)))}
      ${field(t('gFStatus'), `${escapeHtml(t(STATUS_KEYS[g.status][0]))}<small>${escapeHtml(g.statusSource === L.STATUS_SOURCE.INSTALLED_NATIVE ? t('gSrcInstalled', g.storage.deviceName) : '')}</small>`)}
      ${field(t('gFDisplay'), escapeHtml(g.display === 'window' ? t('gDispWindow') : t('gDispPhone', d.android || '?')))}
      ${field(t('gFLaunch'), escapeHtml(g.running ? t('gLaunchRunning') : playable ? t('gLaunchReady') : t('gLaunchOffline')))}
      ${field(t('gFStorage'), `${escapeHtml(g.storage.deviceName)}<small>${escapeHtml(g.storage.location)}</small>`)}
      ${field(t('gFArch'), escapeHtml(g.cpuArch || t('gNotReported')))}
      ${field(t('gFKeyboard'), escapeHtml(g.controls.keyboardMouse === 'saved' ? t('gKbSaved') : t('gKbAvailable')))}
      ${field(t('gFGamepad'), escapeHtml(t('gPadNotYet')))}
    </dl>`;
  const btn = host.querySelector('.g-play');
  if (btn) btn.onclick = () => play(g);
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
    <h3 class="g-h3">${escapeHtml(t('gAndroidGames'))}</h3>
    ${games.length ? `<div class="g-rows">${games.map((g) => `<div class="g-row" data-pkg="${escapeHtml(g.pkg)}"><div class="g-ico">${gameIcon(g)}</div>
        <div class="g-row-txt"><b>${escapeHtml(g.title)}</b><span>${escapeHtml(g.controls.keyboardMouse === 'saved' ? t('gKbSaved') : t('gMAndroid'))}</span></div>
        ${g.running ? `<i class="g-live" title="${escapeHtml(t('gRunning'))}"></i>` : ''}
        ${L.canPlay(g, { connectedSerial: state.serial }) ? `<button class="btn btn-small btn-primary g-row-play" data-id="${escapeHtml(g.id)}">${icon('play', 13)}${escapeHtml(g.running ? t('gShowWindow') : t('gPlay'))}</button>` : ''}</div>`).join('')}</div>`
    : `<div class="g-muted">${escapeHtml(state.appsLoading ? t('gLoadingGames') : t('gNoGames', deviceName()))}</div>`}`;
  body.querySelector('.g-mirror').onclick = () => C.openMirror();
  body.querySelectorAll('.g-row-play').forEach((b) => (b.onclick = () => play(games.find((g) => g.id === b.dataset.id))));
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
