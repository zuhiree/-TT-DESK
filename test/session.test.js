'use strict';
// End-to-end check of the Session client against a fake device implementing the scrcpy 5.0.1 wire format.
const test = require('node:test');
const assert = require('node:assert');
const net = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Adb } = require('../src/main/adb');
const { Session, buildServerParams, listAppsWithServer } = require('../src/main/session');

const FAKE = path.join(__dirname, 'fake-adb.js');
fs.chmodSync(FAKE, 0o755);

function fakeDevice({ withControl = true, audio = false }) {
  const received = [];
  let n = 0;
  const server = net.createServer((sock) => {
    const idx = n++;
    if (idx === 0) {
      // first socket: a first connection that closes early (simulates "server not listening yet")
      if (!server.retried) {
        server.retried = true;
        sock.destroy();
        n = 0;
        return;
      }
      sock.write(Buffer.from([0])); // dummy byte
      const name = Buffer.alloc(64);
      name.write('Fake Phone');
      sock.write(name);
      if (audio) {
        sock.write(Buffer.from('opus', 'latin1'));
        const head = Buffer.alloc(12);
        head.writeUInt32BE(0x40000000, 0);
        head.writeUInt32BE(0, 4);
        head.writeUInt32BE(19, 8);
        sock.write(Buffer.concat([head, Buffer.from('OpusHead' + '\x01\x02' + '\0'.repeat(9), 'latin1')]));
        return;
      }
      sock.write(Buffer.from('h264', 'latin1'));
      const session = Buffer.alloc(12);
      session.writeUInt32BE(0x80000000, 0);
      session.writeUInt32BE(1280, 4);
      session.writeUInt32BE(800, 8);
      sock.write(session);
      const cfg = Buffer.from([0, 0, 0, 1, 0x67, 0x64, 0, 0x28]);
      const h1 = Buffer.alloc(12);
      h1.writeUInt32BE(0x40000000, 0);
      h1.writeUInt32BE(cfg.length, 8);
      // split the write in two to exercise the reader
      const all = Buffer.concat([h1, cfg]);
      sock.write(all.subarray(0, 5));
      setTimeout(() => sock.write(all.subarray(5)), 20);
      const frame = Buffer.from([0, 0, 0, 1, 0x65, 1, 2, 3]);
      const h2 = Buffer.alloc(12);
      h2.writeUInt32BE(0x20000000 | 0x1, 0); // key frame, pts high bits = 1
      h2.writeUInt32BE(5, 4);
      h2.writeUInt32BE(frame.length, 8);
      setTimeout(() => sock.write(Buffer.concat([h2, frame])), 40);
    } else if (withControl) {
      sock.on('data', (d) => received.push(...d));
      // device message: clipboard "hi"
      sock.write(Buffer.from([0, 0, 0, 0, 2, 0x68, 0x69]));
    }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port, received })));
}

test('server params', () => {
  const p = buildServerParams({ mode: 'app', width: 1281, height: 801, dpi: 160, flex: true, imePolicy: 'hide', keepActive: true, videoCodec: 'h264', bitRate: 8e6, maxFps: 60 }, 'abcdef12');
  assert.ok(p.includes('new_display=1280x800/160'));
  assert.ok(p.includes('flex_display=true'));
  assert.ok(p.includes('audio=false'));
  assert.ok(p.includes('display_ime_policy=hide'));
  assert.ok(p.includes('scid=abcdef12'));
  const a = buildServerParams({ mode: 'audio', audioDup: true }, '00000001');
  assert.deepStrictEqual(a.slice(3), ['video=false', 'control=false', 'audio=true', 'audio_codec=opus', 'audio_dup=true']);
});

