'use strict';
// Safe package extraction and package validation.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { safeExtract } = require('../src/main/skins/zip');
const { SkinPackageValidator } = require('../src/main/skins/validator');
const f = require('./helpers/skin-fixtures');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'skz-'));

async function extract(entries, limits) {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'p.zip'), Buffer.isBuffer(entries) ? entries : f.createZip(entries));
  try {
    const files = await safeExtract(path.join(dir, 'p.zip'), path.join(dir, 'out'), limits);
    return { files, dir, out: path.join(dir, 'out') };
  } catch (e) {
    return { error: e, dir, out: path.join(dir, 'out') };
  }
}

test('a valid package is extracted and passes validation', async () => {
  const r = await extract(f.packageEntries());
  assert.ok(!r.error, r.error && r.error.message);
  assert.ok(r.files.includes('wallpapers/main.png'));
  const { theme } = await new SkinPackageValidator().validateDir(r.out, { expected: { id: 'test.ocean', version: '1.0.0', type: 'skin' }, appVersion: '1.4.0' });
  assert.strictEqual(theme.id, 'test.ocean');
});

test('a package zipped from its folder is accepted', async () => {
  const entries = f.packageEntries().map((e) => ({ ...e, name: `my skin/${e.name}` }));
  const r = await extract([{ name: 'my skin/', dir: true }, ...entries, { name: '__MACOSX/my skin/._theme.json', data: 'x' }]);
  assert.ok(!r.error, r.error && r.error.message);
  assert.ok(fs.existsSync(path.join(r.out, 'theme.json')));
  assert.ok(!fs.existsSync(path.join(r.out, '__MACOSX')));
});

test('path traversal, absolute paths and odd names are refused, nothing escapes', async () => {
  for (const name of ['../evil.png', 'wallpapers/../../evil.png', '/tmp/evil.png', 'C:/evil.png', 'wallpapers\\..\\evil.png']) {
    const r = await extract(f.packageEntries(undefined, [{ name, data: f.png() }]));
    assert.ok(r.error, name);
    assert.strictEqual(r.error.code, 'zip-unsafe', name);
    assert.ok(!fs.existsSync(path.join(r.dir, 'evil.png')), name);
    assert.ok(!fs.existsSync(r.out), `${name}: nothing may be written when the package is refused`);
  }
});

test('symbolic links and special files are refused', async () => {
  const r = await extract(f.packageEntries(undefined, [{ name: 'wallpapers/link.png', data: '/etc/passwd', mode: 0o120777 }]));
  assert.strictEqual(r.error.code, 'zip-unsafe');
  assert.match(r.error.message, /symbolic link/);
  const r2 = await extract(f.packageEntries(undefined, [{ name: 'wallpapers/fifo.png', data: '', mode: 0o010644 }]));
  assert.strictEqual(r2.error.code, 'zip-unsafe');
});

test('programs, scripts and unknown file types are refused', async () => {
  for (const name of ['wallpapers/setup.exe', 'icons/lib.dll', 'assets/app.js', 'assets/run.sh', 'preview/page.html', 'icons/logo.svg', 'install.bat', 'extra/a.png']) {
    const r = await extract(f.packageEntries(undefined, [{ name, data: 'MZ' }]));
    assert.strictEqual(r.error && r.error.code, 'type-not-allowed', name);
  }
});

test('size and count limits, including ZIPs that lie about their sizes', async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ name: `assets/${i}.png`, data: f.png() }));
  assert.strictEqual((await extract(f.packageEntries(undefined, many), { maxEntries: 15 })).error.code, 'too-large');
  const big = Buffer.alloc(300 * 1024, 7);
  assert.strictEqual((await extract(f.packageEntries(undefined, [{ name: 'assets/big.png', data: big }]), { fileBytes: 200 * 1024 })).error.code, 'too-large');
  assert.strictEqual((await extract(f.packageEntries(undefined, [{ name: 'assets/big.png', data: big }]), { totalBytes: 250 * 1024 })).error.code, 'too-large');
  // declares 10 bytes but inflates to 300 KB: stopped while writing
  const liar = await extract(f.packageEntries(undefined, [{ name: 'assets/bomb.png', data: big, declaredSize: 10 }]));
  assert.ok(liar.error);
  assert.ok(['zip-invalid', 'too-large'].includes(liar.error.code), liar.error.code);
});

