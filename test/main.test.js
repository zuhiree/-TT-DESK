'use strict';
// Loads the real main process with a stubbed "electron" module and exercises the IPC handlers
// end to end (fake adb + fake device), so wiring errors show up without launching Electron.
const test = require('node:test');
const assert = require('node:assert');
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('net');

const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-ud-'));
const appData = fs.mkdtempSync(path.join(os.tmpdir(), 'dd-appdata-'));
// a custom wallpaper chosen under the app's old name (DroidDesk) lives in DroidDesk's folder (T07 copies it over once)
const oldWallpaper = path.join(appData, 'DroidDesk', 'wallpaper.PNG');
fs.mkdirSync(path.dirname(oldWallpaper));
fs.writeFileSync(oldWallpaper, Buffer.from('89504e470d0a1a0a0001', 'hex'));
const handlers = new Map();
const sent = [];
const protocols = new Map();
const FAKE = path.join(__dirname, 'fake-adb.js');
let pickedFile = null;

const fakeElectron = {
  app: {
    whenReady: () => Promise.resolve(),
    getPath: (name) => (name === 'appData' ? appData : userData),
    getVersion: () => '1.0.0',
    getLocale: () => 'ar',
    isPackaged: false,
    requestSingleInstanceLock: () => true,
    on: () => {},
    quit: () => {},
  },
  BrowserWindow: class {
    constructor() {
      this.webContents = {
        send: (ch, p) => sent.push([ch, p]),
        on: () => {},
        once: () => {},
        setWindowOpenHandler: () => {},
      };
    }
    once() {}
    on() {}
    loadFile() {}
    isDestroyed() { return false; }
    isFullScreen() { return false; }
    setFullScreen() {}
  },
  ipcMain: { handle: (ch, fn) => handlers.set(ch, fn), on: (ch, fn) => handlers.set(ch, fn) },
  protocol: { registerSchemesAsPrivileged: () => {}, handle: (scheme, fn) => protocols.set(scheme, fn) },
  net: { fetch: () => Promise.reject(new Error('offline')) },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [pickedFile] }) },
  shell: { openExternal: () => {} },
  Menu: { setApplicationMenu: () => {}, buildFromTemplate: () => ({}) },
  clipboard: { readText: () => 'pc text', writeText: () => {} },
  // reversible stand-in for the OS key store (T07b)
  safeStorage: {
    getSelectedStorageBackend: () => 'gnome_libsecret',
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (s) => Buffer.from(Buffer.from(s).map((b) => b ^ 0x33)),
    decryptStringAsync: async (b) => ({ result: Buffer.from(b.map((x) => x ^ 0x33)).toString(), shouldReEncrypt: false }),
  },
  nativeImage: { createFromPath: () => ({}) },
};

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'electron') return 'electron-stub';
  return origResolve.call(this, request, ...rest);
};
require.cache['electron-stub'] = { id: 'electron-stub', filename: 'electron-stub', loaded: true, exports: fakeElectron };

// settings: point adb + server at the fakes
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ adbPath: FAKE, serverPath: path.join(userData, 'srv'), customWallpaper: oldWallpaper }));
fs.writeFileSync(path.join(userData, 'srv'), 'not the real server');
process.env.FAKE_LOG = path.join(userData, 'adb.log');

const call = async (ch, ...args) => handlers.get(ch)({}, ...args);

