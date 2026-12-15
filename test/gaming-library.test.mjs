// TT Desk Gaming: library model (pure functions in src/renderer/js/gaming/library.js)
import test from 'node:test';
import assert from 'node:assert';
import * as L from '../src/renderer/js/gaming/library.js';

const apps = [
  { name: 'PUBG MOBILE', pkg: 'com.pubg.imobile', system: false, icon: 'ddicon://app/com.pubg.imobile' },
  { name: 'Chrome', pkg: 'com.android.chrome', system: true, icon: null },
  { name: 'asphalt 9', pkg: 'com.gameloft.android.ANMP.GloftA9HM', system: false, icon: null },
  { name: 'Call of Duty', pkg: 'com.activision.callofduty.shooter', system: false, icon: null },
  { name: 'PUBG MOBILE', pkg: 'com.pubg.imobile', system: false, icon: null }, // duplicate package
  { name: 'Broken', pkg: '', system: false },
];
const isGame = (pkg, name) => /pubg|gameloft|callofduty/i.test(`${pkg} ${name}`);
const device = { model: 'Galaxy S24', android: '15', sdk: 35, abi: 'arm64-v8a', canWindows: true, canAudio: true };
const serial = 'R5CX123';

test('builds Android entries only for games, without duplicates, sorted by title', () => {
  const lib = L.buildAndroidLibrary(apps, { isGame, serial, device });
  assert.deepStrictEqual(lib.map((e) => e.title), ['asphalt 9', 'Call of Duty', 'PUBG MOBILE']);
  assert.ok(lib.every((e) => e.platform === L.PLATFORM.ANDROID));
});

test('each entry states where it runs, who encodes the picture, and why it is supported', () => {
  const [e] = L.buildAndroidLibrary(apps, { isGame, serial, device }).filter((x) => x.pkg === 'com.pubg.imobile');
  assert.strictEqual(e.id, `android:${serial}:com.pubg.imobile`);
  assert.strictEqual(e.method, L.METHOD.ANDROID_NATIVE.id);
  assert.strictEqual(e.runsOn, 'device');
  assert.strictEqual(e.encodedOn, 'device');
  assert.strictEqual(e.status, L.STATUS.SUPPORTED);
  assert.strictEqual(e.statusSource, L.STATUS_SOURCE.INSTALLED_NATIVE);
  assert.strictEqual(e.cpuArch, 'arm64-v8a');
  assert.strictEqual(e.display, 'window');
  assert.deepStrictEqual(e.storage, { kind: 'android-device', serial, deviceName: 'Galaxy S24', location: 'com.pubg.imobile' });
  assert.deepStrictEqual(e.launch, { kind: L.LAUNCH.ANDROID_APP, serial, pkg: 'com.pubg.imobile' });
  assert.strictEqual(e.icon, 'ddicon://app/com.pubg.imobile');
});

test('unknown device details stay unknown (nothing invented)', () => {
  const [e] = L.buildAndroidLibrary(apps, { isGame, serial, device: { model: 'HK1 X3', canWindows: false } });
  assert.strictEqual(e.cpuArch, null);
  assert.strictEqual(e.display, 'phone-screen');
  const [noInfo] = L.buildAndroidLibrary(apps, { isGame, serial });
  assert.strictEqual(noInfo.storage.deviceName, serial);
  assert.strictEqual(noInfo.cpuArch, null);
});

test('saved keyboard controls and running windows are reflected', () => {
  const profiles = { 'com.pubg.imobile': { version: 1, controls: [{ id: 'a' }] }, 'com.activision.callofduty.shooter': { version: 1, controls: [] } };
  const lib = L.buildAndroidLibrary(apps, { isGame, serial, device, profiles, runningPkgs: ['com.activision.callofduty.shooter'] });
  const by = Object.fromEntries(lib.map((e) => [e.pkg, e]));
  assert.strictEqual(by['com.pubg.imobile'].controls.keyboardMouse, 'saved');
  assert.strictEqual(by['com.activision.callofduty.shooter'].controls.keyboardMouse, 'available');
  assert.strictEqual(by['com.activision.callofduty.shooter'].running, true);
  assert.strictEqual(by['com.pubg.imobile'].running, false);
  assert.strictEqual(by['com.pubg.imobile'].controls.gamepad, 'send-from-window');
});

test('system apps (game hubs) are left out unless asked for', () => {
  const list = [...apps, { name: 'Game Launcher', pkg: 'com.samsung.android.game.gamehome', system: true }];
  const det = (pkg, name) => isGame(pkg, name) || /game/i.test(pkg);
  assert.ok(!L.buildAndroidLibrary(list, { isGame: det, serial, device }).some((e) => e.system));
  assert.ok(L.buildAndroidLibrary(list, { isGame: det, serial, device, includeSystem: true }).some((e) => e.pkg === 'com.samsung.android.game.gamehome'));
});

