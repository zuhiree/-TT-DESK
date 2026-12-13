'use strict';
// Integration: the whole skin store against a fake GitHub (catalog, previews, packages), with a real
// file system in a temporary user-data folder.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createSkinStore } = require('../src/main/skins');
const { normalizeCatalogUrl } = require('../src/main/skins/providers');
const f = require('./helpers/skin-fixtures');

const GH = 'https://raw.githubusercontent.com/tt/skins/main';
const CATALOG = `${GH}/catalog.json`;

function setup({ entries, routes = {}, settings = {}, appVersion = '1.4.0', bundled = null } = {}) {
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-ud-'));
  const pkg1 = f.makePackage();
  const entry1 = f.catalogEntry(pkg1, { preview: `${GH}/p/ocean.png`, download: `${GH}/k/ocean-1.0.0.ttskin` });
  const catalog = { catalogVersion: 1, name: 'Official', skins: entries || [entry1] };
  const r = { [CATALOG]: JSON.stringify(catalog), [`${GH}/k/ocean-1.0.0.ttskin`]: pkg1, [`${GH}/p/ocean.png`]: f.png(8, 5), ...routes };
  let st = { lang: 'ar', wallpaper: 'aurora', customWallpaper: '', skin: '', skinWallpaper: null, pinnedTaskbar: ['com.whatsapp'], bitRateMbps: 12, ...settings };
  const log = [];
  const store = createSkinStore({
    userData,
    appVersion,
    fetcher: f.fakeFetch(r, log),
    settings: { get: () => st, set: (p) => (st = { ...st, ...p }) },
    officialCatalogUrl: CATALOG,
    bundledCatalogFile: bundled,
  });
  return { store, userData, routes: r, log, catalog, entry1, pkg1, settings: () => st, root: path.join(userData, 'skins') };
}

const err = async (p) => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  return null;
};

test('install → apply → restore keeps every other setting', async () => {
  const s = setup();
  await s.store.init();
  const cat = await s.store.catalog();
  assert.strictEqual(cat.sources[0].state, 'online');
  assert.strictEqual(cat.skins[0].installed, null);
  assert.match(cat.skins[0].previewUrl, /^ddicon:\/\/skinpreview\/[a-f0-9]{32}$/);

  const phases = [];
  const r = await s.store.install('test.ocean', (p) => phases.push(p.phase));
  assert.deepStrictEqual([...new Set(phases)], ['download', 'extract', 'verify', 'install']);
  assert.strictEqual(r.record.version, '1.0.0');
  assert.ok(fs.existsSync(path.join(s.root, 'installed', 'test.ocean', 'theme.json')));
  assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'staging')), [], 'staging is cleaned');
  assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'tmp')), [], 'temporary download is removed');
  assert.strictEqual((await s.store.catalog()).skins[0].installed.version, '1.0.0');

  const before = { ...s.settings() };
  const applied = await s.store.apply('test.ocean');
  assert.strictEqual(applied.settings.skin, 'test.ocean');
  assert.strictEqual(applied.settings.wallpaper, 'skin');
  assert.deepStrictEqual(applied.settings.skinWallpaper, { id: 'test.ocean', file: 'wallpapers/main.png', dark: true });
  assert.strictEqual(applied.active.skin.appearance.icons.start, 'ddicon://skin/test.ocean/icons/start.png?v=1.0.0');
  assert.strictEqual(applied.hasBackup, true);
  for (const k of ['lang', 'pinnedTaskbar', 'bitRateMbps']) assert.deepStrictEqual(applied.settings[k], before[k], `${k} unchanged`);
  const backup = JSON.parse(fs.readFileSync(path.join(s.root, 'appearance-backup.json'), 'utf8'));
  assert.deepStrictEqual(Object.keys(backup.appearance).sort(), ['customWallpaper', 'skin', 'skinWallpaper', 'wallpaper']);

  const restored = await s.store.restore();
  assert.strictEqual(restored.settings.skin, '');
  assert.strictEqual(restored.settings.wallpaper, 'aurora');
  assert.strictEqual(restored.settings.lang, 'ar');
  // and back again: restore toggles between the two last looks
  assert.strictEqual((await s.store.restore()).settings.skin, 'test.ocean');
});