test('video + control session against a fake device', async () => {
  const dev = await fakeDevice({});
  const logFile = path.join(os.tmpdir(), `fakeadb-${Date.now()}.log`);
  process.env.FAKE_PORT = String(dev.port);
  process.env.FAKE_LOG = logFile;
  const adb = new Adb(() => FAKE);
  const s = new Session({ id: 't1', adb, serial: 'FAKE1', serverPath: __filename, options: { mode: 'app', width: 1280, height: 800, dpi: 160, flex: true } });
  const events = [];
  s.on('video-codec', (e) => events.push(['codec', e.codec]));
  s.on('video-session', (e) => events.push(['session', e.width, e.height]));
  s.on('video-packet', (e) => events.push(['packet', e.config, e.key, e.pts, [...e.data]]));
  s.on('control-data', (d) => events.push(['control', [...d]]));
  s.on('display', (d) => events.push(['display', d.id]));
  const r = await s.start();
  assert.strictEqual(r.deviceName, 'Fake Phone');
  s.sendControl(Uint8Array.from([16, 3, 0x61, 0x62, 0x63]));
  await new Promise((res) => setTimeout(res, 300));
  s.stop();
  dev.server.close();
  assert.deepStrictEqual(events.find((e) => e[0] === 'codec'), ['codec', 'h264']);
  assert.deepStrictEqual(events.find((e) => e[0] === 'session'), ['session', 1280, 800]);
  const packets = events.filter((e) => e[0] === 'packet');
  assert.deepStrictEqual(packets[0], ['packet', true, false, 0, [0, 0, 0, 1, 0x67, 0x64, 0, 0x28]]);
  assert.deepStrictEqual(packets[1], ['packet', false, true, 4294967296 + 5, [0, 0, 0, 1, 0x65, 1, 2, 3]]);
  assert.deepStrictEqual(events.find((e) => e[0] === 'control'), ['control', [0, 0, 0, 0, 2, 0x68, 0x69]]);
  assert.deepStrictEqual(events.find((e) => e[0] === 'display'), ['display', 7]);
  assert.deepStrictEqual(dev.received, [16, 3, 0x61, 0x62, 0x63]);
  const log = fs.readFileSync(logFile, 'utf8');
  assert.match(log, /push .* \/data\/local\/tmp\/ttdesk-[0-9a-f]{8}\.jar/);
  assert.match(log, /shell CLASSPATH=\/data\/local\/tmp\/ttdesk-[0-9a-f]{8}\.jar app_process \/ com\.genymobile\.scrcpy\.Server 5\.0\.1 scid=[0-9a-f]{8} /);
  assert.match(log, /forward tcp:0 localabstract:scrcpy_[0-9a-f]{8}/);
});

test('audio-only session', async () => {
  const dev = await fakeDevice({ audio: true, withControl: false });
  process.env.FAKE_PORT = String(dev.port);
  process.env.FAKE_LOG = path.join(os.tmpdir(), `fakeadb-a-${Date.now()}.log`);
  const adb = new Adb(() => FAKE);
  const s = new Session({ id: 't2', adb, serial: 'FAKE1', serverPath: __filename, options: { mode: 'audio' } });
  const pk = [];
  s.on('audio-packet', (p) => pk.push(p));
  await s.start();
  await new Promise((res) => setTimeout(res, 200));
  s.stop();
  dev.server.close();
  assert.strictEqual(pk.length, 1);
  assert.strictEqual(pk[0].config, true);
  assert.strictEqual(pk[0].data.subarray(0, 8).toString(), 'OpusHead');
});

test('list apps through the server', async () => {
  process.env.FAKE_LOG = path.join(os.tmpdir(), `fakeadb-l-${Date.now()}.log`);
  const adb = new Adb(() => FAKE);
  const apps = await listAppsWithServer(adb, 'FAKE1', __filename);
  assert.deepStrictEqual(apps, [
    { name: 'Settings', pkg: 'com.android.settings', system: true },
    { name: 'Kodi', pkg: 'org.xbmc.kodi', system: false },
  ]);
});

// TT Desk Gaming A3b: the virtual controller messages reach the device's control socket byte for byte
test('virtual controller (UHID) messages go through the control socket unchanged', async () => {
  const P = await import('../src/renderer/js/protocol.js');
  const H = await import('../src/renderer/js/gaming/hidpad.js');
  const dev = await fakeDevice({});
  process.env.FAKE_PORT = String(dev.port);
  process.env.FAKE_LOG = path.join(os.tmpdir(), `fakeadb-u-${Date.now()}.log`);
  const adb = new Adb(() => FAKE);
  const s = new Session({ id: 't-uhid', adb, serial: 'FAKE1', serverPath: __filename, options: { mode: 'app', width: 1280, height: 800, dpi: 160, flex: true } });
  await s.start();
  const msgs = [P.uhidCreate(3, H.VENDOR_ID, H.PRODUCT_ID, H.NAME, H.REPORT_DESC), P.uhidInput(3, H.neutralReport()), P.uhidDestroy(3)];
  for (const m of msgs) s.sendControl(m);
  await new Promise((res) => setTimeout(res, 300));
  s.stop();
  dev.server.close();
  const expected = msgs.flatMap((m) => [...m]);
  assert.strictEqual(expected.length, 1 + 2 + 2 + 2 + 1 + 23 + 2 + 80 + 5 + 15 + 3);
  assert.deepStrictEqual(dev.received, expected);
});
