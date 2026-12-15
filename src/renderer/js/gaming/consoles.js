// TT Desk Gaming — console emulation on the Android device.
// The game runs on the phone inside an emulator app; TT Desk (on the computer) shows it and controls it.
// This module is pure (no DOM, no IPC): an emulator catalog with *published* requirements, and the
// checks that compare them with the capabilities read from the connected device (parsers.parseDeviceCaps).
// Meeting an emulator's published minimum is NOT a compatibility result: games stay "Not tested" until played.

export const CONSOLES = Object.freeze([
  { id: 'ps2', family: 'playstation', name: 'PlayStation 2', possible: true },
  { id: 'ps3', family: 'playstation', name: 'PlayStation 3', possible: true },
  { id: 'ps45', family: 'playstation', name: 'PlayStation 4 / PlayStation 5', possible: false, alternative: 'ps-remote' },
  { id: 'xbox', family: 'xbox', name: 'Xbox (original)', possible: true },
  { id: 'x360', family: 'xbox', name: 'Xbox 360', possible: true },
  { id: 'xone', family: 'xbox', name: 'Xbox One / Series X|S', possible: false, alternative: 'xbox-remote' },
]);

// System files the user must supply from hardware they own. TT Desk never provides them.
export const FILES = Object.freeze({ PS2_BIOS: 'ps2-bios', PS3_FIRMWARE: 'ps3-firmware', XBOX_SYSTEM: 'xbox-system', NONE: 'none' });

// Requirements are copied from each project's own listing/README (see TT_DESK_GAMING_TECHNICAL_RESEARCH.md §12).
// req: null = the project publishes no requirements we could verify.
// get.play = Google Play package; get.url = official project page. No entry = no verified source, no Get button.
// packages / launch: package names and the activities that open a game, taken from ES-DE's Android find rules and
// system commands (research §13). launch.activities maps each package to its activities, tried in order.
const VIEW = 'android.intent.action.VIEW';
const MAIN = 'android.intent.action.MAIN';

