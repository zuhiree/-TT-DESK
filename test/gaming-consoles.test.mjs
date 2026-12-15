// TT Desk Gaming: console readiness on Android (src/renderer/js/gaming/consoles.js)
import test from 'node:test';
import assert from 'node:assert';
import * as K from '../src/renderer/js/gaming/consoles.js';

const vk = (major, minor) => ({ supported: true, version: { major, minor, patch: 0 }, level: 1 });

// Shapes as produced by parsers.parseDeviceCaps
const MALI_PHONE = { // MediaTek Dimensity 8400 class
  sdk: 36, release: '16', abis: ['arm64-v8a'], arm64: true, armv81: true, ramMB: 11459,
  gpu: { vendor: 'mali', renderer: 'ARM, Mali-G720 MC7', modelNumber: 720 }, vulkan: vk(1, 3), packages: ['come.nanodata.armsx2'],
};
const ADRENO_740 = {
  sdk: 35, release: '15', abis: ['arm64-v8a', 'armeabi-v7a'], arm64: true, armv81: true, ramMB: 11000,
  gpu: { vendor: 'adreno', renderer: 'Qualcomm, Adreno (TM) 740', modelNumber: 740 }, vulkan: vk(1, 3), packages: ['xendroid.compose', 'com.armsx3.play'],
};
const TV_BOX_32 = {
  sdk: 28, release: '9', abis: ['armeabi-v7a', 'armeabi'], arm64: false, armv81: null, ramMB: 3794,
  gpu: { vendor: 'mali', renderer: 'ARM, Mali-G31', modelNumber: 31 }, vulkan: { supported: false, version: null, level: null }, packages: [],
};

const byId = (r, id) => r.emulators.find((e) => e.emulator.id === id);

