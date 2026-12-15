'use strict';
// T07: what the window may change in settings, and to what
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { checkSettingsPatch, checkProfile, isOwnWallpaper, RULES, MAIN_ONLY } = require('../src/main/settings-policy');
const { DEFAULTS } = require('../src/main/config');

const ok = (patch) => checkSettingsPatch(patch);

test('every setting is either changeable by the window (with a rule) or main-process only', () => {
  for (const key of Object.keys(DEFAULTS)) {
    assert.ok(key in RULES || MAIN_ONLY.includes(key), `${key} needs a rule or must be listed as main-only`);
    assert.ok(!(key in RULES && MAIN_ONLY.includes(key)), `${key} cannot be both`);
  }
});

test('the default values of every window setting pass their rule unchanged', () => {
  const patch = Object.fromEntries(Object.keys(RULES).filter((k) => k in DEFAULTS).map((k) => [k, DEFAULTS[k]]));
  const r = ok(patch);
  assert.deepStrictEqual(r.refused, []);
  assert.deepStrictEqual(r.accepted, patch);
});

test('program paths, the wallpaper file and unknown keys are refused; good keys in the same change are kept', () => {
  const r = ok({ adbPath: '/tmp/x', serverPath: '/tmp/x', scrcpyPath: '/tmp/x', customWallpaper: '/etc/passwd', appMaxSize: 4096, whatever: 1, lang: 'ar' });
  assert.deepStrictEqual(r.accepted, { lang: 'ar' });
  assert.deepStrictEqual(r.refused.sort(), ['adbPath', 'appMaxSize', 'customWallpaper', 'scrcpyPath', 'serverPath', 'whatever']);
});

test('a __proto__ key from the window is refused and pollutes nothing', () => {
  const r = ok(JSON.parse('{"__proto__": {"adbPath": "/tmp/x"}, "constructor": 1, "gameHints": false}'));
  assert.deepStrictEqual(r.accepted, { gameHints: false });
  assert.ok(r.refused.includes('__proto__') && r.refused.includes('constructor'));
  assert.strictEqual({}.adbPath, undefined);
  assert.strictEqual(Object.getPrototypeOf(r.accepted), Object.prototype);
  assert.deepStrictEqual(ok(null), { accepted: {}, refused: [] });
  assert.deepStrictEqual(ok('lang=en').refused, ['(not an object)']);
  assert.deepStrictEqual(ok(['lang']).refused, ['(not an object)']);
});

test('choices, numbers and switches only take the values the Settings page offers', () => {
  assert.deepStrictEqual(ok({ lang: 'fr' }).refused, ['lang']);
  assert.deepStrictEqual(ok({ videoCodec: 'h264; reboot' }).refused, ['videoCodec']);
  assert.deepStrictEqual(ok({ imePolicy: 'local' }).accepted, { imePolicy: 'local' });
  assert.deepStrictEqual(ok({ maxFps: 45 }).refused, ['maxFps']);
  assert.deepStrictEqual(ok({ maxFps: '120' }).accepted, { maxFps: 120 });
  assert.deepStrictEqual(ok({ uiScale: '1.2', mirrorMaxSize: 0 }).accepted, { uiScale: 1.2, mirrorMaxSize: 0 });
  assert.deepStrictEqual(ok({ bitRateMbps: 500 }).accepted, { bitRateMbps: 50 });
  assert.deepStrictEqual(ok({ bitRateMbps: 0 }).accepted, { bitRateMbps: 1 });
  assert.deepStrictEqual(ok({ bitRateMbps: '12.4' }).accepted, { bitRateMbps: 12 });
  assert.deepStrictEqual(ok({ bitRateMbps: 'lots' }).refused, ['bitRateMbps']);
  assert.deepStrictEqual(ok({ bitRateMbps: NaN }).refused, ['bitRateMbps']);
  assert.deepStrictEqual(ok({ stayAwake: 'yes' }).refused, ['stayAwake']);
  assert.deepStrictEqual(ok({ wallpaper: 'custom' }).accepted, { wallpaper: 'custom' });
  assert.deepStrictEqual(ok({ wallpaper: '/etc/passwd' }).refused, ['wallpaper']);
});