export const EMULATORS = Object.freeze([
  {
    id: 'armsx2', console: 'ps2', name: 'ARMSX2', packages: ['come.nanodata.armsx2', 'com.armsx2', 'com.armsx2.nightly', 'come.nanodata.armsx2.debug'],
    license: 'GPL-3.0', maturity: 'established',
    get: { play: 'come.nanodata.armsx2' }, files: FILES.PS2_BIOS,
    req: { arm64: true },
    // ES-DE: "open file" (VIEW) with the game as data
    launch: {
      action: VIEW, mode: 'data',
      activities: {
        'come.nanodata.armsx2': ['com.armsx2.MainActivity', 'kr.co.iefriends.pcsx2.MainActivity'],
        'com.armsx2': ['.MainActivity'],
        'com.armsx2.nightly': ['com.armsx2.MainActivity'],
        'come.nanodata.armsx2.debug': ['kr.co.iefriends.pcsx2.MainActivity'],
      },
    },
  },
  {
    // xyz.aethersx2.tturnip / .cturnip are NetherSX2 builds with the Turnip GPU driver (ES-DE lists them separately)
    id: 'nethersx2', console: 'ps2', name: 'NetherSX2', packages: ['xyz.aethersx2.android', 'xyz.aethersx2.tturnip', 'xyz.aethersx2.cturnip'],
    license: null, maturity: 'established',
    get: { url: 'https://github.com/Trixarian/NetherSX2-patch' }, files: FILES.PS2_BIOS,
    req: { minSdk: 26, arm64: true },
    // ES-DE: MAIN with a "bootPath" extra and a fresh task
    launch: {
      action: MAIN, mode: 'extra:bootPath', clearTask: true,
      activities: {
        'xyz.aethersx2.android': ['.EmulationActivity'],
        'xyz.aethersx2.tturnip': ['xyz.aethersx2.android.EmulationActivity'],
        'xyz.aethersx2.cturnip': ['xyz.aethersx2.android.EmulationActivity'],
      },
    },
  },
  {
    id: 'armsx3', console: 'ps3', name: 'ARMSX3', packages: ['com.armsx3.play', 'com.armsx3'], license: 'GPL-2.0', maturity: 'experimental',
    get: { play: 'com.armsx3.play' }, files: FILES.PS3_FIRMWARE,
    req: { minSdk: 30, arm64: true, armv81: true, vulkan: [1, 1], ramGB: 8, gpu: { adreno: 650, mali: 'valhall' } },
    recommended: { minSdk: 33, ramGB: 12, gpu: { adreno: 740 } },
    // ES-DE: no action, plain path of the game folder or ISO in a "path" extra. ES-DE lists only com.armsx3; the
    // Google Play build (com.armsx3.play) is assumed to keep the same activity class (unverified; if it does not
    // exist TT Desk opens the emulator instead).
    launch: { action: null, mode: 'extra:path', activities: { 'com.armsx3': ['com.armsx2.Main'], 'com.armsx3.play': ['com.armsx2.Main'] } },
  },
  {
    id: 'aps3e', console: 'ps3', name: 'aPS3e', packages: ['aenu.aps3e', 'aenu.aps3e.premium'], license: null, maturity: 'experimental',
    get: { play: 'aenu.aps3e' }, files: FILES.PS3_FIRMWARE,
    req: null,
    // ES-DE: own action; ISO as a "iso_uri" link, a game folder as a plain "game_dir" path
    launch: {
      action: 'aenu.intent.action.APS3E', mode: 'extrauri:iso_uri',
      folder: { action: 'aenu.intent.action.APS3E', mode: 'extra:game_dir' },
      activities: { 'aenu.aps3e': ['aenu.aps3e.EmulatorActivity'], 'aenu.aps3e.premium': ['aenu.aps3e.EmulatorActivity'] },
    },
  },
  {
    id: 'hakux', console: 'xbox', name: 'hakuX', packages: ['com.rfandango.haku_x'], namePattern: /\bhaku\s?x\b/i, license: null, maturity: 'experimental',
    get: { url: 'https://github.com/rfandango/hakuX' }, files: FILES.NONE,
    req: { arm64: true, vulkan: [1, 0] },
    // ES-DE: "open file" (VIEW) with the game as data
    launch: { action: VIEW, mode: 'data', activities: { 'com.rfandango.haku_x': ['.LauncherActivity'] } },
  },
  {
    id: 'x1box', console: 'xbox', name: 'X1 BOX', packages: ['com.izzy2lost.x1box'], license: null, maturity: 'experimental',
    get: null, files: FILES.XBOX_SYSTEM,
    req: { minSdk: 26 },
    launch: { action: VIEW, mode: 'data', activities: { 'com.izzy2lost.x1box': ['.LauncherActivity'] } },
  },
  {
    id: 'ax360e', console: 'x360', name: 'aX360e', packages: ['aenu.ax360e', 'aenu.ax360e.free'], license: null, maturity: 'experimental',
    get: { play: 'aenu.ax360e', url: 'https://github.com/aenu1/ax360e' }, files: FILES.NONE,
    req: { minSdk: 28, arm64: true, vulkan: [1, 0] },
    // ES-DE: its own action with the game in a "game_uri" extra
    launch: {
      action: 'aenu.intent.action.AX360E', mode: 'extrauri:game_uri',
      activities: { 'aenu.ax360e': ['aenu.ax360e.EmulatorActivity'], 'aenu.ax360e.free': ['aenu.ax360e.EmulatorActivity'] },
    },
  },
  {
    id: 'xendroid', console: 'x360', name: 'XenDroid', packages: ['xendroid.compose'], license: null, maturity: 'experimental',
    get: null, files: FILES.NONE,
    // README: Snapdragon Gen 2 or newer with Adreno 740+, lower 7xx not tested. Other GPUs are outside its stated support.
    req: { minSdk: 29, gpu: { adreno: 740, adrenoUntested: 700, only: 'adreno' } },
    // ES-DE: the game as data, no action
    launch: { action: null, mode: 'data', activities: { 'xendroid.compose': ['.EmulatorHostActivity'] } },
  },
]);

const ANDROID_FOR_SDK = { 26: '8.0', 27: '8.1', 28: '9', 29: '10', 30: '11', 31: '12', 32: '12L', 33: '13', 34: '14', 35: '15', 36: '16' };
export function androidVersionForSdk(sdk) {
  return ANDROID_FOR_SDK[sdk] || `API ${sdk}`;
}

// Mali GPUs of the Valhall generation (G57 era) or newer → true; older Bifrost → false; unknown → null.
export function maliValhallOrNewer(n) {
  if (n == null) return null;
  if ([31, 51, 52, 71, 72].includes(n)) return false;
  if ([57, 68, 77, 78].includes(n) || n >= 310) return true;
  return null;
}

function vulkanAtLeast(caps, [maj, min]) {
  if (!caps.vulkan) return null;
  if (!caps.vulkan.supported) return false;
  const v = caps.vulkan.version;
  if (!v) return null;
  return v.major > maj || (v.major === maj && v.minor >= min);
}

function gpuCheck(caps, g) {
  const gpu = caps.gpu;
  if (!gpu) return null;
  if (gpu.vendor === 'adreno') {
    if (g.adreno == null) return null;
    if (gpu.modelNumber == null) return null;
    if (gpu.modelNumber >= g.adreno) return true;
    if (g.adrenoUntested != null && gpu.modelNumber >= g.adrenoUntested) return null;
    return false;
  }
  if (g.only && gpu.vendor !== g.only) return false;
  if (gpu.vendor === 'mali' && g.mali === 'valhall') return maliValhallOrNewer(gpu.modelNumber);
  return null;
}

