'use strict';
// TT Desk Gaming: disc identification, BIOS check, scan and launch (src/main/discs.js, src/main/games.js)
const test = require('node:test');
const assert = require('node:assert');
const D = require('../src/main/discs');
const { GameScanner } = require('../src/main/games');

const { buildIso, toRaw, biosImage, xbeImage, xexImage, buildXdvdfs, sfoImage, pupImage } = require('./iso-helper');

const PS2_CNF = 'BOOT2 = cdrom0:\\SLUS_209.46;1\r\nVER = 1.00\r\nVMODE = NTSC\r\n';
const PS1_CNF = 'BOOT = cdrom:\\SCUS_944.26;1\r\nTCB = 4\r\n';

// ---------------------------------------------------------------- pure functions

test('find/stat output: parsed, de-duplicated across /sdcard and /storage/emulated/0', () => {
  const list = D.parseFindStat('734003200|/sdcard/Games/A.iso\n734003200|/storage/emulated/0/Games/A.iso\ngarbage\n4194304|/sdcard//BIOS/x.bin\n');
  assert.deepStrictEqual(list, [{ size: 734003200, path: '/sdcard/Games/A.iso' }, { size: 4194304, path: '/sdcard/BIOS/x.bin' }]);
});

test('file classification', () => {
  const MB = 1024 * 1024;
  assert.strictEqual(D.classifyFile({ size: 4194304, path: '/sdcard/bios/SCPH-70012.BIN' }), 'bios');
  assert.strictEqual(D.classifyFile({ size: 700 * MB, path: '/sdcard/Download/God of War.iso' }), 'disc');
  assert.strictEqual(D.classifyFile({ size: 5 * MB, path: '/sdcard/Download/small.iso' }), null);
  assert.strictEqual(D.classifyFile({ size: 900 * MB, path: '/sdcard/ROMs/ps2/Okami.chd' }), 'folder');
  assert.strictEqual(D.classifyFile({ size: 900 * MB, path: '/sdcard/ROMs/psp/Game.cso' }), null);
  assert.strictEqual(D.classifyFile({ size: 9 * MB, path: '/sdcard/backup.tar.gz' }), null);
});

test('ISO 9660: a PS2 disc is identified from SYSTEM.CNF (2048-byte image)', () => {
  const img = buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }, { name: 'SLUS_209.46', data: 'x' }], { volumeId: 'GOW2' });
  const layout = D.detectLayout(img.subarray(16 * 2048, 17 * 2048), 2048);
  assert.deepStrictEqual(layout, { sectorSize: 2048, dataOffset: 0 });
  const pvd = D.parsePvd(img.subarray(16 * 2048, 17 * 2048));
  assert.deepStrictEqual(pvd, { blockSize: 2048, rootLba: 20, rootSize: 2048, volumeId: 'GOW2' });
  const root = D.parseDirectory(img.subarray(20 * 2048, 21 * 2048));
  assert.deepStrictEqual(root.map((e) => e.name), ['SYSTEM.CNF', 'SLUS_209.46']);
  assert.strictEqual(D.classifyRoot(root), 'system-cnf');
  const cnf = root[0];
  assert.deepStrictEqual(D.parseSystemCnf(img.toString('latin1', cnf.lba * 2048, cnf.lba * 2048 + cnf.size)), { kind: 'ps2', serial: 'SLUS-20946' });
});

test('raw 2352-byte CD images are read too', () => {
  const raw = toRaw(buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }]));
  const layout = D.detectLayout(raw.subarray(16 * 2352, 17 * 2352), 2352);
  assert.deepStrictEqual(layout, { sectorSize: 2352, dataOffset: 24 });
  assert.strictEqual(D.userData(raw.subarray(16 * 2352, 18 * 2352), layout).length, 4096);
});