test('assets are served only from installed skins, previews only if they are images', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  assert.strictEqual(s.store.asset('test.ocean', 'icons/start.png').type, 'image/png');
  for (const bad of ['../installed.json', 'icons/../../installed.json', 'theme.json', 'icons/nope.png', '/etc/passwd', 'icons\\start.png']) {
    assert.strictEqual(s.store.asset('test.ocean', bad), null, bad);
  }
  assert.strictEqual(s.store.asset('other.skin', 'icons/start.png'), null);
  const cat = await s.store.catalog();
  const key = cat.skins[0].previewUrl.split('/').pop();
  assert.strictEqual((await s.store.preview(key)).type, 'image/png');
  assert.strictEqual(await s.store.preview('0'.repeat(32)), null);
  assert.strictEqual(await s.store.preview('../x'), null);
});

test('a checksum mismatch installs nothing', async () => {
  const s = setup();
  const e1 = { ...s.entry1, sha256: 'b'.repeat(64) };
  const t = setup({ entries: [e1] });
  const e = await err(t.store.install('test.ocean'));
  assert.strictEqual(e.code, 'checksum');
  assert.ok(!fs.existsSync(path.join(t.root, 'installed', 'test.ocean')));
  assert.deepStrictEqual((await t.store.installed()).skins, []);
});

test('update is atomic: a failed update keeps the working version', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  await s.store.apply('test.ocean');

  // v1.1.0 with a different wallpaper: installs and replaces v1.0.0
  const pkg2 = f.makePackage(f.theme({ version: '1.1.0' }), [{ name: 'wallpapers/main.png', data: f.png(6, 4, [200, 0, 0]) }]);
  const e2 = f.catalogEntry(pkg2, { version: '1.1.0', preview: `${GH}/p/ocean.png`, download: `${GH}/k/ocean-1.1.0.ttskin` });
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [e2] });
  s.routes[`${GH}/k/ocean-1.1.0.ttskin`] = pkg2;
  const cat = await s.store.catalog(true);
  assert.strictEqual(cat.skins[0].updateAvailable, true);
  const up = await s.store.install('test.ocean');
  assert.strictEqual(up.record.version, '1.1.0');
  assert.strictEqual(up.reapply, true, 'the active skin is re-applied after an update');
  assert.strictEqual(up.active.skin.version, '1.1.0');

  // v1.2.0 is broken (theme.json points at a missing file): v1.1.0 must survive untouched
  const pkg3 = f.createZip(f.packageEntries(f.theme({ version: '1.2.0' })).filter((x) => x.name !== 'icons/start.png'));
  const e3 = f.catalogEntry(pkg3, { version: '1.2.0', preview: `${GH}/p/ocean.png`, download: `${GH}/k/ocean-1.2.0.ttskin` });
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [e3] });
  s.routes[`${GH}/k/ocean-1.2.0.ttskin`] = pkg3;
  await s.store.catalog(true);
  assert.strictEqual((await err(s.store.install('test.ocean'))).code, 'missing-asset');
  const inst = (await s.store.installed()).skins;
  assert.strictEqual(inst[0].version, '1.1.0');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(s.root, 'installed', 'test.ocean', 'theme.json'))).version, '1.1.0');
  assert.strictEqual((await s.store.active()).skin.version, '1.1.0');
});

test('an update that renames the chosen wallpaper shows the skin\'s new main wallpaper, not the default', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  await s.store.apply('test.ocean');
  assert.strictEqual(s.settings().skinWallpaper.file, 'wallpapers/main.png');

  // 2.0.0 has new wallpapers and no main.png any more
  const t2 = f.theme({ version: '2.0.0', wallpaper: { file: 'wallpapers/sea-day.png', dark: false }, wallpapers: [{ file: 'wallpapers/sea-night.png', dark: true }] });
  const entries = f.packageEntries(t2, [{ name: 'wallpapers/sea-day.png', data: f.png(4, 3, [200, 220, 240]) }, { name: 'wallpapers/sea-night.png', data: f.png(4, 3, [5, 10, 30]) }])
    .filter((x) => x.name !== 'wallpapers/main.png');
  const pkg2 = f.createZip(entries);
  const e2 = f.catalogEntry(pkg2, { version: '2.0.0', preview: `${GH}/p/ocean.png`, download: `${GH}/k/ocean-2.0.0.ttskin` });
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [e2] });
  s.routes[`${GH}/k/ocean-2.0.0.ttskin`] = pkg2;
  await s.store.catalog(true);
  const up = await s.store.install('test.ocean');
  assert.strictEqual(up.record.version, '2.0.0');
  const active = await s.store.active();
  assert.deepStrictEqual(active.errors, []);
  assert.strictEqual(active.wallpaper.url, 'ddicon://skin/test.ocean/wallpapers/sea-day.png?v=2.0.0');
  assert.strictEqual(active.wallpaper.file, 'wallpapers/sea-day.png');
  assert.deepStrictEqual(s.settings().skinWallpaper, { id: 'test.ocean', file: 'wallpapers/sea-day.png', dark: false }, 'the setting is repaired');
  assert.strictEqual(s.settings().wallpaper, 'skin');
});

