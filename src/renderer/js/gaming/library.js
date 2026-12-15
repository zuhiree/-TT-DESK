// TT Desk Gaming — unified game library model.
// Pure functions only (no DOM, no IPC), so they can be unit-tested with node:test.
// Every entry says which device runs the game and which device encodes the picture,
// and carries a compatibility status with the reason it was given. Nothing is guessed.

export const PLATFORM = Object.freeze({
  ANDROID: 'android',
  PC: 'pc',
  STEAM: 'steam',
  PLAYSTATION: 'playstation',
  XBOX: 'xbox',
  RETRO: 'retro',
});

// Execution methods (see TT_DESK_GAMING_TECHNICAL_RESEARCH.md §0).
// runsOn / encodedOn: 'device' (Android device), 'pc' (this computer), 'console', 'cloud', or null when unknown.
export const METHOD = Object.freeze({
  NATIVE_PC: { id: 'native-pc', runsOn: 'pc', encodedOn: null },
  COMPAT_LAYER: { id: 'compat-layer', runsOn: 'device', encodedOn: 'device' },
  EMULATION: { id: 'emulation', runsOn: null, encodedOn: null },
  ANDROID_NATIVE: { id: 'android-native', runsOn: 'device', encodedOn: 'device' },
  REMOTE_PLAY: { id: 'remote-play', runsOn: 'console', encodedOn: 'console' },
  PC_TO_PHONE: { id: 'pc-to-phone', runsOn: 'pc', encodedOn: 'pc' },
  CLOUD: { id: 'cloud', runsOn: 'cloud', encodedOn: 'cloud' },
});

export const STATUS = Object.freeze({
  SUPPORTED: 'supported',
  PARTIAL: 'partial',
  UNSUPPORTED: 'unsupported',
  NOT_TESTED: 'not-tested',
});

// Why an entry has its status. The UI turns these into sentences.
export const STATUS_SOURCE = Object.freeze({
  INSTALLED_NATIVE: 'installed-native', // the game is installed on the Android device and runs there natively
  TESTED_BY_YOU: 'tested-by-you', // the user played it and marked it as working / not working
  NONE: 'none',
});

// Ways a Play button can start a game. An entry without one never gets a working Play button.
export const LAUNCH = Object.freeze({
  ANDROID_APP: 'android-app',
  EMULATOR: 'emulator', // a console game file on the device, handed to an installed emulator app
});

// What the user recorded after trying a game: 'works' | 'fails'
export const TEST = Object.freeze({ WORKS: 'works', FAILS: 'fails' });

export function entryId(platform, scope, key) {
  return `${platform}:${scope}:${key}`;
}

// One installed Android app that was recognised as a game -> one library entry.
export function androidGameEntry(app, { serial, device = null, profiles = {}, running = false } = {}) {
  if (!app || !app.pkg || !serial) return null;
  const profile = profiles[app.pkg];
  const hasControls = !!(profile && Array.isArray(profile.controls) && profile.controls.length);
  const d = device || {};
  return {
    id: entryId(PLATFORM.ANDROID, serial, app.pkg),
    title: String(app.name || app.pkg),
    platform: PLATFORM.ANDROID,
    method: METHOD.ANDROID_NATIVE.id,
    runsOn: METHOD.ANDROID_NATIVE.runsOn,
    encodedOn: METHOD.ANDROID_NATIVE.encodedOn,
    status: STATUS.SUPPORTED,
    statusSource: STATUS_SOURCE.INSTALLED_NATIVE,
    // Where TT Desk shows it: its own window (virtual display, Android 10+) or the Phone Screen mirror.
    display: d.canWindows === false ? 'phone-screen' : 'window',
    cpuArch: d.abi || null,
    storage: { kind: 'android-device', serial, deviceName: d.model || serial, location: app.pkg },
    controls: { keyboardMouse: hasControls ? 'saved' : 'available', gamepad: 'send-from-window' },
    launch: { kind: LAUNCH.ANDROID_APP, serial, pkg: app.pkg },
    running: !!running,
    system: !!app.system,
    icon: app.icon || null,
    pkg: app.pkg,
  };
}

// Builds the Android part of the library from the device's app list.
// isGame(pkg, name) is injected (the renderer passes controller.isGameApp) so this stays pure.
// System apps are left out by default: on phones they are game hubs/launchers (e.g. "Game Launcher"), not games.
export function buildAndroidLibrary(apps, { isGame, serial, device = null, profiles = {}, runningPkgs = [], includeSystem = false } = {}) {
  if (!serial || !Array.isArray(apps) || typeof isGame !== 'function') return [];
  const running = new Set(runningPkgs);
  const seen = new Set();
  const out = [];
  for (const app of apps) {
    if (!app || !app.pkg || seen.has(app.pkg)) continue;
    if (app.system && !includeSystem) continue;
    if (!isGame(app.pkg, app.name || '')) continue;
    seen.add(app.pkg);
    const e = androidGameEntry(app, { serial, device, profiles, running: running.has(app.pkg) });
    if (e) out.push(e);
  }
  return sortEntries(out);
}