test('SYSTEM.CNF variants: PS1, lowercase, no serial; PS3 root', () => {
  assert.deepStrictEqual(D.parseSystemCnf(PS1_CNF), { kind: 'ps1', serial: 'SCUS-94426' });
  assert.deepStrictEqual(D.parseSystemCnf('boot2 = cdrom0:\\slps_250.88;1'), { kind: 'ps2', serial: 'SLPS-25088' });
  assert.deepStrictEqual(D.parseSystemCnf('BOOT2 = cdrom0:\\MAIN.ELF;1'), { kind: 'ps2', serial: null });
  assert.deepStrictEqual(D.parseSystemCnf('hello'), { kind: 'unknown', serial: null });
  assert.strictEqual(D.classifyRoot([{ name: 'PS3_DISC.SFB' }, { name: 'PS3_GAME' }]), 'ps3');
  assert.strictEqual(D.parsePvd(Buffer.alloc(2048)), null);
});

test('PS2 BIOS check reads the ROMDIR table', () => {
  assert.strictEqual(D.looksLikePs2Bios(biosImage(true).subarray(0, 16384)), true);
  assert.strictEqual(D.looksLikePs2Bios(biosImage(false).subarray(0, 16384)), false);
  assert.strictEqual(D.looksLikePs2Bios(Buffer.from('RESET\u0000' + 'x'.repeat(200) + 'ROMDIR\u0000')), false); // too far apart
});

test('titles from file names', () => {
  assert.strictEqual(D.titleFromPath('/sdcard/ps2/God_of_War_II (USA).iso'), 'God of War II (USA)');
});

test('launch command: validated and quoted', () => {
  const data = D.buildLaunchCommand({ component: 'come.nanodata.armsx2/com.armsx2.MainActivity', action: 'android.intent.action.VIEW', mode: 'data', path: "/sdcard/PS2/Tony Hawk's #3.iso", displayId: 7 });
  assert.strictEqual(data, "am start --display 7 -n 'come.nanodata.armsx2/com.armsx2.MainActivity' -a android.intent.action.VIEW -d 'file:///sdcard/PS2/Tony%20Hawk'\\''s%20%233.iso'");
  const extra = D.buildLaunchCommand({ component: 'xyz.aethersx2.android/.EmulationActivity', action: 'android.intent.action.MAIN', mode: 'extra:bootPath', path: '/storage/1234-ABCD/PS2/a.iso', clearTask: true });
  assert.strictEqual(extra, "am start --activity-clear-task --activity-clear-top -n 'xyz.aethersx2.android/.EmulationActivity' -a android.intent.action.MAIN --es bootPath '/storage/1234-ABCD/PS2/a.iso'");
  const bad = { component: 'come.nanodata.armsx2/com.armsx2.MainActivity', action: 'android.intent.action.VIEW', mode: 'data', path: '/sdcard/a.iso' };
  assert.throws(() => D.buildLaunchCommand({ ...bad, component: 'x; rm -rf /' }), /invalid component/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, component: 'com.android.settings/.Settings' }), /unknown emulator/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, action: 'android.intent.action.DELETE' }), /invalid action/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, path: '/data/data/x' }), /invalid path/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, path: '/sdcard/../data/x.iso' }), /invalid path/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, path: '/sdcard/a\n.iso' }), /invalid path/);
  assert.throws(() => D.buildLaunchCommand({ ...bad, mode: 'shell' }), /invalid mode/);
  assert.strictEqual(D.launchFailed('Starting: Intent { cmp=x/y }'), false);
  assert.strictEqual(D.launchFailed('Error: Activity class {x/y} does not exist.'), true);
});

test('scan command looks in shared storage, SD cards and the PS2 emulators\' folders', () => {
  const c = D.scanCommand();
  assert.ok(c.includes('/sdcard/') && c.includes('/storage/????-????/'));
  assert.ok(c.includes('/sdcard/Android/data/xyz.aethersx2.android/files') && c.includes('/sdcard/Android/data/come.nanodata.armsx2/files'));
  assert.ok(c.includes("-iname '*.iso'") && c.includes("stat -c '%s|%n'"));
});

// ---------------------------------------------------------------- scanner against an in-memory device

