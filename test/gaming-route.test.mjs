// TT Desk Gaming T16a: one answer to "how does this run, and what can I press?" (src/renderer/js/gaming/route.js)
import test from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import * as L from '../src/renderer/js/gaming/library.js';
import * as K from '../src/renderer/js/gaming/consoles.js';
import * as R from '../src/renderer/js/gaming/route.js';

const S = 'PHONE1';
const DEVICE = { model: 'Xiaomi 15T', canWindows: true, abi: 'arm64-v8a' };
const android = (extra = {}) => ({ ...L.androidGameEntry({ pkg: 'com.game.one', name: 'Game One' }, { serial: S, device: DEVICE }), ...extra });
const LAUNCHER = { id: 'armsx2', name: 'ARMSX2', pkg: 'come.nanodata.armsx2', spec: { components: ['x/y'], mode: 'data' }, folderSpec: null };
const disc = (test = null, launcher = LAUNCHER, game = { path: '/sdcard/Games/PS2/a.iso', title: 'Castle Tale' }) =>
  L.emulatedGameEntry(game, { serial: S, consoleId: 'ps2', platform: 'playstation', device: DEVICE, launcher, test });

test('every execution method has one state; the PC methods are not available yet', () => {
  for (const m of Object.values(L.METHOD)) assert.ok(['available', 'partial', 'official', 'not-yet'].includes(R.methodState(m.id)), m.id);
  assert.strictEqual(R.methodState('android-native'), 'available');
  assert.strictEqual(R.methodState('emulation'), 'partial');
  assert.strictEqual(R.methodState('remote-play'), 'official');
  assert.strictEqual(R.methodState('cloud'), 'official');
  for (const id of ['native-pc', 'compat-layer', 'pc-to-phone', 'made-up']) assert.strictEqual(R.methodState(id), 'not-yet', id);
});

test('Android game: Play when connected, Show when running, a reason otherwise', () => {
  const r = R.gameRoute(android(), { connectedSerial: S });
  assert.deepStrictEqual([r.action, r.label, r.why, r.runsOn, r.encodedOn, r.verified, r.tested], ['play', 'gPlay', null, 'device', 'device', true, true]);
  assert.deepStrictEqual([R.gameRoute(android({ running: true }), { connectedSerial: S }).action, R.gameRoute(android({ running: true }), { connectedSerial: S }).label], ['show', 'gShowWindow']);
  assert.strictEqual(R.gameRoute(android(), {}).why, R.WHY.NO_DEVICE);
  assert.strictEqual(R.gameRoute(android(), { connectedSerial: 'OTHER' }).why, R.WHY.OTHER_DEVICE);
  assert.strictEqual(R.gameRoute(android({ launch: null }), { connectedSerial: S }).why, R.WHY.NO_LAUNCH);
  assert.strictEqual(R.gameRoute(null), null);
});

test('console game: Try until it is confirmed, Play after "it works", Try again after "it fails"', () => {
  const nt = R.gameRoute(disc(), { connectedSerial: S });
  assert.deepStrictEqual([nt.action, nt.label, nt.engine, nt.verified, nt.tested, nt.method], ['try', 'gTry', 'ARMSX2', false, false, 'emulation']);
  const ok = R.gameRoute(disc({ result: 'works', emulator: 'armsx2' }), { connectedSerial: S });
  assert.deepStrictEqual([ok.action, ok.label, ok.verified, ok.tested], ['play', 'gPlay', true, true]);
  const bad = R.gameRoute(disc({ result: 'fails', emulator: 'armsx2' }), { connectedSerial: S });
  assert.deepStrictEqual([bad.action, bad.label, bad.verified, bad.tested], ['try', 'gTry', false, true]);
  assert.strictEqual(R.gameRoute({ ...disc(), running: true }, { connectedSerial: S }).action, 'show');
  assert.strictEqual(R.gameRoute(disc(), { connectedSerial: null }).why, R.WHY.NO_DEVICE);
});

test('console game without a usable emulator: the right reason and a way to the console page', () => {
  const none = R.gameRoute(disc(null, null), { connectedSerial: S });
  assert.deepStrictEqual([none.action, none.label, none.why, none.next], ['none', null, R.WHY.NO_EMULATOR, 'console-page']);
  // an installed emulator that cannot take a game folder is named, not reported as "no emulator"
  const folder = disc(null, LAUNCHER, { path: '/sdcard/Games/PS3/GAME', title: 'Folder Game', isFolder: true });
  assert.strictEqual(folder.launch, null);
  assert.deepStrictEqual(folder.emulatorNoFolders, { id: 'armsx2', name: 'ARMSX2' });
  const r = R.gameRoute(folder, { connectedSerial: S });
  assert.deepStrictEqual([r.action, r.why, r.engine, r.next], ['none', R.WHY.NO_FOLDERS, 'ARMSX2', 'console-page']);
  // with a folder-capable emulator the same game can be tried
  const ok = disc(null, { ...LAUNCHER, folderSpec: { components: ['x/y'], mode: 'extra:path' } }, { path: '/sdcard/Games/PS3/GAME', title: 'Folder Game', isFolder: true });
  assert.strictEqual(ok.emulatorNoFolders, null);
  assert.strictEqual(R.gameRoute(ok, { connectedSerial: S }).action, 'try');
});