test('pinned items, desktop positions and widgets: only app ids and TT Desk items, positions kept on screen', () => {
  assert.deepStrictEqual(ok({ pinnedTaskbar: ['com.spotify.music', '__mirror__', 'com.spotify.music'] }).accepted, { pinnedTaskbar: ['com.spotify.music', '__mirror__'] });
  assert.deepStrictEqual(ok({ pinnedDesktop: ['../../etc'] }).refused, ['pinnedDesktop']);
  assert.deepStrictEqual(ok({ pinnedDesktop: 'com.a.b' }).refused, ['pinnedDesktop']);
  assert.deepStrictEqual(ok({ pinnedDesktop: Array.from({ length: 301 }, (_, i) => `com.a.b${i}`) }).refused, ['pinnedDesktop']);
  assert.deepStrictEqual(ok({ desktopLayout: { 'com.a.b': { x: 1.5, y: -2 }, __mirror__: { x: 0.25, y: 0.5 } } }).accepted,
    { desktopLayout: { 'com.a.b': { x: 1, y: 0 }, __mirror__: { x: 0.25, y: 0.5 } } });
  assert.deepStrictEqual(ok({ desktopLayout: { 'com.a.b': { x: 'left', y: 0 } } }).refused, ['desktopLayout']);
  assert.deepStrictEqual(ok({ desktopLayout: JSON.parse('{"__proto__": {"x": 0, "y": 0}}') }).refused, ['desktopLayout']);
  assert.deepStrictEqual(ok({ widgetLayout: { clock: { x: 0.1, y: 0.2 } } }).accepted, { widgetLayout: { clock: { x: 0.1, y: 0.2 } } });
  assert.deepStrictEqual(ok({ widgetLayout: { weather: { x: 0.1, y: 0.2 } } }).refused, ['widgetLayout']);
  assert.deepStrictEqual(ok({ widgets: { search: false, clock: true } }).accepted, { widgets: { search: false, clock: true } });
  assert.deepStrictEqual(ok({ widgets: { search: 'no' } }).refused, ['widgets']);
});

test('last device: adb serials (USB, Wi-Fi, wireless pairing names) only', () => {
  for (const s of ['', 'R5CT1234ABC', '192.168.1.50:5555', 'adb-R5CT1234ABC-Xyz12a._adb-tls-connect._tcp', 'emulator-5554']) {
    assert.deepStrictEqual(ok({ lastSerial: s }).accepted, { lastSerial: s }, s);
  }
  for (const s of ['a b', 'x\n', 'a'.repeat(201), 5]) assert.deepStrictEqual(ok({ lastSerial: s }).refused, ['lastSerial'], String(s));
});

test('gaming settings: test results and preferred emulators are checked data', () => {
  const tests = { 'R5CT|ps2|/sdcard/Games/PS2/River Run.iso': { result: 'works', emulator: 'armsx2', at: '2026-12-15T17:00:00.000Z' } };
  assert.deepStrictEqual(ok({ gamingTests: tests }).accepted, { gamingTests: tests });
  assert.deepStrictEqual(ok({ gamingTests: { 'R5CT|ps2|/sdcard/a.iso': { result: 'works', at: '2026-12-15T17:00:00Z' } } }).accepted.gamingTests['R5CT|ps2|/sdcard/a.iso'].emulator, null);
  assert.deepStrictEqual(ok({ gamingTests: { 'R5CT|ps2|/a': { result: 'great', emulator: null, at: '2026-12-15' } } }).refused, ['gamingTests']);
  assert.deepStrictEqual(ok({ gamingTests: { 'R5CT|snes|/a': { result: 'works', emulator: null, at: '2026-12-15' } } }).refused, ['gamingTests']);
  assert.deepStrictEqual(ok({ gamingTests: { 'R5CT|ps2|/a': { result: 'works', emulator: '../x', at: '2026-12-15' } } }).refused, ['gamingTests']);
  assert.deepStrictEqual(ok({ gamingTests: { 'R5CT|ps2|/a': { result: 'works', emulator: null, at: 'yesterday' } } }).refused, ['gamingTests']);
  const many = Object.fromEntries(Array.from({ length: 1001 }, (_, i) => [`S|ps2|/g${i}`, { result: 'works', emulator: null, at: '2026-12-15' }]));
  assert.deepStrictEqual(ok({ gamingTests: many }).refused, ['gamingTests']);
  assert.deepStrictEqual(ok({ gamingEmulators: { ps2: 'nethersx2', x360: '' } }).accepted, { gamingEmulators: { ps2: 'nethersx2', x360: '' } });
  assert.deepStrictEqual(ok({ gamingEmulators: { ps9: 'armsx2' } }).refused, ['gamingEmulators']);
  assert.deepStrictEqual(ok({ gamingEmulators: { ps2: 'am start -a' } }).refused, ['gamingEmulators']);
});

