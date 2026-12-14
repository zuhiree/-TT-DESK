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
  NONE: 'none',
});

// Ways a Play button can start a game. An entry without one never gets a working Play button.
export const LAUNCH = Object.freeze({
  ANDROID_APP: 'android-app',
});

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
    controls: { keyboardMouse: hasControls ? 'saved' : 'available', gamepad: 'not-yet' },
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

// Search (title or package / location) and platform filter. platform 'all' or empty = no filter.
export function filterEntries(entries, { query = '', platform = 'all' } = {}) {
  const q = String(query).trim().toLowerCase();
  return entries.filter((e) => {
    if (platform && platform !== 'all' && e.platform !== platform) return false;
    if (!q) return true;
    return e.title.toLowerCase().includes(q) || String(e.pkg || '').toLowerCase().includes(q);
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
  return false;
}
