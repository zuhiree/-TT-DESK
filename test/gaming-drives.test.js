'use strict';
// TT Desk Gaming A6a: drives on this computer (src/main/drives.js) and games found on them (read-only)
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const DR = require('../src/main/drives');
const { GameScanner } = require('../src/main/games');
const { buildIso, biosImage, xbeImage, buildXdvdfs, sfoImage, pupImage } = require('./iso-helper');

const PS2_CNF = 'BOOT2 = cdrom0:\\SLUS_209.46;1\r\n';

function makeDrive() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-drive-'));
  const put = (rel, data) => {
    const p = path.join(root, rel);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, data);
  };
  const pad = (b) => Buffer.concat([b, Buffer.alloc(Math.max(0, 31 * 1024 * 1024 - b.length))]);
  put('PS2/God of War II.iso', pad(buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }])));
  put('PS2/bios/scph70012.bin', biosImage(true));
  put('Xbox/Halo.xiso', pad(buildXdvdfs([{ name: 'default.xbe', data: xbeImage(0x4d530004, 'Halo') }])));
  put('PS3/Moon Walker/PS3_GAME/PARAM.SFO', sfoImage({ CATEGORY: 'DG', PS3_SYSTEM_VER: '04.2000', TITLE: 'Moon Walker', TITLE_ID: 'BLES99902' }));
  put('PS3/UPDATE/PS3UPDAT.PUP', pupImage('4.93'));
  put('$RECYCLE.BIN/old.iso', pad(buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }])));
  put('.hidden/x.iso', pad(buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }])));
  put('Docs/readme.txt', 'hello');
  return root;
}

test('walk finds candidate files, skips system/trash/hidden folders and does not change the drive', async () => {
  const root = makeDrive();
  const before = fs.readdirSync(root).sort();
  const { files, truncated } = await DR.walk(root);
  const rel = files.map((f) => path.relative(root, f.path).split(path.sep).join('/')).sort();
  assert.deepStrictEqual(rel, ['PS2/God of War II.iso', 'PS2/bios/scph70012.bin', 'PS3/Moon Walker/PS3_GAME/PARAM.SFO', 'PS3/UPDATE/PS3UPDAT.PUP', 'Xbox/Halo.xiso']);
  assert.strictEqual(truncated, false);
  assert.deepStrictEqual(fs.readdirSync(root).sort(), before);
  const small = await DR.walk(root, { maxEntries: 3 });
  assert.strictEqual(small.truncated, true);
});

test('games on a drive are identified with the same rules as on the phone', async () => {
  const root = makeDrive();
  const { files } = await DR.walk(root);
  const r = await new GameScanner(null).scanFiles(DR.localReader, files);
  assert.deepStrictEqual(r.consoles.ps2.map((g) => [g.title, g.serial]), [['God of War II', 'SLUS-20946']]);
  assert.deepStrictEqual(r.consoles.xbox.map((g) => [g.title, g.serial]), [['Halo', 'MS-004']]);
  assert.deepStrictEqual(r.consoles.ps3.map((g) => [g.title, g.serial, g.isFolder]), [['Moon Walker', 'BLES99902', true]]);
  assert.deepStrictEqual(r.bios.ps2.length, 1);
  assert.deepStrictEqual(r.firmware.ps3.map((f) => f.version), ['4.93']);
});

test('local reader returns whole sectors and short reads at the end', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-read-'));
  const f = path.join(root, 'a.bin');
  fs.writeFileSync(f, Buffer.from([...Array(5000).keys()].map((i) => i % 256)));
  const b = await DR.localReader.read(f, 2048, 1, 2);
  assert.strictEqual(b.length, 5000 - 2048);
  assert.strictEqual(b[0], 2048 % 256);
});

test('remembered drives: summary, index round trip, connected vs missing', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-idx-'));
  const file = path.join(dir, 'drive-games.json');
  const drive = { id: '/Volumes/GAMES', path: '/Volumes/GAMES', name: 'GAMES', totalBytes: 1000, freeBytes: 10 };
  const scan = { consoles: { ps2: [{ path: '/Volumes/GAMES/PS2/a.iso', title: 'A', serial: 'SLUS-1', size: 5 }], xbox: [], x360: [], ps3: [] } };
  const sum = DR.summarize(drive, scan, new Date('2026-12-15T10:00:00Z'));
  assert.deepStrictEqual(sum, { key: 'GAMES|1000', name: 'GAMES', totalBytes: 1000, scannedAt: '2026-12-15T10:00:00.000Z', counts: { ps2: 1, xbox: 0, x360: 0, ps3: 0 }, games: [{ console: 'ps2', title: 'A', serial: 'SLUS-1', size: 5, isFolder: false, rel: 'PS2/a.iso' }] });
  assert.deepStrictEqual(DR.readIndex(file), {});
  DR.writeIndex(file, { [sum.key]: sum, 'OLD|5': { key: 'OLD|5', name: 'OLD', scannedAt: '2026-01-01T00:00:00Z' } });
  const idx = DR.readIndex(file);
  const v = DR.withIndex([drive], idx);
  assert.strictEqual(v.connected[0].key, 'GAMES|1000');
  assert.strictEqual(v.connected[0].remembered.counts.ps2, 1);
  assert.deepStrictEqual(v.missing.map((m) => m.name), ['OLD']);
  fs.writeFileSync(file, 'not json');
  assert.deepStrictEqual(DR.readIndex(file), {});
});

test('mount points: the startup disk / system drive is never listed', () => {
  assert.ok(!DR.mountPoints().includes('/'));
  if (process.platform === 'win32') assert.ok(!DR.mountPoints('win32', { SystemDrive: 'C:' }).includes('C:/'));
  assert.ok(DR.SKIP_DIR.test('$RECYCLE.BIN') && DR.SKIP_DIR.test('System Volume Information') && !DR.SKIP_DIR.test('PS2'));
});