test('game-control profiles: plain data under an app id, limited size, no prototype keys', () => {
  assert.ok(checkProfile('com.tencent.ig', { version: 1, lockKey: 'Backquote', controls: [{ id: 'a', x: 0.5 }] }));
  assert.ok(checkProfile('screen:192.168.1.50:5555', { version: 1, controls: [] }));
  assert.ok(checkProfile('com.tencent.ig', null)); // remove
  assert.ok(!checkProfile('__proto__', { version: 1 }));
  assert.ok(!checkProfile('has space', { version: 1 }));
  assert.ok(!checkProfile('com.a.b', 'text'));
  assert.ok(!checkProfile('com.a.b', [1, 2]));
  assert.ok(!checkProfile('com.a.b', JSON.parse('{"controls": [{"__proto__": {"x": 1}}]}')));
  assert.ok(!checkProfile('com.a.b', { blob: 'x'.repeat(300 * 1024) }));
  assert.ok(!checkProfile(42, {}));
});

test('the wallpaper link only serves TT Desk\'s own copy (wallpaper.<image type> in its data folder)', () => {
  const ud = path.join(path.sep, 'home', 'me', '.config', 'TT Desk');
  assert.ok(isOwnWallpaper(path.join(ud, 'wallpaper.png'), ud));
  assert.ok(isOwnWallpaper(path.join(ud, 'wallpaper.JPEG'), ud));
  assert.ok(!isOwnWallpaper(path.join(ud, 'settings.json'), ud));
  assert.ok(!isOwnWallpaper(path.join(ud, 'sub', 'wallpaper.png'), ud));
  assert.ok(!isOwnWallpaper(path.join(ud, '..', 'wallpaper.png'), ud));
  assert.ok(!isOwnWallpaper(path.join(path.sep, 'etc', 'passwd'), ud));
  assert.ok(!isOwnWallpaper(path.join(ud, 'wallpaper.svg'), ud));
  assert.ok(!isOwnWallpaper('', ud) && !isOwnWallpaper(null, ud) && !isOwnWallpaper(path.join(ud, 'wallpaper.png'), ''));
});

// Every settings key the window's code writes must be allowed, or the change would be silently dropped in the app
test('every setting written by the window code is on the allowed list', () => {
  const dir = path.join(__dirname, '..', 'src', 'renderer', 'js');
  const files = [];
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name.endsWith('.js') && files.push(path.join(d, e.name))));
  walk(dir);
  const found = new Set();
  for (const f of files) {
    if (f.endsWith('mock.js')) continue;
    const src = fs.readFileSync(f, 'utf8');
    // dd.invoke('settings:set', { key: ... }) and saveSettings({ key: ... }, ...) with literal keys
    for (const m of src.matchAll(/(?:'settings:set',\s*|saveSettings\(\s*)\{\s*([^}]*)/g)) {
      for (const k of m[1].matchAll(/(?:^|,)\s*([A-Za-z_]\w*)\s*:/g)) found.add(k[1]);
    }
    // Settings page controls: check('key'…), select('key'…), number('key'…), save({ wallpaper … }), togglePin('list'…)
    for (const m of src.matchAll(/\b(?:check|select|number|togglePin)\(\s*'([A-Za-z_]\w*)'/g)) found.add(m[1]);
    for (const m of src.matchAll(/\bsave\(\{\s*([A-Za-z_]\w*)\s*:/g)) found.add(m[1]);
  }
  for (const k of ['lastSerial', 'gamingTests', 'gamingEmulators', 'gameHints', 'pinnedTaskbar', 'pinnedDesktop', 'desktopLayout', 'widgetLayout', 'lang', 'bitRateMbps', 'widgets', 'wallpaper']) {
    assert.ok(found.has(k), `the source scan should find ${k}`);
  }
  const missing = [...found].filter((k) => !(k in RULES));
  assert.deepStrictEqual(missing, []);
});