test('encrypted entries, duplicate names and non-UTF-8 names are refused', async () => {
  assert.strictEqual((await extract(f.packageEntries(undefined, [{ name: 'assets/x.png', data: f.png(), encrypted: true }]))).error.code, 'zip-unsafe');
  const dup = await extract(f.packageEntries(undefined, [{ name: 'wallpapers/A.png', data: f.png() }, { name: 'wallpapers/a.png', data: f.png() }]));
  assert.strictEqual(dup.error.code, 'zip-unsafe');
  const latin = await extract(f.packageEntries(undefined, [{ name: 'x', rawName: Buffer.from([0x61, 0x73, 0x73, 0x65, 0x74, 0x73, 0x2f, 0xe9, 0x2e, 0x70, 0x6e, 0x67]), data: f.png() }]));
  assert.strictEqual(latin.error.code, 'zip-unsafe');
});

test('damaged data inside the ZIP (CRC mismatch) is refused', async () => {
  const marker = Buffer.from('MARKER-ABCDEFGHIJ');
  const zip = f.createZip(f.packageEntries(undefined, [{ name: 'LICENSE.txt', data: marker, method: 'store' }]));
  const i = zip.indexOf(marker);
  zip[i + 3] ^= 0xff; // flip one byte of the stored file
  const r = await extract(zip);
  assert.strictEqual(r.error && r.error.code, 'zip-invalid');
  assert.match(r.error.message, /checksum/);
});

test('not a ZIP, or no theme.json', async () => {
  assert.strictEqual((await extract(Buffer.from('this is not a zip file at all'))).error.code, 'zip-invalid');
  const r = await extract(f.packageEntries().filter((e) => e.name !== 'theme.json'));
  assert.strictEqual(r.error.code, 'theme-invalid');
});

test('validator: real image types, referenced files, folders and catalog agreement', async () => {
  const v = new SkinPackageValidator();
  const check = async (entries, opts = {}) => {
    const r = await extract(entries);
    if (r.error) return r.error.code;
    try {
      await v.validateDir(r.out, { appVersion: '1.4.0', ...opts });
      return 'ok';
    } catch (e) {
      return e.code;
    }
  };
  // an .exe renamed to .png
  assert.strictEqual(await check(f.packageEntries(undefined, [{ name: 'wallpapers/main.png', data: Buffer.concat([Buffer.from('MZ'), Buffer.alloc(64)]) }])), 'type-not-allowed');
  // a JPEG named .png
  assert.strictEqual(await check(f.packageEntries(undefined, [{ name: 'icons/start.png', data: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) }])), 'type-not-allowed');
  // theme points at a missing file
  assert.strictEqual(await check(f.packageEntries().filter((e) => e.name !== 'icons/settings.png')), 'missing-asset');
  // a required folder is missing
  assert.strictEqual(await check(f.packageEntries().filter((e) => e.name !== 'assets/')), 'theme-invalid');
  // the catalog announced something else
  assert.strictEqual(await check(f.packageEntries(), { expected: { id: 'other.skin' } }), 'theme-invalid');
  assert.strictEqual(await check(f.packageEntries(), { expected: { id: 'test.ocean', version: '2.0.0' } }), 'theme-invalid');
  // needs a newer TT Desk
  assert.strictEqual(await check(f.packageEntries(f.theme({ minAppVersion: '9.0.0' }))), 'incompatible');
  assert.strictEqual(await check(f.packageEntries()), 'ok');
});