test('no device, no list or no detector gives an empty library', () => {
  assert.deepStrictEqual(L.buildAndroidLibrary(apps, { isGame, serial: null, device }), []);
  assert.deepStrictEqual(L.buildAndroidLibrary(null, { isGame, serial, device }), []);
  assert.deepStrictEqual(L.buildAndroidLibrary(apps, { serial, device }), []);
});

test('search by title or package, and platform filter', () => {
  const lib = L.buildAndroidLibrary(apps, { isGame, serial, device });
  assert.deepStrictEqual(L.filterEntries(lib, { query: 'pubg' }).map((e) => e.pkg), ['com.pubg.imobile']);
  assert.deepStrictEqual(L.filterEntries(lib, { query: '  GAMELOFT ' }).map((e) => e.title), ['asphalt 9']);
  assert.strictEqual(L.filterEntries(lib, { query: '' }).length, 3);
  assert.strictEqual(L.filterEntries(lib, { platform: 'android' }).length, 3);
  assert.strictEqual(L.filterEntries(lib, { platform: 'steam' }).length, 0);
  assert.strictEqual(L.filterEntries(lib, { platform: 'all', query: 'zzz' }).length, 0);
});

test('platform counts list only platforms that have games', () => {
  const lib = L.buildAndroidLibrary(apps, { isGame, serial, device });
  assert.deepStrictEqual(L.platformCounts(lib), { all: 3, android: 3 });
  assert.deepStrictEqual(L.platformCounts([]), { all: 0 });
});

test('Play is allowed only for a verified method on the connected device', () => {
  const [e] = L.buildAndroidLibrary(apps, { isGame, serial, device });
  assert.strictEqual(L.canPlay(e, { connectedSerial: serial }), true);
  assert.strictEqual(L.canPlay(e, { connectedSerial: 'OTHER' }), false);
  assert.strictEqual(L.canPlay(e, { connectedSerial: null }), false);
  assert.strictEqual(L.canPlay({ ...e, status: L.STATUS.NOT_TESTED }, { connectedSerial: serial }), false);
  assert.strictEqual(L.canPlay({ ...e, status: L.STATUS.UNSUPPORTED }, { connectedSerial: serial }), false);
  assert.strictEqual(L.canPlay({ ...e, launch: null }, { connectedSerial: serial }), false);
  assert.strictEqual(L.canPlay({ ...e, launch: { kind: 'unknown' } }, { connectedSerial: serial }), false);
  assert.strictEqual(L.canPlay(null), false);
});

test('execution methods all say where the game runs', () => {
  const ids = Object.values(L.METHOD).map((m) => m.id);
  assert.deepStrictEqual(ids, ['native-pc', 'compat-layer', 'emulation', 'android-native', 'remote-play', 'pc-to-phone', 'cloud']);
  assert.ok(Object.isFrozen(L.METHOD) && Object.isFrozen(L.STATUS));
});

// ---------------------------------------------------------------- A2: console games on the device

const GAMES = [
  { path: '/sdcard/PS2/Zeta.iso', size: 700, title: 'Zeta', serial: 'SLUS-20946', identifiedBy: 'disc' },
  { path: '/sdcard/ROMs/ps2/Alpha.chd', size: 900, title: 'Alpha', serial: null, identifiedBy: 'folder' },
];
const LAUNCHER = { id: 'armsx2', name: 'ARMSX2', pkg: 'come.nanodata.armsx2', spec: { components: ['come.nanodata.armsx2/com.armsx2.MainActivity'], action: 'android.intent.action.VIEW', mode: 'data', clearTask: false } };

test('emulated PS2 games: not tested until the user says so, sorted, run on the device', () => {
  const list = L.buildEmulatedLibrary(GAMES, { serial: 'S1', consoleId: 'ps2', platform: L.PLATFORM.PLAYSTATION, device: { model: 'Xiaomi 15T' }, launcher: LAUNCHER });
  assert.deepStrictEqual(list.map((e) => e.title), ['Alpha', 'Zeta']);
  const z = list[1];
  assert.strictEqual(z.status, L.STATUS.NOT_TESTED);
  assert.strictEqual(z.statusSource, L.STATUS_SOURCE.NONE);
  assert.strictEqual(z.method, 'emulation');
  assert.strictEqual(z.runsOn, 'device');
  assert.strictEqual(z.encodedOn, 'device');
  assert.strictEqual(z.discId, 'SLUS-20946');
  assert.deepStrictEqual(z.launch, { kind: L.LAUNCH.EMULATOR, serial: 'S1', console: 'ps2', emulatorId: 'armsx2', pkg: 'come.nanodata.armsx2', path: '/sdcard/PS2/Zeta.iso', spec: LAUNCHER.spec });
  assert.strictEqual(z.storage.deviceName, 'Xiaomi 15T');
});