// One check per published requirement: { key, need, have, ok: true | false | null }
export function checkRequirements(req, caps) {
  if (!req || !caps) return [];
  const out = [];
  if (req.minSdk != null) out.push({ key: 'android', need: androidVersionForSdk(req.minSdk), have: caps.release || (caps.sdk ? androidVersionForSdk(caps.sdk) : null), ok: caps.sdk == null ? null : caps.sdk >= req.minSdk });
  if (req.arm64) out.push({ key: 'arm64', need: 'arm64-v8a', have: caps.abis && caps.abis.length ? caps.abis[0] : null, ok: caps.abis && caps.abis.length ? !!caps.arm64 : null });
  if (req.armv81) out.push({ key: 'armv81', need: 'ARMv8.1', have: null, ok: caps.armv81 == null ? null : caps.armv81 });
  if (req.vulkan) {
    const v = caps.vulkan && caps.vulkan.version;
    out.push({ key: 'vulkan', need: `Vulkan ${req.vulkan[0]}.${req.vulkan[1]}`, have: v ? `Vulkan ${v.major}.${v.minor}` : null, ok: vulkanAtLeast(caps, req.vulkan) });
  }
  if (req.ramGB) {
    // Android reports a bit less than the size on the box (an 8 GB phone shows ~7.3 GiB), so allow 15%.
    const ok = caps.ramMB == null ? null : caps.ramMB >= req.ramGB * 1024 * 0.85;
    out.push({ key: 'ram', need: `${req.ramGB} GB`, have: caps.ramMB == null ? null : `${Math.round(caps.ramMB / 1024)} GB`, ok });
  }
  if (req.gpu) {
    const parts = [];
    if (req.gpu.adreno) parts.push(`Adreno ${req.gpu.adreno}+`);
    if (req.gpu.mali === 'valhall') parts.push('Mali-G57+');
    out.push({ key: 'gpu', need: parts.join(' / '), have: caps.gpu ? caps.gpu.renderer : null, ok: gpuCheck(caps, req.gpu) });
  }
  return out;
}

// 'meets' (every published minimum checked and met), 'below' (at least one not met), 'unknown'
export function verdictOf(req, checks) {
  if (!req) return 'unknown';
  if (checks.some((c) => c.ok === false)) return 'below';
  if (checks.length && checks.every((c) => c.ok === true)) return 'meets';
  return 'unknown';
}

export function findInstalled(em, caps, appList = []) {
  const pkgs = new Set((caps && caps.packages) || []);
  for (const a of appList) if (a && a.pkg) pkgs.add(a.pkg);
  const byPkg = em.packages.find((p) => pkgs.has(p));
  if (byPkg) return { pkg: byPkg, by: 'package' };
  if (em.namePattern) {
    const app = appList.find((a) => a && a.name && em.namePattern.test(a.name));
    if (app) return { pkg: app.pkg, by: 'name' };
  }
  return null;
}

export function evaluateEmulator(em, caps, appList = []) {
  const checks = checkRequirements(em.req, caps);
  const verdict = caps ? verdictOf(em.req, checks) : 'unknown';
  let recommended = null;
  if (em.recommended && caps) {
    const rc = checkRequirements({ ...em.req, ...em.recommended }, caps);
    recommended = verdictOf(em.recommended, rc) === 'meets';
  }
  return { emulator: em, installed: findInstalled(em, caps, appList), checks, verdict, recommended };
}

const RANK = { meets: 0, unknown: 1, below: 2 };

// Readiness of one console on the connected device.
// status: 'impossible' | 'no-scan' | 'ready' (installed + meets) | 'try' (installed, requirements unknown)
//       | 'get' (a listed emulator meets but is not installed) | 'below' (no listed emulator meets) | 'unknown'
export function consoleReadiness(consoleId, caps, appList = []) {
  const con = CONSOLES.find((c) => c.id === consoleId);
  if (!con) return null;
  if (!con.possible) return { console: con, status: 'impossible', emulators: [] };
  const emulators = EMULATORS.filter((e) => e.console === consoleId)
    .map((e) => evaluateEmulator(e, caps, appList))
    .sort((a, b) => (!!b.installed - !!a.installed) || RANK[a.verdict] - RANK[b.verdict]);
  let status;
  if (!caps) status = 'no-scan';
  else if (emulators.some((e) => e.installed && e.verdict === 'meets')) status = 'ready';
  else if (emulators.some((e) => e.installed && e.verdict !== 'below')) status = 'try';
  else if (emulators.some((e) => e.verdict === 'meets')) status = 'get';
  else if (emulators.length && emulators.every((e) => e.verdict === 'below')) status = 'below';
  else status = 'unknown';
  return { console: con, status, emulators };
}