test('rollback: when saving the install record fails, the previous version is put back', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  const { installer, registry } = s.store._internals;
  const pkg2 = f.makePackage(f.theme({ version: '1.1.0' }));
  fs.writeFileSync(path.join(s.userData, 'v2.ttskin'), pkg2);
  const orig = registry.put.bind(registry);
  registry.put = async () => {
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  };
  const e = await err(installer.installFile(path.join(s.userData, 'v2.ttskin')));
  registry.put = orig;
  assert.strictEqual(e.code, 'install-failed');
  assert.strictEqual(JSON.parse(fs.readFileSync(path.join(s.root, 'installed', 'test.ocean', 'theme.json'))).version, '1.0.0');
  assert.strictEqual(registry.get('test.ocean').version, '1.0.0');
  assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'staging')), []);
});

test('remove: an active skin falls back to the default look', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  await s.store.apply('test.ocean');
  const r = await s.store.remove('test.ocean');
  assert.strictEqual(r.settings.skin, '');
  assert.strictEqual(r.settings.wallpaper, 'petals');
  assert.strictEqual(r.settings.skinWallpaper, null);
  assert.ok(!fs.existsSync(path.join(s.root, 'installed', 'test.ocean')));
  // the backup still names the removed skin: restoring falls back gracefully
  const back = await s.store.restore();
  assert.strictEqual(back.settings.skin, '');
  assert.strictEqual(back.settings.wallpaper, 'petals');
});

test('wallpaper packs: choose one wallpaper, the skin stays', async () => {
  const pack = f.theme({ id: 'test.walls', type: 'wallpapers', wallpapers: [{ file: 'wallpapers/main.png', dark: true, name: 'Main' }, { file: 'wallpapers/two.png' }] });
  delete pack.appearance;
  delete pack.wallpaper;
  const pkg = f.makePackage(pack, [{ name: 'wallpapers/two.png', data: f.png() }]);
  const s = setup({ settings: { skin: '' } });
  const e = f.catalogEntry(pkg, { id: 'test.walls', type: 'wallpapers', preview: `${GH}/p/ocean.png`, download: `${GH}/k/walls.ttskin` });
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [s.entry1, e] });
  s.routes[`${GH}/k/walls.ttskin`] = pkg;
  await s.store.catalog(true);
  await s.store.install('test.ocean');
  await s.store.apply('test.ocean');
  await s.store.install('test.walls');
  assert.strictEqual((await err(s.store.apply('test.walls'))).code, 'theme-invalid');
  const r = await s.store.applyWallpaper('test.walls', 'wallpapers/two.png');
  assert.strictEqual(r.settings.skin, 'test.ocean');
  assert.deepStrictEqual(r.settings.skinWallpaper, { id: 'test.walls', file: 'wallpapers/two.png', dark: false });
  assert.match(r.active.wallpaper.url, /^ddicon:\/\/skin\/test\.walls\/wallpapers\/two\.png/);
  assert.strictEqual((await err(s.store.applyWallpaper('test.walls', '../theme.json'))).code, 'not-found');
});

test('Pro skins stay locked; incompatible skins are refused', async () => {
  const s = setup();
  const pro = { ...s.entry1, id: 'test.pro', tier: 'pro', download: undefined, sha256: undefined };
  const newer = { ...s.entry1, id: 'test.newer', minAppVersion: '9.0.0' };
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [s.entry1, pro, newer] });
  const cat = await s.store.catalog(true);
  const by = Object.fromEntries(cat.skins.map((x) => [x.id, x]));
  assert.strictEqual(by['test.pro'].locked, true);
  assert.strictEqual(by['test.ocean'].locked, false);
  assert.strictEqual(by['test.newer'].compatible, false);
  assert.strictEqual(cat.entitlement.plan, null);
  assert.strictEqual((await err(s.store.install('test.pro'))).code, 'locked');
  assert.strictEqual((await err(s.store.install('test.newer'))).code, 'incompatible');
  assert.strictEqual((await err(s.store.install('not.there'))).code, 'not-found');
});