test('emulated games: Try vs Play follows the user\'s own test result', () => {
  const key = L.testKey('S1', 'ps2', '/sdcard/PS2/Zeta.iso');
  const opts = { serial: 'S1', consoleId: 'ps2', platform: L.PLATFORM.PLAYSTATION, launcher: LAUNCHER };
  const untested = L.buildEmulatedLibrary(GAMES, opts)[1];
  assert.strictEqual(L.canPlay(untested, { connectedSerial: 'S1' }), false);
  assert.strictEqual(L.canTry(untested, { connectedSerial: 'S1' }), true);
  assert.strictEqual(L.canTry(untested, { connectedSerial: 'OTHER' }), false);
  const works = L.buildEmulatedLibrary(GAMES, { ...opts, tests: { [key]: { result: 'works', emulator: 'armsx2', at: '2026-12-15T10:00:00Z' } } })[1];
  assert.strictEqual(works.status, L.STATUS.SUPPORTED);
  assert.strictEqual(works.statusSource, L.STATUS_SOURCE.TESTED_BY_YOU);
  assert.strictEqual(L.canPlay(works, { connectedSerial: 'S1' }), true);
  assert.strictEqual(L.canTry(works, { connectedSerial: 'S1' }), false);
  const fails = L.buildEmulatedLibrary(GAMES, { ...opts, tests: { [key]: { result: 'fails' } } })[1];
  assert.strictEqual(fails.status, L.STATUS.UNSUPPORTED);
  assert.strictEqual(L.canPlay(fails, { connectedSerial: 'S1' }), false);
  assert.strictEqual(L.canTry(fails, { connectedSerial: 'S1' }), true);
});

test('emulated games without an installed emulator get no Play or Try button', () => {
  const e = L.buildEmulatedLibrary(GAMES, { serial: 'S1', consoleId: 'ps2', platform: L.PLATFORM.PLAYSTATION, launcher: null })[0];
  assert.strictEqual(e.launch, null);
  assert.strictEqual(e.emulator, null);
  assert.strictEqual(L.canPlay(e, { connectedSerial: 'S1' }), false);
  assert.strictEqual(L.canTry(e, { connectedSerial: 'S1' }), false);
});

test('library search finds console games by disc ID and file location; running state by entry id', () => {
  const list = L.buildEmulatedLibrary(GAMES, { serial: 'S1', consoleId: 'ps2', platform: L.PLATFORM.PLAYSTATION, launcher: LAUNCHER, runningIds: [L.entryId('playstation', 'S1', 'ps2:/sdcard/PS2/Zeta.iso')] });
  assert.deepStrictEqual(L.filterEntries(list, { query: 'slus-209' }).map((e) => e.title), ['Zeta']);
  assert.deepStrictEqual(L.filterEntries(list, { query: 'roms/ps2' }).map((e) => e.title), ['Alpha']);
  assert.deepStrictEqual(L.filterEntries(list, { platform: 'playstation' }).length, 2);
  assert.deepStrictEqual(list.map((e) => e.running), [false, true]);
});

test('PS3 game folders use the emulator\'s folder recipe; no folder recipe = no start button', () => {
  const folderGame = { path: '/sdcard/PS3/Moon Walker', isFolder: true, title: 'Moon Walker', serial: 'BLES99902', identifiedBy: 'ps3-folder' };
  const both = { id: 'aps3e', name: 'aPS3e', pkg: 'aenu.aps3e', spec: { mode: 'extrauri:iso_uri' }, folderSpec: { mode: 'extra:game_dir' } };
  const e = L.emulatedGameEntry(folderGame, { serial: 'S1', consoleId: 'ps3', platform: L.PLATFORM.PLAYSTATION, launcher: both });
  assert.strictEqual(e.launch.spec.mode, 'extra:game_dir');
  assert.strictEqual(e.isFolder, true);
  const fileOnly = { ...both, folderSpec: null };
  const e2 = L.emulatedGameEntry(folderGame, { serial: 'S1', consoleId: 'ps3', platform: L.PLATFORM.PLAYSTATION, launcher: fileOnly });
  assert.strictEqual(e2.launch, null);
  assert.strictEqual(e2.emulator, null);
  assert.strictEqual(L.canTry(e2, { connectedSerial: 'S1' }), false);
});