test('main process boots and answers IPC', async () => {
  require('../src/main/main.js');
  await new Promise((r) => setTimeout(r, 300));
  assert.ok(handlers.has('session:start'));
  const info = await call('app:info');
  assert.strictEqual(info.ok, true);
  assert.strictEqual(info.value.locale, 'ar');
  assert.strictEqual(info.value.supportUrl, 'https://www.paypal.com/paypalme/Topkodi');

  const tools = await call('tools:detect', true);
  assert.strictEqual(tools.ok, true);
  assert.strictEqual(tools.value.adb, FAKE);
  assert.strictEqual(tools.value.server, null); // wrong checksum → refused
  assert.strictEqual(tools.value.serverStatus, 'wrong-version');

  const set = await call('settings:set', { wallpaper: 'aurora' });
  assert.strictEqual(set.value.wallpaper, 'aurora');
  // T07: the window cannot change program paths or the wallpaper file, nor unknown keys; good keys in the same patch stay
  const mixed = await call('settings:set', { wallpaper: 'dusk', adbPath: '/tmp/evil', serverPath: '/tmp/evil', scrcpyPath: '/tmp/evil', customWallpaper: '/etc/passwd', made_up: 1, bitRateMbps: 500 });
  assert.strictEqual(mixed.ok, true);
  assert.strictEqual(mixed.value.wallpaper, 'dusk');
  assert.strictEqual(mixed.value.bitRateMbps, 50);
  assert.strictEqual(mixed.value.adbPath, FAKE);
  assert.ok(!mixed.value.serverPath.includes('evil') && mixed.value.scrcpyPath === '' && mixed.value.customWallpaper === path.join(userData, 'wallpaper.png'));
  assert.ok(!('made_up' in mixed.value));
  const polluted = await call('settings:set', JSON.parse('{"__proto__": {"adbPath": "/tmp/evil"}, "lang": "en"}'));
  assert.strictEqual(polluted.value.lang, 'en');
  assert.strictEqual((await call('settings:get')).value.adbPath, FAKE);
  assert.strictEqual({}.adbPath, undefined);
  assert.strictEqual((await call('tools:detect', true)).value.adb, FAKE);
  // the old DroidDesk wallpaper was copied into TT Desk's folder at start and is still shown
  const ddicon = protocols.get('ddicon');
  assert.ok(ddicon, 'ddicon protocol registered');
  const adopted = await ddicon({ url: 'ddicon://wallpaper/current' });
  assert.strictEqual(adopted.status, 200);
  assert.deepStrictEqual(Buffer.from(await adopted.arrayBuffer()), fs.readFileSync(oldWallpaper));
  assert.ok(fs.existsSync(oldWallpaper), 'the old file is left where it was');
  pickedFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-wall-')), 'Beach.PNG');
  fs.writeFileSync(pickedFile, Buffer.from('89504e470d0a1a0a0000', 'hex'));
  assert.strictEqual((await call('wallpaper:choose')).ok, true);
  assert.strictEqual((await call('settings:get')).value.customWallpaper, path.join(userData, 'wallpaper.png'));
  const own = await ddicon({ url: 'ddicon://wallpaper/current' });
  assert.deepStrictEqual([own.status, own.headers.get('content-type')], [200, 'image/png']);
  assert.strictEqual((await call('profiles:set', '__proto__', { version: 1 })).ok, false);
  assert.strictEqual((await call('profiles:set', 'com.game', 'not an object')).ok, false);
  // T07b: stream keys through IPC — saved encrypted, never returned, never in settings or events
  const SECRET_KEY = 'live_987654321_TopSecretKey';
  const ks = await call('keys:status');
  assert.strictEqual(ks.value.secure, true);
  const savedKey = await call('keys:save', { platform: 'youtube', label: 'Top Tutorials', server: 'rtmp://a.rtmp.example.com/live2', key: SECRET_KEY });
  assert.strictEqual(savedKey.ok, true, savedKey.error);
  const keyList = await call('keys:list');
  assert.strictEqual(keyList.value.length, 1);
  assert.ok(!JSON.stringify(keyList.value).includes(SECRET_KEY) && !JSON.stringify(savedKey.value).includes(SECRET_KEY));
  assert.ok(!JSON.stringify(keyList.value).includes('live2'));
  assert.ok(!fs.readFileSync(path.join(userData, 'stream-keys.json'), 'utf8').includes(SECRET_KEY));
  assert.ok(!fs.readFileSync(path.join(userData, 'settings.json'), 'utf8').includes(SECRET_KEY));
  assert.ok(!JSON.stringify(sent).includes(SECRET_KEY));
  assert.ok(![...handlers.keys()].some((ch) => /^keys:(get|secret|read|reveal)/.test(ch)));
  const badKey = await call('keys:save', { platform: 'youtube', server: 'rtmp://a.rtmp.example.com/live2', key: `with space ${SECRET_KEY}` });
  assert.deepStrictEqual([badKey.ok, badKey.error], [false, 'bad-key']);
  assert.strictEqual((await call('keys:save', 'not an object')).error, 'bad-platform');
  assert.strictEqual((await call('keys:remove', savedKey.value.id)).value, true);
  assert.deepStrictEqual((await call('keys:list')).value, []);
  // T06: Performance Center readings through IPC (fake phone); CPU load appears from the second reading
  const p1 = await call('perf:read', 'FAKE1');
  assert.strictEqual(p1.ok, true, p1.error);
  assert.deepStrictEqual([p1.value.thermal.statusName, p1.value.battery.tempC, p1.value.cpu.loadPct, p1.value.memory.totalMB], ['moderate', 36.8, null, 11523]);
  assert.ok(!('raw' in p1.value));
  assert.deepStrictEqual(p1.value.warnings.map((w) => w.id), ['thermal-throttling', 'cpu-capped']);
  const p2 = await call('perf:read', 'FAKE1');
  assert.strictEqual(p2.value.cpu.loadPct, 75);
  assert.strictEqual((await call('perf:read', '')).error, 'no-device');
  // T08a: going live — every check fails for its own reason without a window or key; LIVE needs a passing check
  const lc = await call('live:check', 'no-window', 'no-key');
  assert.strictEqual(lc.ok, true, lc.error);
  const lr = Object.fromEntries(lc.value.items.map((i) => [i.id, i.ok ? 'ok' : i.reason]));
  assert.deepStrictEqual([lc.value.ok, lr.destination, lr.window, lr.server], [false, 'key-missing', 'window-missing', 'key-missing']);
  assert.deepStrictEqual(await call('live:start', 'no-window', 'no-key'), { ok: false, error: 'check-needed' });
  assert.strictEqual((await call('live:status')).value, null);
  assert.strictEqual((await call('live:stop')).value, false);
  assert.ok(handlers.has('live:tool') && handlers.has('live:log'));
  assert.strictEqual((await call('settings:set', { ffmpegPath: '/tmp/evil-ffmpeg' })).value.ffmpegPath, '', 'the window cannot point TT Desk at another ffmpeg');
  const prof = await call('profiles:set', 'com.game', { version: 1, controls: [] });
  assert.ok(prof.value['com.game']);

  // session refuses to start without the verified server
  const s = await call('session:start', 'x1', 'FAKE1', { mode: 'app', width: 800, height: 600, dpi: 160 });
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.error, 'server-missing');

  // TT Desk Gaming: capability scan goes through adb and the parser
  const uhid = await call('device:uhid', 'FAKE1');
  assert.deepStrictEqual(uhid.value, { supported: true });
  const caps = await call('device:caps', 'FAKE1');
  assert.strictEqual(caps.ok, true);
  assert.strictEqual(caps.value.arm64, true);
  assert.strictEqual(caps.value.gpu.vendor, 'mali');
  assert.deepStrictEqual(caps.value.vulkan.version, { major: 1, minor: 3, patch: 0 });
  assert.deepStrictEqual(caps.value.packages, ['come.nanodata.armsx2']);
  assert.ok(fs.readFileSync(process.env.FAKE_LOG, 'utf8').includes('getprop ro.soc.model'));

  // TT Desk Gaming: PS2 game scan reads the disc header through "adb exec-out dd", then launch in an emulator
  const { buildIso } = require('./iso-helper');
  const disc = path.join(userData, 'disc.iso');
  fs.writeFileSync(disc, buildIso([{ name: 'SYSTEM.CNF', data: 'BOOT2 = cdrom0:\\SLUS_209.46;1\r\n' }], { minSectors: 20000 }));
  process.env.FAKE_DISC = disc;
  const scan = await call('games:scan', 'FAKE1');
  assert.strictEqual(scan.ok, true);
  assert.deepStrictEqual(scan.value.consoles.ps2.map((g) => [g.title, g.serial]), [['Test Game', 'SLUS-20946']]);
  const launched = await call('emu:launch', 'FAKE1', { components: ['come.nanodata.armsx2/com.armsx2.MainActivity'], action: 'android.intent.action.VIEW', mode: 'data', path: '/sdcard/PS2/Test Game.iso', displayId: 7 });
  assert.strictEqual(launched.ok, true);
  assert.ok(fs.readFileSync(process.env.FAKE_LOG, 'utf8').includes("--display 7 -n 'come.nanodata.armsx2/com.armsx2.MainActivity' -a android.intent.action.VIEW -d 'file:///sdcard/PS2/Test%20Game.iso'"));
  assert.strictEqual((await call('emu:launch', 'FAKE1', { components: ['bad; reboot'], action: 'android.intent.action.VIEW', mode: 'data', path: '/sdcard/a.iso' })).ok, false);

  // TT Desk Gaming A6b: copy from a (test) drive to the (fake) device through IPC and real shell commands, verified
  if (process.platform !== 'win32') {
    const testDrive = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-drive-'));
    const testDevice = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-sdcard-'));
    fs.mkdirSync(path.join(testDrive, 'PS2'));
    const game = Buffer.alloc(3 * 1024 * 1024, 7);
    fs.writeFileSync(path.join(testDrive, 'PS2', 'Copy Test.iso'), game);
    process.env.TTDESK_TEST_DRIVES = testDrive;
    process.env.FAKE_DEVICE_DIR = testDevice;
    const driveId = testDrive.replace(/\\/g, '/');
    const started = await call('transfer:start', 'FAKE1', { driveId, path: `${driveId}/PS2/Copy Test.iso`, console: 'ps2' });
    assert.strictEqual(started.ok, true, started.error);
    let job;
    for (let i = 0; i < 300; i++) {
      job = (await call('transfer:list')).value.find((j) => j.id === started.value.id);
      if (job.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.strictEqual(job.status, 'done', JSON.stringify(job));
    assert.deepStrictEqual([job.verify.method, job.verify.ok], ['sha256', true]);
    assert.deepStrictEqual(fs.readFileSync(path.join(testDevice, 'Games', 'PS2', 'Copy Test.iso')), game);
    assert.ok(!fs.existsSync(path.join(testDevice, 'Games', 'PS2', 'Copy Test.iso.ttpart')));
    assert.ok(sent.some(([ch, p]) => ch === 'transfer:event' && p.id === job.id && p.status === 'done'));
    // a second copy of the same game is refused: never overwrite
    const again = await call('transfer:start', 'FAKE1', { driveId, path: `${driveId}/PS2/Copy Test.iso`, console: 'ps2' });
    for (let i = 0; i < 300; i++) {
      job = (await call('transfer:list')).value.find((j) => j.id === again.value.id);
      if (job.status !== 'running') break;
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.deepStrictEqual([job.status, job.error], ['failed', 'exists']);
    assert.strictEqual((await call('transfer:start', 'FAKE1', { driveId, path: '/etc/passwd', console: 'ps2' })).ok, false);
    delete process.env.TTDESK_TEST_DRIVES;
    delete process.env.FAKE_DEVICE_DIR;
  }

  // TT Desk Gaming A6a: drives are listed with what is remembered; a scan only accepts a listed drive
  const dl = await call('drives:list');
  assert.strictEqual(dl.ok, true);
  assert.ok(Array.isArray(dl.value.connected) && Array.isArray(dl.value.missing));
  assert.strictEqual((await call('drives:scan', '/etc')).ok, false);
  assert.strictEqual((await call('drives:forget', 'nope|0')).value, false);

  const clip = await call('clipboard:read');
  assert.strictEqual(clip.value, 'pc text');
});

test('session through IPC with the fake device', async () => {
  // install a "verified" server by monkey-patching the checksum check: copy the tools cache
  const { Session } = require('../src/main/session');
  const dev = net.createServer((sock) => {
    sock.write(Buffer.from([0]));
    const name = Buffer.alloc(64);
    name.write('Phone');
    sock.write(name);
    sock.write(Buffer.from('h264', 'latin1'));
    const h = Buffer.alloc(12);
    h.writeUInt32BE(0x80000000, 0);
    h.writeUInt32BE(720, 4);
    h.writeUInt32BE(1280, 8);
    sock.write(h);
  });
  await new Promise((r) => dev.listen(0, '127.0.0.1', r));
  process.env.FAKE_PORT = String(dev.address().port);
  const { Adb } = require('../src/main/adb');
  const sess = new Session({ id: 'z', adb: new Adb(() => FAKE), serial: 'FAKE1', serverPath: FAKE, options: { mode: 'mirror' } });
  const got = [];
  sess.on('video-session', (e) => got.push(e));
  // the second (control) connection is accepted by the same fake server
  await sess.start();
  await new Promise((r) => setTimeout(r, 150));
  sess.stop();
  dev.close();
  assert.deepStrictEqual(got[0], { width: 720, height: 1280, clientResized: false });
});