test('offline: last good copy, then the copy bundled with the app', async () => {
  const bundledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-b-'));
  const s0 = setup();
  fs.writeFileSync(path.join(bundledDir, 'catalog.json'), JSON.stringify({ catalogVersion: 1, name: 'Bundled', skins: [s0.entry1] }));
  const s = setup({ bundled: path.join(bundledDir, 'catalog.json') });
  assert.strictEqual((await s.store.catalog(true)).sources[0].state, 'online');
  delete s.routes[CATALOG];
  assert.strictEqual((await s.store.catalog(true)).sources[0].state, 'cached');
  fs.rmSync(path.join(s.root, 'cache', 'catalog-official.json'));
  const b = await s.store.catalog(true);
  assert.strictEqual(b.sources[0].state, 'bundled');
  assert.strictEqual(b.skins.length, 1);
  const none = setup();
  delete none.routes[CATALOG];
  const n = await none.store.catalog(true);
  assert.strictEqual(n.sources[0].state, 'error');
  assert.deepStrictEqual(n.skins, []);
});

test('relative paths: a catalog read from a commit installs from that commit, online or bundled', async () => {
  const AT = 'https://raw.githubusercontent.com/tt/skins/9f8e7d6c';
  const pkg = f.makePackage();
  const entry = f.catalogEntry(pkg, { preview: 'previews/ocean.png', download: 'packages/ocean-1.0.0.ttskin' });
  const bundledDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-rel-'));
  fs.writeFileSync(path.join(bundledDir, 'catalog.json'), JSON.stringify({ catalogVersion: 1, skins: [entry] }));
  const routes = { [`${AT}/catalog.json`]: JSON.stringify({ catalogVersion: 1, skins: [entry] }), [`${AT}/packages/ocean-1.0.0.ttskin`]: pkg, [`${AT}/previews/ocean.png`]: f.png(8, 5) };
  const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'sk-ud-'));
  const log = [];
  let st = { skin: '', wallpaper: 'petals' };
  const store = createSkinStore({
    userData, appVersion: '1.4.0', fetcher: f.fakeFetch(routes, log),
    settings: { get: () => st, set: (p) => (st = { ...st, ...p }) },
    officialCatalogUrl: `${AT}/catalog.json`, bundledCatalogFile: path.join(bundledDir, 'catalog.json'),
  });
  await store.init();
  const cat = await store.catalog(true);
  assert.strictEqual(cat.sources[0].state, 'online');
  assert.ok(await store.preview(new URL(cat.skins[0].previewUrl).pathname.slice(1)), 'preview from the commit');
  await store.install('test.ocean');
  assert.ok(log.includes(`${AT}/packages/ocean-1.0.0.ttskin`), 'package downloaded from the same commit');
  await store.remove('test.ocean');
  // offline: the bundled copy resolves against the same address
  delete routes[`${AT}/catalog.json`];
  fs.rmSync(path.join(userData, 'skins', 'cache', 'catalog-official.json'));
  const b = await store.catalog(true);
  assert.strictEqual(b.sources[0].state, 'bundled');
  await store.install('test.ocean');
  assert.strictEqual(log.filter((u) => u === `${AT}/packages/ocean-1.0.0.ttskin`).length, 2);
});

test('only GitHub-hosted catalogs and files are used', async () => {
  const s = setup();
  const offsite = { ...s.entry1, id: 'test.offsite', download: 'https://evil.example.com/x.ttskin' };
  s.routes[CATALOG] = JSON.stringify({ catalogVersion: 1, skins: [s.entry1, offsite] });
  const cat = await s.store.catalog(true);
  assert.deepStrictEqual(cat.skins.map((x) => x.id), ['test.ocean']);
  assert.ok(cat.sources[0].rejected.some((r) => r.id === 'test.offsite'));
  assert.strictEqual(normalizeCatalogUrl('https://github.com/a/b/blob/main/catalog.json'), 'https://raw.githubusercontent.com/a/b/main/catalog.json');
  assert.strictEqual(normalizeCatalogUrl('https://someone.github.io/skins/catalog.json'), 'https://someone.github.io/skins/catalog.json');
  for (const bad of ['https://evil.example.com/catalog.json', 'http://raw.githubusercontent.com/a/b/main/catalog.json', 'https://raw.githubusercontent.com/a/b/main/readme.md', 'https://gist.github.com/x']) {
    assert.throws(() => normalizeCatalogUrl(bad), bad);
  }
});