export function sortEntries(entries) {
  return [...entries].sort((a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' }) || a.id.localeCompare(b.id));
}

// Search (title, package, disc ID or file location) and platform filter. platform 'all' or empty = no filter.
export function filterEntries(entries, { query = '', platform = 'all' } = {}) {
  const q = String(query).trim().toLowerCase();
  return entries.filter((e) => {
    if (platform && platform !== 'all' && e.platform !== platform) return false;
    if (!q) return true;
    return e.title.toLowerCase().includes(q) || String(e.pkg || '').toLowerCase().includes(q)
      || String(e.discId || '').toLowerCase().includes(q) || (e.launch && e.launch.kind === LAUNCH.EMULATOR && String(e.storage.location).toLowerCase().includes(q));
  });
}

// { all: n, android: n, ... } — only platforms that actually have entries are listed.
export function platformCounts(entries) {
  const counts = { all: entries.length };
  for (const e of entries) counts[e.platform] = (counts[e.platform] || 0) + 1;
  return counts;
}

// A Play button is shown only for a verified way to start the game on a connected device.
export function canPlay(entry, { connectedSerial = null } = {}) {
  if (!entry || !entry.launch) return false;
  if (entry.status !== STATUS.SUPPORTED && entry.status !== STATUS.PARTIAL) return false;
  if (entry.launch.kind === LAUNCH.ANDROID_APP) return !!connectedSerial && entry.launch.serial === connectedSerial;
  if (entry.launch.kind === LAUNCH.EMULATOR) return !!connectedSerial && entry.launch.serial === connectedSerial;
  return false;
}

// A "Try" button: there is a real way to start the game (an installed emulator that TT Desk can hand the file to),
// but nobody has confirmed it works yet, or the user marked it as not working. Never labelled "Play".
export function canTry(entry, { connectedSerial = null } = {}) {
  if (!entry || !entry.launch || entry.launch.kind !== LAUNCH.EMULATOR) return false;
  if (entry.status !== STATUS.NOT_TESTED && entry.status !== STATUS.UNSUPPORTED) return false;
  return !!connectedSerial && entry.launch.serial === connectedSerial;
}

// ------------------------------------------------------------------ console games on the device (A2)

// Key under which the user's test result is stored: device + console + file
export function testKey(serial, consoleId, path) {
  return `${serial}|${consoleId}|${path}`;
}

// One game file found on the device (src/main/games.js scanPs2) -> one library entry.
// launcher: { id, name, pkg, spec } of the emulator that will run it, or null when none is installed.
// test: { result: 'works' | 'fails', emulator, at } recorded by the user, or null.
export function emulatedGameEntry(game, { serial, consoleId, platform, device = null, launcher: emu = null, test = null, running = false } = {}) {
  if (!game || !game.path || !serial || !consoleId) return null;
  // a game folder (PS3) needs an emulator that takes folders
  const spec = emu ? (game.isFolder ? emu.folderSpec : emu.spec) : null;
  const launcher = spec ? emu : null;
  const d = device || {};
  let status = STATUS.NOT_TESTED;
  if (test && test.result === TEST.WORKS) status = STATUS.SUPPORTED;
  else if (test && test.result === TEST.FAILS) status = STATUS.UNSUPPORTED;
  return {
    id: entryId(platform, serial, `${consoleId}:${game.path}`),
    title: String(game.title || game.path.split('/').pop()),
    platform,
    console: consoleId,
    method: METHOD.EMULATION.id,
    // the emulator runs on the Android device and the picture is encoded there
    runsOn: 'device',
    encodedOn: 'device',
    status,
    statusSource: test && (test.result === TEST.WORKS || test.result === TEST.FAILS) ? STATUS_SOURCE.TESTED_BY_YOU : STATUS_SOURCE.NONE,
    test: test || null,
    discId: game.serial || null,
    fileTitle: game.fileTitle || null,
    identifiedBy: game.identifiedBy || null,
    display: d.canWindows === false ? 'phone-screen' : 'window',
    cpuArch: d.abi || null,
    storage: { kind: 'android-device', serial, deviceName: d.model || serial, location: game.path, size: game.size || null },
    controls: { keyboardMouse: 'available', gamepad: 'send-from-window' },
    emulator: launcher ? { id: launcher.id, name: launcher.name, pkg: launcher.pkg } : null,
    // an emulator is installed but cannot be handed this kind of game (a folder): said so instead of "no emulator"
    emulatorNoFolders: emu && !spec ? { id: emu.id, name: emu.name } : null,
    launch: launcher ? { kind: LAUNCH.EMULATOR, serial, console: consoleId, emulatorId: launcher.id, pkg: launcher.pkg, path: game.path, spec } : null,
    isFolder: !!game.isFolder,
    running: !!running,
    system: false,
    icon: null,
    pkg: null,
  };
}

export function buildEmulatedLibrary(games, { serial, consoleId, platform, device = null, launcher = null, tests = {}, runningIds = [] } = {}) {
  if (!serial || !Array.isArray(games)) return [];
  const running = new Set(runningIds);
  const out = [];
  for (const g of games) {
    const e = emulatedGameEntry(g, { serial, consoleId, platform, device, launcher, test: tests[testKey(serial, consoleId, g.path)] || null });
    if (e) {
      e.running = running.has(e.id);
      out.push(e);
    }
  }
  return sortEntries(out);
}
