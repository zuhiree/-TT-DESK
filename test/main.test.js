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
const handlers = new Map();
const sent = [];
const FAKE = path.join(__dirname, 'fake-adb.js');

const fakeElectron = {
  app: {
    whenReady: () => Promise.resolve(),
    getPath: () => userData,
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
  protocol: { registerSchemesAsPrivileged: () => {}, handle: () => {} },
  net: { fetch: () => Promise.reject(new Error('offline')) },
  dialog: {},
  shell: { openExternal: () => {} },
  Menu: { setApplicationMenu: () => {}, buildFromTemplate: () => ({}) },
  clipboard: { readText: () => 'pc text', writeText: () => {} },
  nativeImage: { createFromPath: () => ({}) },
};

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'electron') return 'electron-stub';
  return origResolve.call(this, request, ...rest);
};
require.cache['electron-stub'] = { id: 'electron-stub', filename: 'electron-stub', loaded: true, exports: fakeElectron };

// settings: point adb + server at the fakes
fs.writeFileSync(path.join(userData, 'settings.json'), JSON.stringify({ adbPath: FAKE, serverPath: path.join(userData, 'srv') }));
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
  const prof = await call('profiles:set', 'com.game', { version: 1, controls: [] });
  assert.ok(prof.value['com.game']);

  // session refuses to start without the verified server
  const s = await call('session:start', 'x1', 'FAKE1', { mode: 'app', width: 800, height: 600, dpi: 160 });
  assert.strictEqual(s.ok, false);
  assert.strictEqual(s.error, 'server-missing');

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

test('skin store over IPC: bundled catalog when offline, every preload channel has a handler', async () => {
  const cat = await call('skins:catalog', true);
  assert.strictEqual(cat.ok, true, cat.error);
  assert.strictEqual(cat.value.sources[0].state, 'bundled'); // net.fetch is offline in this test
  assert.ok(cat.value.skins.length >= 6);
  assert.ok(cat.value.skins.every((s) => s.compatible === false)); // the stub app says it is 1.0.0
  assert.deepStrictEqual((await call('skins:installed')).value.skins, []);
  assert.strictEqual((await call('skins:active')).value.skin, null);
  const r = await call('skins:install', 'tt.aurora-glass');
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /^\[incompatible\]/);
  const src = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'preload.js'), 'utf8');
  const invoke = src.slice(src.indexOf('const INVOKE'), src.indexOf('const EVENTS'));
  const channels = [...invoke.matchAll(/'([a-z-]+:[a-z-]+)'/g)].map((m) => m[1]);
  assert.ok(channels.length > 40);
  for (const ch of channels) assert.ok(handlers.has(ch), `no handler for ${ch}`);
});