test('community catalogs: added after a check, cannot replace official skins', async () => {
  const s = setup();
  const COMM = 'https://raw.githubusercontent.com/someone/skins/main/catalog.json';
  const fake = { ...s.entry1, name: 'Fake Ocean', download: 'https://raw.githubusercontent.com/someone/skins/main/evil.ttskin' };
  const other = { ...s.entry1, id: 'community.sunny', download: 'https://raw.githubusercontent.com/someone/skins/main/sunny.ttskin' };
  s.routes[COMM] = JSON.stringify({ catalogVersion: 1, name: 'Someone', skins: [fake, other] });
  assert.strictEqual((await err(s.store.addSource('https://raw.githubusercontent.com/someone/skins/main/missing.json'))).code, 'catalog-invalid');
  await s.store.addSource('https://github.com/someone/skins/blob/main/catalog.json');
  assert.deepStrictEqual(s.settings().skinSources.map((x) => x.url), [COMM]);
  const cat = await s.store.catalog(true);
  const ocean = cat.skins.find((x) => x.id === 'test.ocean');
  assert.strictEqual(ocean.provider.official, true, 'the official skin wins over a community copy');
  assert.strictEqual(cat.skins.find((x) => x.id === 'community.sunny').provider.official, false);
  await s.store.removeSource(COMM);
  assert.deepStrictEqual(s.settings().skinSources, []);
});

test('a damaged installed skin falls back to the default look', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  await s.store.apply('test.ocean');
  fs.rmSync(path.join(s.root, 'installed', 'test.ocean', 'icons', 'start.png'));
  const a = await s.store.active();
  assert.strictEqual(a.skin, null);
  assert.strictEqual(a.errors[0].id, 'test.ocean');
  fs.rmSync(path.join(s.root, 'installed', 'test.ocean', 'wallpapers', 'main.png'));
  assert.strictEqual((await s.store.active()).wallpaper, null);
  assert.strictEqual((await err(s.store.apply('test.ocean'))).code, 'skin-broken');
});

test('start-up repairs: leftovers removed, registry and folders reconciled', async () => {
  const s = setup();
  await s.store.install('test.ocean');
  fs.mkdirSync(path.join(s.root, 'staging', 'half-done'), { recursive: true });
  fs.writeFileSync(path.join(s.root, 'tmp', 'partial.ttskin'), 'x');
  fs.unlinkSync(path.join(s.root, 'installed.json'));
  const again = createSkinStore({ userData: s.userData, appVersion: '1.4.0', fetcher: f.fakeFetch(s.routes), settings: { get: s.settings, set: () => {} }, officialCatalogUrl: CATALOG });
  await again.init();
  assert.ok(!fs.existsSync(path.join(s.root, 'staging', 'half-done')));
  assert.ok(!fs.existsSync(path.join(s.root, 'tmp', 'partial.ttskin')));
  assert.strictEqual((await again.installed()).skins[0].id, 'test.ocean');
});

test('installing a local package file uses the same checks', async () => {
  const s = setup();
  const good = path.join(s.userData, 'mine.ttskin');
  fs.writeFileSync(good, f.makePackage(f.theme({ id: 'local.mine' })));
  const r = await s.store.installFile(good);
  assert.strictEqual(r.record.source.provider, 'local');
  const evil = path.join(s.userData, 'evil.ttskin');
  fs.writeFileSync(evil, f.makePackage(undefined, [{ name: 'assets/run.exe', data: 'MZ' }]));
  assert.strictEqual((await err(s.store.installFile(evil))).code, 'type-not-allowed');
});

test('fonts: a package can carry WOFF2 fonts, served with their real type; a fake font is refused', async () => {
  const th = f.theme({ minAppVersion: '1.0.0', appearance: { ...f.theme().appearance, fonts: { ui: 'fonts/Ui.woff2' } } });
  const pkg = f.makePackage(th, [{ name: 'fonts/', dir: true }, { name: 'fonts/Ui.woff2', data: f.woff2(200) }]);
  const entry = f.catalogEntry(pkg, { preview: `${GH}/p/ocean.png`, download: `${GH}/k/ocean-fonts.ttskin` });
  const s = setup({ entries: [entry], routes: { [`${GH}/k/ocean-fonts.ttskin`]: pkg } });
  await s.store.init();
  await s.store.catalog();
  await s.store.install('test.ocean');
  const font = s.store.asset('test.ocean', 'fonts/Ui.woff2');
  assert.strictEqual(font.type, 'font/woff2');
  assert.strictEqual(s.store.asset('test.ocean', 'icons/Ui.woff2'), null, 'fonts only from fonts/');
  const active = await s.store.apply('test.ocean');
  assert.match(active.active.skin.appearance.fonts.ui, /^ddicon:\/\/skin\/test\.ocean\/fonts\/Ui\.woff2\?v=/);

  const fake = f.makePackage(th, [{ name: 'fonts/', dir: true }, { name: 'fonts/Ui.woff2', data: f.png(4, 4) }]);
  const e2 = f.catalogEntry(fake, { preview: `${GH}/p/ocean.png`, download: `${GH}/k/fake.ttskin` });
  const s2 = setup({ entries: [e2], routes: { [`${GH}/k/fake.ttskin`]: fake } });
  await s2.store.init();
  await s2.store.catalog();
  const e = await err(s2.store.install('test.ocean'));
  assert.ok(e && ['type-not-allowed', 'theme-invalid'].includes(e.code), String(e && e.message));
});