test('a method TT Desk does not run yet never gets a button, even with a launch recipe or "works"', () => {
  for (const method of ['native-pc', 'compat-layer', 'pc-to-phone']) {
    const e = { ...android(), method, status: L.STATUS.SUPPORTED, running: true };
    const r = R.gameRoute(e, { connectedSerial: S });
    assert.deepStrictEqual([r.action, r.label, r.why], ['none', null, R.WHY.NOT_YET], method);
    assert.strictEqual(R.canStart(r), false);
  }
  // an unknown launch kind is not started either
  assert.strictEqual(R.gameRoute({ ...android(), launch: { kind: 'steam', serial: S } }, { connectedSerial: S }).why, R.WHY.NO_LAUNCH);
});

test('the route agrees with the library rules (canPlay / canTry) for every combination', () => {
  const statuses = Object.values(L.STATUS);
  const serials = [null, S, 'OTHER'];
  let n = 0;
  for (const base of [android(), disc(), disc(null, null)]) {
    for (const status of statuses) for (const running of [false, true]) for (const connectedSerial of serials) {
      const e = { ...base, status, running };
      const r = R.gameRoute(e, { connectedSerial });
      const play = L.canPlay(e, { connectedSerial });
      const tryIt = L.canTry(e, { connectedSerial });
      const label = `${e.id} ${status} running=${running} ${connectedSerial}`;
      if (running) {
        // a game already running is always brought forward when its device is connected, whatever its status
        assert.strictEqual(r.action, e.launch && connectedSerial === S ? 'show' : 'none', label);
      } else {
        assert.strictEqual(R.canStart(r), play || tryIt, label);
        if (R.canStart(r)) assert.strictEqual(r.action, play ? 'play' : 'try', label);
      }
      if (r.action === 'play') assert.ok(r.verified, 'Play only for a verified game');
      n++;
    }
  }
  assert.strictEqual(n, 3 * statuses.length * 2 * 3);
});

test('console-page rows: emulator and official-option buttons come from one place', () => {
  const ev = (installed, verdict, get) => ({ emulator: { id: 'x', name: 'X Emu', get }, installed, verdict });
  assert.deepStrictEqual(R.emulatorActions(ev({ pkg: 'x.emu' }, 'meets', { play: 'x.emu' })), [{ kind: 'open', pkg: 'x.emu', name: 'X Emu', game: true, primary: true, label: 'gOpenEmu', method: 'emulation' }]);
  assert.deepStrictEqual(R.emulatorActions(ev(null, 'meets', { play: 'x.emu', url: 'https://x.example' })).map((a) => [a.kind, a.pkg || a.url]), [['install', 'x.emu'], ['website', 'https://x.example']]);
  assert.deepStrictEqual(R.emulatorActions(ev(null, 'below', { play: 'x.emu' })), [], 'below the published minimum: nothing to install');
  assert.deepStrictEqual(R.emulatorActions(ev(null, 'unknown', null)), []);
  // T11 options
  const ps = K.remoteOptions('ps-remote', { packages: ['com.playstation.remoteplay'] });
  assert.deepStrictEqual(ps.map((o) => R.remoteActions(o).map((a) => [a.kind, a.game ?? null, a.primary ?? false])), [[['open', true, true]], [['install', null, false]]]);
  const xb = K.remoteOptions('xbox-remote', { packages: ['com.microsoft.xboxone.smartglass'] });
  assert.deepStrictEqual(xb.map((o) => R.remoteActions(o).map((a) => [a.kind, a.url || a.pkg, a.game ?? null])), [
    [['open-page', 'https://www.xbox.com/play', true]],
    [['open-page', 'https://www.xbox.com/remoteplay', true]],
    [['open', 'com.microsoft.xboxone.smartglass', false]],
  ]);
  assert.deepStrictEqual(R.remoteActions({ kind: 'web', url: 'javascript:alert(1)', method: 'cloud' }), [], 'only https pages');
  // every real emulator in the catalogue gives at most one primary action
  for (const em of K.EMULATORS) for (const installed of [null, { pkg: em.packages[0] }]) {
    const acts = R.emulatorActions({ emulator: em, installed, verdict: 'meets' });
    assert.ok(acts.filter((a) => a.primary).length <= 1, em.id);
  }
});

test('the Gaming Center asks route.js: no page decides Play/Try on its own', () => {
  const ui = fs.readFileSync(new URL('../src/renderer/js/ui/gaming.js', import.meta.url), 'utf8');
  assert.ok(!/L\.canPlay\(|L\.canTry\(/.test(ui), 'gaming.js must not call canPlay/canTry directly');
  assert.ok(!/t\('gPlay'\)|t\('gTry'\)/.test(ui), 'start labels come from the route');
  assert.ok(!/class="[^"]*(g-emu-open|g-rm-open|g-rm-web|g-emu-play|g-emu-web)[^"]*"/.test(ui.replace(/const OPTION_CLS[^;]+;/, '')), 'console-page buttons are built by optionButtons only');
  assert.ok(/R\.gameRoute\(/.test(ui) && /R\.emulatorActions\(/.test(ui) && /R\.remoteActions\(/.test(ui));
});