test('catalog: every emulator belongs to a possible console and has a package or a name rule', () => {
  for (const e of K.EMULATORS) {
    const con = K.CONSOLES.find((c) => c.id === e.console);
    assert.ok(con && con.possible, e.id);
    assert.ok(e.packages.length || e.namePattern, e.id);
    if (e.get && e.get.url) assert.match(e.get.url, /^https:\/\//);
  }
  assert.deepStrictEqual(K.consolesFor('playstation').map((c) => c.id), ['ps2', 'ps3', 'ps45']);
  assert.deepStrictEqual(K.consolesFor('xbox').map((c) => c.id), ['xbox', 'x360', 'xone']);
});

test('PS4/PS5 and Xbox One/Series are reported as impossible on Android', () => {
  assert.strictEqual(K.consoleReadiness('ps45', MALI_PHONE).status, 'impossible');
  assert.strictEqual(K.consoleReadiness('xone', ADRENO_740).status, 'impossible');
});

test('Mali phone: PS2 ready with the installed ARMSX2', () => {
  const r = K.consoleReadiness('ps2', MALI_PHONE);
  assert.strictEqual(r.status, 'ready');
  assert.strictEqual(r.emulators[0].emulator.id, 'armsx2');
  assert.deepStrictEqual(r.emulators[0].installed, { pkg: 'come.nanodata.armsx2', by: 'package' });
  assert.strictEqual(byId(r, 'nethersx2').verdict, 'meets');
});

test('Mali phone: PS3 meets the ARMSX3 minimum but not its recommended tier', () => {
  const r = K.consoleReadiness('ps3', MALI_PHONE);
  assert.strictEqual(r.status, 'get');
  const a = byId(r, 'armsx3');
  assert.strictEqual(a.verdict, 'meets');
  assert.strictEqual(a.recommended, false);
  assert.ok(a.checks.every((c) => c.ok === true));
  assert.strictEqual(byId(r, 'aps3e').verdict, 'unknown'); // no published requirements
});

test('Mali phone: Xbox 360 — aX360e meets its listed minimum, XenDroid is Adreno-only', () => {
  const r = K.consoleReadiness('x360', MALI_PHONE);
  assert.strictEqual(byId(r, 'ax360e').verdict, 'meets');
  assert.strictEqual(byId(r, 'xendroid').verdict, 'below');
  assert.strictEqual(r.status, 'get');
});

test('Adreno 740 phone: XenDroid installed and meeting → ready; ARMSX3 meets recommended tier', () => {
  assert.strictEqual(K.consoleReadiness('x360', ADRENO_740).status, 'ready');
  const ps3 = K.consoleReadiness('ps3', ADRENO_740);
  assert.strictEqual(ps3.status, 'ready');
  assert.strictEqual(byId(ps3, 'armsx3').recommended, true);
});

test('Adreno 7xx below 740 is "not tested" for XenDroid, Adreno 6xx is below', () => {
  const a730 = { ...ADRENO_740, gpu: { vendor: 'adreno', renderer: 'Adreno 730', modelNumber: 730 } };
  const a650 = { ...ADRENO_740, gpu: { vendor: 'adreno', renderer: 'Adreno 650', modelNumber: 650 } };
  assert.strictEqual(byId(K.consoleReadiness('x360', a730), 'xendroid').verdict, 'unknown');
  assert.strictEqual(byId(K.consoleReadiness('x360', a650), 'xendroid').verdict, 'below');
  assert.strictEqual(byId(K.consoleReadiness('ps3', a650), 'armsx3').verdict, 'meets');
});

test('32-bit TV box: nothing meets, with the reasons listed', () => {
  for (const id of ['ps2', 'ps3', 'x360']) {
    const r = K.consoleReadiness(id, TV_BOX_32);
    assert.notStrictEqual(r.status, 'ready', id);
  }
  const ps2 = K.consoleReadiness('ps2', TV_BOX_32);
  assert.strictEqual(ps2.status, 'below');
  const arm = byId(ps2, 'armsx2').checks.find((c) => c.key === 'arm64');
  assert.deepStrictEqual(arm, { key: 'arm64', need: 'arm64-v8a', have: 'armeabi-v7a', ok: false });
  const ps3 = byId(K.consoleReadiness('ps3', TV_BOX_32), 'armsx3');
  assert.strictEqual(ps3.checks.find((c) => c.key === 'gpu').ok, false); // Mali-G31 is older than G57
  assert.strictEqual(ps3.checks.find((c) => c.key === 'vulkan').ok, false);
  assert.strictEqual(ps3.checks.find((c) => c.key === 'armv81').ok, null); // not reported → unknown, not guessed
});

test('without a scan the status is "no-scan" and nothing is guessed', () => {
  const r = K.consoleReadiness('ps2', null);
  assert.strictEqual(r.status, 'no-scan');
  assert.ok(r.emulators.every((e) => e.verdict === 'unknown' && e.checks.length === 0));
});

test('installed emulators are also found by app label when the package is unknown', () => {
  const r = K.consoleReadiness('xbox', ADRENO_740, [{ pkg: 'io.github.someone.hakux', name: 'hakuX' }]);
  const h = byId(r, 'hakux');
  assert.deepStrictEqual(h.installed, { pkg: 'io.github.someone.hakux', by: 'name' });
  assert.strictEqual(h.verdict, 'meets');
  assert.strictEqual(r.status, 'ready');
});

test('RAM tolerance: an "8 GB" phone reporting 7.3 GiB passes, a 6 GB phone does not', () => {
  const ram = (mb) => K.checkRequirements({ ramGB: 8 }, { ramMB: mb })[0].ok;
  assert.strictEqual(ram(7476), true);
  assert.strictEqual(ram(5600), false);
  assert.strictEqual(ram(null), null);
});

test('helpers', () => {
  assert.strictEqual(K.maliValhallOrNewer(720), true);
  assert.strictEqual(K.maliValhallOrNewer(57), true);
  assert.strictEqual(K.maliValhallOrNewer(52), false);
  assert.strictEqual(K.maliValhallOrNewer(76), null);
  assert.strictEqual(K.androidVersionForSdk(30), '11');
  assert.strictEqual(K.playStoreUrl('come.nanodata.armsx2'), 'https://play.google.com/store/apps/details?id=come.nanodata.armsx2');
});

// ---------------------------------------------------------------- A2: starting a game in an emulator

test('launch recipes: ARMSX2 opens the file (VIEW + data), NetherSX2 takes bootPath with a fresh task', () => {
  const armsx2 = K.EMULATORS.find((e) => e.id === 'armsx2');
  const nether = K.EMULATORS.find((e) => e.id === 'nethersx2');
  assert.deepStrictEqual(K.launchSpec(armsx2, 'come.nanodata.armsx2'), {
    components: ['come.nanodata.armsx2/com.armsx2.MainActivity', 'come.nanodata.armsx2/kr.co.iefriends.pcsx2.MainActivity'],
    action: 'android.intent.action.VIEW', mode: 'data', clearTask: false,
  });
  assert.deepStrictEqual(K.launchSpec(armsx2, 'com.armsx2').components, ['com.armsx2/.MainActivity']);
  assert.deepStrictEqual(K.launchSpec(nether, 'xyz.aethersx2.android'), {
    components: ['xyz.aethersx2.android/.EmulationActivity'], action: 'android.intent.action.MAIN', mode: 'extra:bootPath', clearTask: true,
  });
  assert.strictEqual(K.launchSpec(armsx2, 'unknown.pkg'), null);
  // every package an emulator is detected by has a launch recipe, when the emulator has any
  for (const em of K.EMULATORS.filter((e) => e.launch)) for (const p of em.packages) assert.ok(K.launchSpec(em, p), `${em.id} ${p}`);
  // PS3 recipes (A5): ARMSX3 takes folders and ISOs the same way; aPS3e differs
  const aps3e = K.EMULATORS.find((e) => e.id === 'aps3e');
  assert.deepStrictEqual(K.launchSpec(aps3e, 'aenu.aps3e'), { components: ['aenu.aps3e/aenu.aps3e.EmulatorActivity'], action: 'aenu.intent.action.APS3E', mode: 'extrauri:iso_uri', clearTask: false });
  assert.deepStrictEqual(K.launchSpec(aps3e, 'aenu.aps3e', 'folder').mode, 'extra:game_dir');
  const armsx3 = K.EMULATORS.find((e) => e.id === 'armsx3');
  assert.deepStrictEqual(K.launchSpec(armsx3, 'com.armsx3', 'folder'), K.launchSpec(armsx3, 'com.armsx3'));
  assert.strictEqual(K.launchSpec(K.EMULATORS.find((e) => e.id === 'armsx2'), 'come.nanodata.armsx2', 'folder').mode, 'data'); // no override
  // Xbox 360 / Xbox recipes from ES-DE (A4)
  assert.deepStrictEqual(K.launchSpec(K.EMULATORS.find((e) => e.id === 'ax360e'), 'aenu.ax360e.free'),
    { components: ['aenu.ax360e.free/aenu.ax360e.EmulatorActivity'], action: 'aenu.intent.action.AX360E', mode: 'extrauri:game_uri', clearTask: false });
  assert.deepStrictEqual(K.launchSpec(K.EMULATORS.find((e) => e.id === 'xendroid'), 'xendroid.compose'),
    { components: ['xendroid.compose/.EmulatorHostActivity'], action: null, mode: 'data', clearTask: false });
});

test('gameLaunchers: only installed emulators with a recipe; the user\'s choice first', () => {
  const caps = { arm64: true, abis: ['arm64-v8a'], sdk: 35, packages: ['come.nanodata.armsx2', 'xyz.aethersx2.android'] };
  assert.deepStrictEqual(K.gameLaunchers('ps2', caps).map((l) => l.id), ['armsx2', 'nethersx2']);
  assert.deepStrictEqual(K.gameLaunchers('ps2', caps, [], 'nethersx2').map((l) => l.id), ['nethersx2', 'armsx2']);
  assert.deepStrictEqual(K.gameLaunchers('ps2', { ...caps, packages: [] }), []);
  // without a capability scan the installed-apps list is enough to find the emulator
  assert.deepStrictEqual(K.gameLaunchers('ps2', null, [{ pkg: 'xyz.aethersx2.android', name: 'NetherSX2' }]).map((l) => l.pkg), ['xyz.aethersx2.android']);
  assert.deepStrictEqual(K.gameLaunchers('x360', { ...caps, packages: ['aenu.ax360e'] }).map((l) => l.id), ['ax360e']);
  assert.deepStrictEqual(K.gameLaunchers('ps3', { ...caps, packages: ['aenu.aps3e'] }).map((l) => [l.id, l.spec.mode, l.folderSpec.mode]), [['aps3e', 'extrauri:iso_uri', 'extra:game_dir']]);
});

// T11: PS5/PS4 and Xbox Series/One are never emulated; the makers' own Remote Play / Cloud gaming is offered instead
test('consoles that cannot run on Android point to the official apps and pages', () => {
  for (const id of ['ps45', 'xone']) {
    const r = K.consoleReadiness(id, MALI_PHONE);
    assert.strictEqual(r.status, 'impossible');
    assert.deepStrictEqual(r.emulators, [], `${id}: no emulator is ever listed`);
  }
  const ps = K.remoteOptions('ps-remote', MALI_PHONE);
  assert.deepStrictEqual(ps.map((o) => [o.id, o.kind, o.method, o.installed]), [
    ['ps-remote-play', 'app', 'remote-play', false],
    ['ps-app', 'app', 'companion', false],
  ]);
  assert.strictEqual(ps[0].pkg, 'com.playstation.remoteplay');
  // found from the capability scan or from the installed-apps list
  assert.strictEqual(K.remoteOptions('ps-remote', { ...MALI_PHONE, packages: ['com.playstation.remoteplay'] })[0].installed, true);
  assert.strictEqual(K.remoteOptions('ps-remote', null, [{ pkg: 'com.playstation.remoteplay', name: 'PS Remote Play' }])[0].installed, true);
  assert.strictEqual(K.remoteOptions('ps-remote', null)[0].installed, false);
  const xb = K.remoteOptions('xbox-remote', MALI_PHONE, [{ pkg: 'com.microsoft.xboxone.smartglass', name: 'Xbox' }]);
  assert.deepStrictEqual(xb.map((o) => [o.id, o.kind, o.method, o.installed]), [
    ['xbox-cloud', 'web', 'cloud', null],
    ['xbox-remote-play', 'web', 'remote-play', null],
    ['xbox-app', 'app', 'companion', true],
  ]);
  // only the makers' own https pages are ever opened
  for (const o of xb.filter((x) => x.kind === 'web')) assert.match(o.url, /^https:\/\/www\.xbox\.com\/(play|remoteplay)$/);
  assert.deepStrictEqual(K.remoteOptions('nope', MALI_PHONE), []);
  // Microsoft supports the Xbox pages from Android 12 (SDK 31): an older phone gets a warning, an unknown one none
  assert.deepStrictEqual(xb.map((o) => o.androidOk), [true, true, null]);
  assert.deepStrictEqual(K.remoteOptions('xbox-remote', { ...MALI_PHONE, sdk: 28 }).map((o) => o.androidOk), [false, false, null]);
  assert.deepStrictEqual(K.remoteOptions('xbox-remote', null).map((o) => o.androidOk), [null, null, null]);
});

test('every text the official-options card uses exists in English and Arabic', async () => {
  globalThis.document ??= { documentElement: {} }; // setLang marks the page's language
  const I = await import('../src/renderer/js/i18n.js');
  const keys = new Set(['gAltPs', 'gAltXbox', 'gRmCompanion', 'gRmInBrowser', 'gRmOpenPhone', 'gRmOpen', 'gRmNeeds', 'gRmBlack', 'gViaOfficial', 'gRmOldAndroid']);
  for (const list of Object.values(K.REMOTE_OPTIONS)) for (const o of list) for (const k of ['what', 'needs', 'note']) if (o[k]) keys.add(o[k]);
  for (const lang of ['en', 'ar']) {
    I.setLang(lang);
    for (const k of keys) {
      assert.notStrictEqual(I.t(k), k, `${lang}: ${k}`);
      if (lang === 'ar') assert.match(I.t(k), /[\u0600-\u06FF]/, `ar: ${k} is translated, not the English fallback`);
    }
  }
  I.setLang('en');
});