export function consolesFor(family) {
  return CONSOLES.filter((c) => c.family === family);
}

// ------------------------------------------------------------------ consoles that cannot run on Android (T11)
// PS5/PS4 and Xbox Series/One are never emulated. Their makers' own services bring the games to the phone:
// Remote Play streams the user's own console; Cloud gaming runs the game on the maker's servers. Verified Dec 2026:
// PS Remote Play is an app (com.playstation.remoteplay); Xbox remote play and Xbox Cloud Gaming are web pages
// (xbox.com/remoteplay, xbox.com/play) since Microsoft moved them out of its mobile app.
export const REMOTE_OPTIONS = {
  'ps-remote': [
    { id: 'ps-remote-play', kind: 'app', method: 'remote-play', name: 'PS Remote Play', pkg: 'com.playstation.remoteplay', what: 'gRmPsRemote', needs: 'gRmPsRemoteNeeds', note: 'gRmPsPad' },
    { id: 'ps-app', kind: 'app', method: 'companion', name: 'PlayStation App', pkg: 'com.scee.psxandroid', what: 'gRmPsApp', optional: true },
  ],
  'xbox-remote': [
    // support.xbox.com (supported browsers): Android 12.0 or later, Microsoft Edge or Google Chrome 85+
    { id: 'xbox-cloud', kind: 'web', method: 'cloud', name: 'Xbox Cloud Gaming', url: 'https://www.xbox.com/play', what: 'gRmXboxCloud', needs: 'gRmXboxCloudNeeds', note: 'gRmXboxWeb', minSdk: 31 },
    { id: 'xbox-remote-play', kind: 'web', method: 'remote-play', name: 'Xbox remote play', url: 'https://www.xbox.com/remoteplay', what: 'gRmXboxRemote', needs: 'gRmXboxRemoteNeeds', note: 'gRmXboxWeb', minSdk: 31 },
    { id: 'xbox-app', kind: 'app', method: 'companion', name: 'Xbox app', pkg: 'com.microsoft.xboxone.smartglass', what: 'gRmXboxApp', optional: true },
  ],
};

// The official ways for one impossible console, with whether each app is on the phone
export function remoteOptions(alternative, caps, appList = []) {
  const pkgs = new Set([...((caps && caps.packages) || []), ...(appList || []).map((a) => a.pkg)]);
  const sdk = caps && caps.sdk;
  return (REMOTE_OPTIONS[alternative] || []).map((o) => ({
    ...o,
    installed: o.kind === 'app' ? pkgs.has(o.pkg) : null,
    // false only when the scan shows an Android version older than the maker supports; null when unknown or no minimum
    androidOk: o.minSdk && sdk ? sdk >= o.minSdk : null,
  }));
}

export function playStoreUrl(pkg) {
  return `https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}`;
}

// ------------------------------------------------------------------ starting a game (A2)

// The am-start recipe for an installed emulator package, or null when TT Desk knows no way to hand it a game.
// kind: 'file' (a disc image or game file) or 'folder' (a game folder, PS3); launch.folder overrides how a
// folder is passed (null = the emulator cannot take folders).
export function launchSpec(em, pkg, kind = 'file') {
  if (!em || !em.launch || !pkg) return null;
  const acts = em.launch.activities[pkg];
  if (!acts || !acts.length) return null;
  const how = kind === 'folder' && em.launch.folder !== undefined ? em.launch.folder : em.launch;
  if (!how) return null;
  return { components: acts.map((a) => `${pkg}/${a}`), action: how.action, mode: how.mode, clearTask: !!em.launch.clearTask };
}

// Installed emulators for a console that TT Desk can start a game in, best first (installed + meets, then the rest).
// preferredId (the user's choice) goes first when it is installed.
export function gameLaunchers(consoleId, caps, appList = [], preferredId = null) {
  const r = consoleReadiness(consoleId, caps, appList);
  if (!r || !r.emulators) return [];
  const out = r.emulators
    .filter((e) => e.installed && launchSpec(e.emulator, e.installed.pkg))
    .map((e) => ({
      id: e.emulator.id, name: e.emulator.name, pkg: e.installed.pkg, verdict: e.verdict,
      spec: launchSpec(e.emulator, e.installed.pkg), folderSpec: launchSpec(e.emulator, e.installed.pkg, 'folder'),
    }));
  if (preferredId) out.sort((a, b) => (b.id === preferredId) - (a.id === preferredId));
  return out;
}