function fakeDevice(files) {
  const calls = [];
  return {
    calls,
    async shell(serial, cmd) {
      calls.push(cmd);
      if (cmd.startsWith('for d in')) return Object.entries(files).map(([p, b]) => `${b.length}|${p}`).join('\n') + '\n';
      if (cmd.includes('xendroid.compose/.EmulatorHostActivity')) return 'Starting: Intent { cmp=xendroid.compose/.EmulatorHostActivity }';
      if (cmd.startsWith('am start')) {
        if (cmd.includes('com.armsx2.MainActivity')) return 'Error: Activity class {come.nanodata.armsx2/com.armsx2.MainActivity} does not exist.';
        return 'Starting: Intent { act=android.intent.action.VIEW }';
      }
      return '';
    },
    async run(args) {
      const m = args[1].match(/^dd if='(.+)' bs=(\d+) skip=(\d+) count=(\d+)/);
      const buf = files[m[1].replace(/'\\''/g, "'")];
      const bs = +m[2];
      const start = +m[3] * bs;
      return { code: 0, stdout: buf ? buf.subarray(start, start + +m[4] * bs) : Buffer.alloc(0), stderr: '' };
    },
  };
}

test('scanAll finds PS2 discs and valid BIOS files, and skips the rest', async () => {
  const pad = 40 * 1024 * 1024 / 2048; // discs must be at least 30 MB to be probed
  const files = {
    "/sdcard/PS2/God of War II (USA).iso": buildIso([{ name: 'SYSTEM.CNF', data: PS2_CNF }], { minSectors: pad }),
    '/sdcard/Download/Ridge Racer.bin': toRaw(buildIso([{ name: 'SYSTEM.CNF', data: 'BOOT2 = cdrom0:\\SCES_500.00;1' }], { minSectors: pad })),
    '/sdcard/Download/Crash.iso': buildIso([{ name: 'SYSTEM.CNF', data: PS1_CNF }], { minSectors: pad }),
    '/sdcard/Movies/Holiday.iso': buildIso([{ name: 'VIDEO_TS.IFO', data: 'dvd' }], { minSectors: pad }),
    '/sdcard/ROMs/ps2/Okami.chd': Buffer.alloc(1024),
    '/sdcard/BIOS/SCPH-70012.bin': biosImage(true),
    '/sdcard/Music/notabios.bin': biosImage(false),
  };
  const r = await new GameScanner(fakeDevice(files)).scanAll('S1');
  assert.deepStrictEqual(r.consoles.ps2.map((g) => [g.title, g.serial, g.identifiedBy]), [
    ['God of War II (USA)', 'SLUS-20946', 'disc'],
    ['Okami', null, 'folder'],
    ['Ridge Racer', 'SCES-50000', 'disc'],
  ]);
  assert.deepStrictEqual(r.bios.ps2.map((b) => b.path), ['/sdcard/BIOS/SCPH-70012.bin']);
  assert.strictEqual(r.skipped.ps1, 1);
  assert.strictEqual(r.skipped.other, 1);
  assert.deepStrictEqual([r.consoles.xbox.length, r.consoles.x360.length], [0, 0]);
});

test('launch falls back to the next known activity when one does not exist', async () => {
  const dev = fakeDevice({});
  const r = await new GameScanner(dev).launch('S1', {
    components: ['come.nanodata.armsx2/com.armsx2.MainActivity', 'come.nanodata.armsx2/kr.co.iefriends.pcsx2.MainActivity'],
    action: 'android.intent.action.VIEW', mode: 'data', path: '/sdcard/PS2/a.iso', displayId: 3,
  });
  assert.strictEqual(r.component, 'come.nanodata.armsx2/kr.co.iefriends.pcsx2.MainActivity');
  assert.strictEqual(dev.calls.filter((c) => c.startsWith('am start')).length, 2);
  await assert.rejects(new GameScanner(dev).launch('S1', { components: [] }), /no-component/);
});

test('main-process emulator allow-list matches the renderer\'s launch recipes', async () => {
  const K = await import('../src/renderer/js/gaming/consoles.js');
  const recipePkgs = K.EMULATORS.filter((e) => e.launch).flatMap((e) => Object.keys(e.launch.activities)).sort();
  assert.deepStrictEqual([...D.EMULATOR_PACKAGES].sort(), recipePkgs);
});

// ---------------------------------------------------------------- A4: Xbox and Xbox 360

test('XDVDFS: volume, directory tree, Xbox vs Xbox 360', () => {
  const img = buildXdvdfs([{ name: 'media', data: Buffer.alloc(10) }, { name: 'default.xbe', data: xbeImage(0x4d530004, 'Halo') }]);
  const vol = D.parseXdvdfsVolume(img.subarray(32 * 2048, 33 * 2048));
  assert.deepStrictEqual(vol, { rootSector: 0x108, rootSize: 2048 });
  const root = D.parseXdvdfsDirectory(img.subarray(0x108 * 2048, 0x109 * 2048));
  assert.deepStrictEqual(root.map((e) => e.name).sort(), ['default.xbe', 'media']);
  assert.strictEqual(D.classifyXdvdfsRoot(root).kind, 'xbox');
  assert.strictEqual(D.classifyXdvdfsRoot([{ name: 'DEFAULT.XEX' }]).kind, 'x360');
  assert.strictEqual(D.classifyXdvdfsRoot([{ name: 'readme.txt' }]).kind, 'other');
  assert.strictEqual(D.parseXdvdfsVolume(Buffer.alloc(2048)), null);
  assert.deepStrictEqual(D.parseXdvdfsDirectory(Buffer.alloc(64, 0xff)), []); // empty directory
});

test('XBE and XEX headers give the title ID (and the Xbox title name)', () => {
  assert.deepStrictEqual(D.parseXbe(xbeImage(0x4d530004, 'Halo: Combat Evolved')), { titleId: 'MS-004', title: 'Halo: Combat Evolved', certOffset: 0x200 });
  assert.deepStrictEqual(D.parseXex(xexImage(0x4d5307e6)), { titleId: '4D5307E6' });
  assert.strictEqual(D.parseXbe(Buffer.alloc(0x200)), null);
  assert.strictEqual(D.parseXex(Buffer.from('XEX1')), null);
  assert.strictEqual(D.xboxTitleId(0x00000001), '00000001');
});

test('launch command: Xbox 360 (custom action + game_uri extra), XenDroid (no action), hakuX (VIEW)', () => {
  assert.strictEqual(D.buildLaunchCommand({ component: 'aenu.ax360e.free/aenu.ax360e.EmulatorActivity', action: 'aenu.intent.action.AX360E', mode: 'extrauri:game_uri', path: '/sdcard/X360/Game One.iso' }),
    "am start -n 'aenu.ax360e.free/aenu.ax360e.EmulatorActivity' -a aenu.intent.action.AX360E --es game_uri 'file:///sdcard/X360/Game%20One.iso'");
  assert.strictEqual(D.buildLaunchCommand({ component: 'xendroid.compose/.EmulatorHostActivity', action: null, mode: 'data', path: '/sdcard/X360/g.iso', displayId: 4 }),
    "am start --display 4 -n 'xendroid.compose/.EmulatorHostActivity' -d 'file:///sdcard/X360/g.iso'");
  assert.strictEqual(D.buildLaunchCommand({ component: 'com.rfandango.haku_x/.LauncherActivity', action: 'android.intent.action.VIEW', mode: 'data', path: '/sdcard/Xbox/h.iso' }),
    "am start -n 'com.rfandango.haku_x/.LauncherActivity' -a android.intent.action.VIEW -d 'file:///sdcard/Xbox/h.iso'");
  const ok = { component: 'xendroid.compose/.EmulatorHostActivity', action: null, path: '/sdcard/a.iso' };
  assert.throws(() => D.buildLaunchCommand({ ...ok, mode: 'extra' }), /invalid mode/);
  assert.throws(() => D.buildLaunchCommand({ ...ok, mode: 'data:x' }), /invalid mode/);
  assert.throws(() => D.buildLaunchCommand({ ...ok, mode: 'extra:bad name' }), /invalid mode/);
  assert.throws(() => D.buildLaunchCommand({ ...ok, mode: 'data', action: 'com.evil.ACTION' }), /invalid action/);
});

test('scanAll finds Xbox ISOs (XISO and XGD1 offset), Xbox 360 ISOs (XGD3 offset) and extracted Xbox 360 folders', async () => {
  const big = (img) => Buffer.concat([img, Buffer.alloc(Math.max(0, 31 * 1024 * 1024 - img.length))]);
  const files = {
    '/sdcard/Xbox/Halo.xiso': big(buildXdvdfs([{ name: 'default.xbe', data: xbeImage(0x4d530004, 'Halo') }])),
    '/sdcard/Xbox/Fable (Redump).iso': buildXdvdfs([{ name: 'default.xbe', data: xbeImage(0x4d53006e, 'Fable') }], { partitionOffset: 0x18300000 }),
    '/sdcard/X360/Forza Motorsport 2.iso': buildXdvdfs([{ name: 'default.xex', data: xexImage(0x4d530802) }], { partitionOffset: 0x02080000 }),
    '/sdcard/X360/Project_Gotham_3/default.xex': xexImage(0x4d5307d5),
    '/sdcard/Movies/Holiday.iso': big(buildIso([{ name: 'VIDEO_TS.IFO', data: 'dvd' }])),
  };
  const r = await new GameScanner(fakeDevice(files)).scanAll('S1');
  assert.deepStrictEqual(r.consoles.xbox.map((g) => [g.title, g.serial, g.fileTitle]), [['Fable', 'MS-110', 'Fable (Redump)'], ['Halo', 'MS-004', 'Halo']]);
  assert.deepStrictEqual(r.consoles.x360.map((g) => [g.title, g.serial, g.identifiedBy]), [['Forza Motorsport 2', '4D530802', 'disc'], ['Project Gotham 3', '4D5307D5', 'xex-folder']]);
  assert.strictEqual(r.consoles.ps2.length, 0);
  assert.strictEqual(r.skipped.other, 1);
});

test('Xbox launch goes through the same validated path', async () => {
  const r = await new GameScanner(fakeDevice({})).launch('S1', { components: ['xendroid.compose/.EmulatorHostActivity'], action: null, mode: 'data', path: '/sdcard/X360/g.iso', displayId: 2 });
  assert.strictEqual(r.component, 'xendroid.compose/.EmulatorHostActivity');
});

// ---------------------------------------------------------------- A5: PS3

const PS3_SFO = { CATEGORY: 'DG', PS3_SYSTEM_VER: '04.1100', TITLE: 'Space Racer', TITLE_ID: 'BLUS99901' };

test('PARAM.SFO: strings read, PS3 told apart from other consoles', () => {
  const sfo = D.parseSfo(sfoImage(PS3_SFO));
  assert.deepStrictEqual(sfo, PS3_SFO);
  assert.strictEqual(D.isPs3Sfo(sfo), true);
  assert.strictEqual(D.isPs3Sfo(D.parseSfo(sfoImage({ CATEGORY: 'gd', TITLE: 'Vita game', TITLE_ID: 'PCSE00001' }))), false);
  assert.strictEqual(D.isPs3Sfo(D.parseSfo(sfoImage({ CATEGORY: 'HG', PS3_SYSTEM_VER: '03.5500', TITLE: 'Game', TITLE_ID: 'NPUB30001' }))), true);
  assert.strictEqual(D.parseSfo(Buffer.from('not an sfo file')), null);
  assert.strictEqual(D.ps3GameFolder('/sdcard/PS3/Space Racer/PS3_GAME/PARAM.SFO'), '/sdcard/PS3/Space Racer');
  assert.strictEqual(D.ps3GameFolder('/sdcard/PS3/NPUB30001/PARAM.SFO'), '/sdcard/PS3/NPUB30001');
});

test('PS3UPDAT.PUP: header and version entry', () => {
  const head = D.parsePupHeader(pupImage('4.93', 0x2000));
  assert.deepStrictEqual(head, { entries: [{ id: 0x100, offset: 0x1000, length: 5 }] });
  assert.strictEqual(D.pupVersionText('4.93\n'), '4.93');
  assert.strictEqual(D.pupVersionText('hello'), null);
  assert.strictEqual(D.parsePupHeader(Buffer.alloc(0x40)), null);
  assert.strictEqual(D.classifyFile({ size: 200 * 1024 * 1024, path: '/sdcard/PS3/UPDATE/PS3UPDAT.PUP' }), 'pup');
  assert.strictEqual(D.classifyFile({ size: 1024, path: '/sdcard/x.pup' }), null);
  assert.strictEqual(D.classifyFile({ size: 1024, path: '/sdcard/PS3/G/PS3_GAME/PARAM.SFO' }), 'sfo');
});

test('launch command: PS3 (ARMSX3 path extra, aPS3e game_dir / iso_uri)', () => {
  assert.strictEqual(D.buildLaunchCommand({ component: 'com.armsx3/com.armsx2.Main', action: null, mode: 'extra:path', path: '/sdcard/PS3/Space Racer' }),
    "am start -n 'com.armsx3/com.armsx2.Main' --es path '/sdcard/PS3/Space Racer'");
  assert.strictEqual(D.buildLaunchCommand({ component: 'aenu.aps3e/aenu.aps3e.EmulatorActivity', action: 'aenu.intent.action.APS3E', mode: 'extra:game_dir', path: '/sdcard/PS3/Space Racer' }),
    "am start -n 'aenu.aps3e/aenu.aps3e.EmulatorActivity' -a aenu.intent.action.APS3E --es game_dir '/sdcard/PS3/Space Racer'");
  assert.strictEqual(D.buildLaunchCommand({ component: 'aenu.aps3e/aenu.aps3e.EmulatorActivity', action: 'aenu.intent.action.APS3E', mode: 'extrauri:iso_uri', path: '/sdcard/PS3/r.iso' }),
    "am start -n 'aenu.aps3e/aenu.aps3e.EmulatorActivity' -a aenu.intent.action.APS3E --es iso_uri 'file:///sdcard/PS3/r.iso'");
});

test('scanAll finds PS3 disc images, PS3 game folders and the system software file; skips other SFO files', async () => {
  const pad = 40 * 1024 * 1024 / 2048;
  const files = {
    '/sdcard/PS3/Space Racer.iso': buildIso([{ name: 'PS3_DISC.SFB', data: 'sfb' }, { name: 'PS3_GAME/PARAM.SFO', data: sfoImage(PS3_SFO) }], { minSectors: pad }),
    '/sdcard/PS3/Moon Walker/PS3_GAME/PARAM.SFO': sfoImage({ CATEGORY: 'DG', PS3_SYSTEM_VER: '04.2000', TITLE: 'Moon Walker', TITLE_ID: 'BLES99902' }),
    '/sdcard/PS3/NPUB30001/PARAM.SFO': sfoImage({ CATEGORY: 'HG', PS3_SYSTEM_VER: '03.5500', TITLE: 'Tiny Game', TITLE_ID: 'NPUB30001' }),
    '/sdcard/Vita/sce_sys/PARAM.SFO': sfoImage({ CATEGORY: 'gd', TITLE: 'Vita game', TITLE_ID: 'PCSE00001' }),
    '/sdcard/PS3/UPDATE/PS3UPDAT.PUP': pupImage('4.93'),
    '/sdcard/Download/fake.pup': Buffer.alloc(60 * 1024 * 1024),
  };
  const r = await new GameScanner(fakeDevice(files)).scanAll('S1');
  assert.deepStrictEqual(r.consoles.ps3.map((g) => [g.title, g.serial, g.identifiedBy, g.path, !!g.isFolder]), [
    ['Moon Walker', 'BLES99902', 'ps3-folder', '/sdcard/PS3/Moon Walker', true],
    ['Space Racer', 'BLUS99901', 'disc', '/sdcard/PS3/Space Racer.iso', false],
    ['Tiny Game', 'NPUB30001', 'ps3-folder', '/sdcard/PS3/NPUB30001', true],
  ]);
  assert.deepStrictEqual(r.firmware.ps3.map((f) => [f.name, f.version]), [['PS3UPDAT.PUP', '4.93']]);
  assert.strictEqual(r.consoles.ps2.length, 0);
});