test('live preview: try before installing, then cancel or keep; nothing changes until kept', async () => {
  const s = setup();
  await s.store.init();
  await s.store.catalog();
  const before = { ...s.settings() };

  const p = await s.store.previewStart('test.ocean');
  assert.strictEqual(p.installed, false);
  assert.match(p.skin.wallpaper.url, /^ddicon:\/\/trial\/test\.ocean\/wallpapers\/main\.png/);
  assert.match(p.skin.appearance.icons.start, /^ddicon:\/\/trial\//);
  assert.strictEqual(s.store.trialAsset('test.ocean', 'wallpapers/main.png').type, 'image/png');
  assert.strictEqual(s.store.trialAsset('other.skin', 'wallpapers/main.png'), null);
  assert.strictEqual(s.store.trialAsset('test.ocean', '../installed.json'), null);
  assert.deepStrictEqual(s.settings(), before, 'previewing changes no setting');
  assert.strictEqual((await s.store.installed()).skins.length, 0, 'nothing installed yet');

  await s.store.previewEnd(false);
  assert.strictEqual(s.store.trialAsset('test.ocean', 'wallpapers/main.png'), null);
  assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'trial')), [], 'trial folder emptied');
  assert.deepStrictEqual(s.settings(), before);

  await s.store.previewStart('test.ocean');
  const kept = await s.store.previewEnd(true);
  assert.strictEqual(kept.installedNow, true);
  assert.strictEqual(s.settings().skin, 'test.ocean');
  assert.ok(fs.existsSync(path.join(s.root, 'installed', 'test.ocean', 'theme.json')));
  assert.strictEqual((await s.store.installed()).skins[0].sha256, s.entry1.sha256, 'kept skin is recorded like a normal install');
  assert.deepStrictEqual(fs.readdirSync(path.join(s.root, 'trial')), []);

  // An installed skin previews from its own folder
  await s.store.useDefault();
  const p2 = await s.store.previewStart('test.ocean');
  assert.strictEqual(p2.installed, true);
  assert.match(p2.skin.wallpaper.url, /^ddicon:\/\/skin\//);
  assert.strictEqual((await s.store.previewEnd(true)).settings.skin, 'test.ocean');
});

test('live preview: locked, missing and damaged skins are refused; a restart clears a forgotten preview', async () => {
  const pkg = f.makePackage();
  const pro = f.catalogEntry(null, { id: 'test.pro', tier: 'pro', preview: `${GH}/p/ocean.png` });
  delete pro.download;
  delete pro.sha256;
  const bad = f.catalogEntry(pkg, { id: 'test.bad', preview: `${GH}/p/ocean.png`, download: `${GH}/k/bad.ttskin`, sha256: '1'.repeat(64) });
  const s = setup({ entries: [pro, bad] });
  await s.store.init();
  await s.store.catalog();
  assert.strictEqual((await err(s.store.previewStart('test.pro'))).code, 'locked');
  assert.strictEqual((await err(s.store.previewStart('nope.skin'))).code, 'not-found');
  s.routes[`${GH}/k/bad.ttskin`] = pkg;
  const e = await err(s.store.previewStart('test.bad'));
  assert.ok(e, 'checksum mismatch refused');
  assert.ok(!fs.existsSync(path.join(s.root, 'trial')) || fs.readdirSync(path.join(s.root, 'trial')).length === 0);

  fs.mkdirSync(path.join(s.root, 'trial', 'leftover'), { recursive: true });
  await s.store.init();
  assert.ok(!fs.existsSync(path.join(s.root, 'trial')), 'leftover preview removed at start-up');
});
