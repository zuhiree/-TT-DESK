'use strict';
// T08a: TT Live Studio — FLV wrapping, pre-flight check, relay to RTMP. The end-to-end tests use the real ffmpeg
// (skipped when it is not installed) with a local RTMP server (ffmpeg -listen 1) and real H.264 frames.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { execFileSync, spawn } = require('child_process');
const { FlvH264Writer, splitNals, avcConfigRecord, nalType } = require('../src/main/flv');
const { LiveManager, reach, joinUrl, redactor, failureReason } = require('../src/main/live');
const { findFfmpeg, parseProtocols } = require('../src/main/ffmpeg');
const { buildServerParams } = require('../src/main/session');

const KEY = 'live_777_TopSecretStreamKey';
const nal = (type, len = 6) => Buffer.concat([Buffer.from([type | 0x60]), Buffer.alloc(len - 1, 0x11)]);
const annexB = (...nals) => Buffer.concat(nals.flatMap((n, i) => [Buffer.from(i % 2 ? [0, 0, 1] : [0, 0, 0, 1]), n]));

test('FLV: NAL splitting (3- and 4-byte start codes), config record, tags with timestamps', () => {
  const sps = Buffer.from([0x67, 0x64, 0x00, 0x28, 0xac, 0xd9]);
  const pps = Buffer.from([0x68, 0xeb, 0xe3, 0xcb]);
  assert.deepStrictEqual(splitNals(annexB(sps, pps)).map((n) => n.toString('hex')), [sps.toString('hex'), pps.toString('hex')]);
  const rec = avcConfigRecord(sps, pps);
  assert.deepStrictEqual([...rec.subarray(0, 8)], [1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0, sps.length]);
  const w = new FlvH264Writer();
  assert.deepStrictEqual([...w.header()], [0x46, 0x4c, 0x56, 1, 1, 0, 0, 0, 9, 0, 0, 0, 0]);
  const seq = w.setConfig(annexB(sps, pps));
  assert.strictEqual(seq[0], 9); // video tag
  assert.deepStrictEqual([...seq.subarray(11, 16)], [0x17, 0, 0, 0, 0]); // keyframe, AVC sequence header
  assert.strictEqual(seq.readUInt32BE(seq.length - 4), seq.length - 4); // PreviousTagSize
  assert.strictEqual(w.setConfig(annexB(sps)), null, 'needs SPS and PPS');
  const idr = nal(5, 20);
  const f = w.frame(annexB(nal(9, 2), sps, pps, idr), 0x1234567, true);
  assert.deepStrictEqual([...f.subarray(4, 8)], [0x23, 0x45, 0x67, 0x01]); // 24-bit timestamp + extension byte
  assert.deepStrictEqual([...f.subarray(11, 16)], [0x17, 1, 0, 0, 0]);
  assert.strictEqual(f.readUInt32BE(16), idr.length); // only the picture NAL, with a 4-byte length (AUD/SPS/PPS dropped)
  assert.strictEqual(f.length, 11 + 5 + 4 + idr.length + 4);
  assert.strictEqual(w.frame(annexB(nal(9, 2)), 0, false), null);
  assert.strictEqual(w.frame(annexB(nal(1, 9)), 10, false)[11], 0x27); // inter frame
});

test('the stream key never survives in anything ffmpeg prints; failures get short reasons', () => {
  const url = joinUrl('rtmp://a.rtmp.example.com/live2', KEY);
  assert.strictEqual(url, `rtmp://a.rtmp.example.com/live2/${KEY}`);
  assert.strictEqual(joinUrl('rtmps://live.example.com:443/rtmp/', KEY), `rtmps://live.example.com:443/rtmp/${KEY}`);
  const r = redactor(KEY, url);
  const out = r(`[tcp] ${url}: Connection refused\nkey ${KEY} and ${encodeURIComponent(KEY)}`);
  assert.ok(!out.includes(KEY) && out.includes('[stream key]'));
  assert.strictEqual(failureReason('Connection refused'), 'server-refused');
  assert.strictEqual(failureReason('Operation timed out'), 'server-timeout');
  assert.strictEqual(failureReason('NetStream.Publish.BadName'), 'server-rejected');
  assert.strictEqual(failureReason('Broken pipe'), 'connection-lost');
  assert.strictEqual(failureReason('something else'), 'stream-failed');
});

test('game windows ask for a keyframe every 2 seconds; other windows keep scrcpy\'s default', () => {
  const p = buildServerParams({ mode: 'app', width: 1280, height: 720, dpi: 160, videoCodec: 'h264', keyframeInterval: 2 }, 'abcdef12');
  assert.ok(p.includes('video_codec_options=i-frame-interval=2'));
  assert.ok(!buildServerParams({ mode: 'app', width: 1280, height: 720, dpi: 160 }, 'abcdef12').some((x) => x.startsWith('video_codec_options')));
  assert.ok(!buildServerParams({ mode: 'app', width: 1280, height: 720, dpi: 160, keyframeInterval: '2; reboot' }, 'abcdef12').some((x) => x.includes('reboot')));
});

test('ffmpeg detection reads the output protocols', () => {
  const text = 'Supported file protocols:\nInput:\n  file\n  rtmp\nOutput:\n  file\n  rtmp\n  rtmps\n  tls\n';
  assert.deepStrictEqual([...parseProtocols(text)].sort(), ['file', 'rtmp', 'rtmps', 'tls']);
  assert.ok(!parseProtocols('Input:\n  rtmp\n').has('rtmp'));
});

test('server reachability: connects without sending anything; refused and unknown hosts are reported', async () => {
  const srv = net.createServer((s) => s.destroy());
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  assert.deepStrictEqual(await reach(`rtmp://127.0.0.1:${port}/live`), { ok: true, host: '127.0.0.1', port });
  srv.close();
  await new Promise((r) => setTimeout(r, 50));
  assert.strictEqual((await reach(`rtmp://127.0.0.1:${port}/live`)).reason, 'server-refused');
  assert.strictEqual((await reach('not a url')).reason, 'bad-server');
  // rtmps to a server that does not speak TLS fails the secure connection
  const plain = net.createServer((s) => s.end('not tls'));
  await new Promise((r) => plain.listen(0, '127.0.0.1', r));
  const r2 = await reach(`rtmps://127.0.0.1:${plain.address().port}/app`);
  plain.close();
  assert.strictEqual(r2.ok, false);
  assert.ok(['server-tls', 'server-unreachable'].includes(r2.reason), r2.reason);
});

// ---------------------------------------------------------------- pre-flight with stand-ins

function fakeWindow(extra = {}) {
  const s = new EventEmitter();
  Object.assign(s, { closed: false, videoCodecName: 'h264', options: { keyframeInterval: 2, bitRate: 8e6 }, lastVideoConfig: annexB(Buffer.from([0x67, 0x64, 0, 0x28]), Buffer.from([0x68, 0xee])) }, extra);
  return s;
}

function manager({ window = fakeWindow(), key = { platform: 'twitch', server: 'rtmps://ingest.example.net/app', key: KEY }, tool = { ok: true, rtmp: true, rtmps: true, version: '7.1', path: '/x/ffmpeg' }, reachOk = true, spawnImpl } = {}) {
  const sessions = new Map(window ? [['w1', window]] : []);
  const events = [];
  const mgr = new LiveManager({
    sessions: () => sessions,
    streamKeys: { secret: async (id) => (id === 'k1' ? (key instanceof Error ? Promise.reject(key) : { ...key }) : Promise.reject(new Error('not-found'))) },
    tool: async () => tool,
    emit: (st) => events.push(st),
    reachImpl: async () => (reachOk ? { ok: true, host: 'ingest.example.net', port: 443 } : { ok: false, reason: 'server-refused' }),
    spawnImpl,
  });
  return { mgr, events, sessions };
}

const reasons = (r) => Object.fromEntries(r.items.map((i) => [i.id, i.ok ? 'ok' : i.reason]));

test('pre-flight: all four checks, each failing for its own reason', async () => {
  let r = await manager().mgr.check('w1', 'k1');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(reasons(r), { destination: 'ok', window: 'ok', tool: 'ok', server: 'ok' });
  assert.ok(!JSON.stringify(r).includes(KEY), 'the check result carries no key');
  r = await manager().mgr.check('nope', 'k1');
  assert.deepStrictEqual([r.ok, reasons(r).window], [false, 'window-missing']);
  assert.strictEqual(reasons(await manager().mgr.check('w1', 'k9')).destination, 'key-missing');
  assert.strictEqual(reasons(await manager({ key: new Error('unreadable') }).mgr.check('w1', 'k1')).destination, 'key-unreadable');
  assert.strictEqual(reasons(await manager({ window: fakeWindow({ videoCodecName: 'h265' }) }).mgr.check('w1', 'k1')).window, 'window-codec');
  assert.strictEqual(reasons(await manager({ window: fakeWindow({ options: { keyframeInterval: 0 } }) }).mgr.check('w1', 'k1')).window, 'window-not-ready');
  assert.strictEqual(reasons(await manager({ window: fakeWindow({ lastVideoConfig: null }) }).mgr.check('w1', 'k1')).window, 'window-no-picture');
  assert.strictEqual(reasons(await manager({ tool: null }).mgr.check('w1', 'k1')).tool, 'tool-missing');
  assert.strictEqual(reasons(await manager({ tool: { ok: false, version: '4.0' } }).mgr.check('w1', 'k1')).tool, 'tool-incomplete');
  assert.strictEqual(reasons(await manager({ tool: { ok: true, rtmp: true, rtmps: false, version: '7' } }).mgr.check('w1', 'k1')).tool, 'tool-no-protocol');
  assert.strictEqual(reasons(await manager({ reachOk: false }).mgr.check('w1', 'k1')).server, 'server-refused');
});

test('LIVE only after a passing check for the same window and key', async () => {
  const spawned = [];
  const spawnImpl = (file, args) => {
    const p = new EventEmitter();
    p.stdin = Object.assign(new EventEmitter(), { writable: true, writableLength: 0, write: () => true, end: () => setTimeout(() => p.emit('exit', 0), 5) });
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.kill = () => {};
    spawned.push({ file, args });
    return p;
  };
  const { mgr } = manager({ spawnImpl });
  await assert.rejects(mgr.start('w1', 'k1'), /check-needed/);
  await mgr.check('w1', 'k9'); // other key, failing
  await assert.rejects(mgr.start('w1', 'k1'), /check-needed/);
  const failing = manager({ reachOk: false, spawnImpl });
  await failing.mgr.check('w1', 'k1');
  await assert.rejects(failing.mgr.start('w1', 'k1'), /check-needed/);
  await mgr.check('w1', 'k1');
  const st = await mgr.start('w1', 'k1');
  assert.strictEqual(st.status, 'connecting');
  assert.strictEqual(spawned.length, 1);
  assert.strictEqual(spawned[0].file, '/x/ffmpeg');
  assert.ok(spawned[0].args.includes('-shortest') && spawned[0].args.includes('copy') && spawned[0].args.includes('aac'));
  assert.ok(!JSON.stringify(st).includes(KEY));
  await assert.rejects(mgr.start('w1', 'k1'), /busy/);
  assert.strictEqual(mgr.stop(), true);
  await new Promise((r) => setTimeout(r, 30));
  assert.strictEqual(mgr.status().status, 'ended');
  await assert.rejects(mgr.start('w1', 'k1'), /check-needed/, 'every stream needs a fresh check');
});

// ---------------------------------------------------------------- end to end with the real ffmpeg

const hasFfmpeg = (() => {
  try {
    execFileSync('ffmpeg', ['-hide_banner', '-version'], { stdio: 'ignore' });
    return /libx264/.test(execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }));
  } catch {
    return false;
  }
})();
const e2e = hasFfmpeg ? test : test.skip;

function freePort() {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

// Real H.264 like a phone sends it: one config packet (SPS+PPS), then one access unit per packet
function makeH264(dir, seconds = 6) {
  const file = path.join(dir, 'game.h264');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', `testsrc=size=640x360:rate=30`, '-t', String(seconds),
    '-c:v', 'libx264', '-g', '60', '-bf', '0', '-pix_fmt', 'yuv420p', '-x264-params', 'aud=1', '-f', 'h264', file]);
  const buf = fs.readFileSync(file);
  const aus = [];
  let last = 0;
  for (let i = 4; i < buf.length - 5; i++) {
    if (buf[i] === 0 && buf[i + 1] === 0 && buf[i + 2] === 0 && buf[i + 3] === 1 && (buf[i + 4] & 0x1f) === 9 && i > last) {
      aus.push(buf.subarray(last, i));
      last = i;
    }
  }
  aus.push(buf.subarray(last));
  const first = splitNals(aus[0]);
  const config = Buffer.concat(first.filter((n) => [7, 8].includes(nalType(n))).flatMap((n) => [Buffer.from([0, 0, 0, 1]), n]));
  return { config, frames: aus.map((d) => ({ data: d, key: splitNals(d).some((n) => nalType(n) === 5) })) };
}

function listen(port, out) {
  const p = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-listen', '1', '-timeout', '20', '-i', `rtmp://127.0.0.1:${port}/live/${KEY}`, '-c', 'copy', out]);
  p.exited = new Promise((r) => p.on('exit', r)); // the listener ends by itself when the stream ends
  return new Promise((resolve) => setTimeout(() => resolve(p), 600));
}

// ffmpeg -listen 1 accepts a single connection, so the pre-flight's connection test goes to a stand-in on the same
// port first; the real RTMP listener starts right after (real platform servers accept many connections)
async function checkThenListen(mgr, port, out) {
  const standIn = net.createServer((s) => s.destroy());
  await new Promise((r) => standIn.listen(port, '127.0.0.1', r));
  const chk = await mgr.check('w1', 'k1');
  await new Promise((r) => standIn.close(r));
  const server = await listen(port, out);
  return { chk, server };
}

const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-show_entries', 'format=duration', '-of', 'json', file], { encoding: 'utf8' }));
const keyTimes = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', file], { encoding: 'utf8' })
  .trim().split('\n').filter((l) => /K/.test(l.split(',')[1] || '')).map((l) => parseFloat(l.split(',')[0]));

e2e('end to end: a game window is relayed unchanged to an RTMP server, with sound track and 2-second keyframes', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir);
  const port = await freePort();
  const out = path.join(dir, 'received.flv');
  const window = fakeWindow({ lastVideoConfig: config });
  const sessions = new Map([['w1', window]]);
  const events = [];
  const mgr = new LiveManager({
    sessions: () => sessions,
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    emit: (st) => events.push(st),
  });
  const { chk, server } = await checkThenListen(mgr, port, out);
  assert.strictEqual(chk.ok, true, JSON.stringify(chk.items));
  assert.deepStrictEqual(chk.items.map((i) => i.id), ['destination', 'window', 'tool', 'server']);
  await mgr.start('w1', 'k1');
  // the phone's packets: start 10 frames in (not a keyframe) to check the relay waits for one
  const start = 10;
  for (let i = start; i < frames.length; i++) {
    window.emit('video-packet', { config: false, key: frames[i].key, pts: 5e6 + i * 33333, data: frames[i].data });
    await new Promise((r) => setTimeout(r, 33));
  }
  assert.strictEqual(mgr.status().status, 'live');
  mgr.stop();
  for (let i = 0; i < 100 && mgr.status().status !== 'ended'; i++) await new Promise((r) => setTimeout(r, 100));
  await server.exited;
  const st = mgr.status();
  assert.strictEqual(st.status, 'ended', JSON.stringify(st));
  assert.ok(st.frames > 100 && st.bitrateKbps > 0, JSON.stringify(st));
  assert.deepStrictEqual([...new Set(events.map((e) => e.status))], ['connecting', 'live', 'stopping', 'ended']);
  assert.ok(!JSON.stringify(events).includes(KEY) && !mgr.log().join('\n').includes(KEY));
  const info = probe(out);
  const codecs = info.streams.map((s) => s.codec_name).sort();
  assert.deepStrictEqual(codecs, ['aac', 'h264']);
  assert.deepStrictEqual([info.streams.find((s) => s.codec_name === 'h264').width, info.streams.find((s) => s.codec_name === 'h264').height], [640, 360]);
  const keys = keyTimes(out);
  // first frame sent is the keyframe at frame 60 (2 s into the source), then every 2 s
  assert.ok(keys.length >= 2, `keyframes: ${keys}`);
  for (let i = 1; i < keys.length; i++) assert.ok(Math.abs(keys[i] - keys[i - 1] - 2) < 0.05, `keyframe gap ${keys[i] - keys[i - 1]}`);
  assert.ok(Math.abs(parseFloat(info.format.duration) - (frames.length - 60) / 30) < 0.6, `duration ${info.format.duration}`);
});

e2e('end to end: a server that refuses the stream ends as "failed" with a short reason and no key anywhere', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 2);
  const port = await freePort(); // nothing listens there
  const window = fakeWindow({ lastVideoConfig: config });
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    reachImpl: async () => ({ ok: true, host: '127.0.0.1', port }), // pretend the server was up during the check
  });
  await mgr.check('w1', 'k1');
  await mgr.start('w1', 'k1');
  for (const f of frames.slice(0, 30)) window.emit('video-packet', { config: false, key: f.key, pts: 0, data: f.data });
  for (let i = 0; i < 100 && !['failed', 'ended'].includes(mgr.status().status); i++) await new Promise((r) => setTimeout(r, 100));
  const st = mgr.status();
  assert.deepStrictEqual([st.status, st.reason], ['failed', 'server-refused'], JSON.stringify(st) + mgr.log().join('\n'));
  assert.ok(!JSON.stringify(st).includes(KEY) && !mgr.log().join('\n').includes(KEY));
  assert.ok(mgr.log().join('\n').includes('[stream key]'), 'ffmpeg named the address, shown with the key removed');
});

e2e('end to end: closing the game window ends the stream', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 2);
  const port = await freePort();
  const window = fakeWindow({ lastVideoConfig: config });
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
  });
  const { server } = await checkThenListen(mgr, port, path.join(dir, 'r.flv'));
  await mgr.start('w1', 'k1');
  for (let i = 0; i < 40; i++) {
    window.emit('video-packet', { config: false, key: frames[i].key, pts: i * 33333, data: frames[i].data });
    await new Promise((r) => setTimeout(r, 33));
  }
  window.closed = true;
  window.emit('closed', { reason: 'user' });
  for (let i = 0; i < 100 && mgr.status().status !== 'ended'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.deepStrictEqual([mgr.status().status, mgr.status().reason], ['ended', 'window-closed']);
  assert.strictEqual(window.listenerCount('video-packet'), 0, 'relay detached from the window');
  server.kill();
});

// The whole chain with TT Desk's own session code: a fake phone speaking the scrcpy 5.0.1 wire format sends real
// H.264 (config packet, then frames with timestamps); Session -> LiveManager -> the real ffmpeg -> an RTMP server.
const { Adb } = require('../src/main/adb');
const { Session } = require('../src/main/session');
const FAKE_ADB = path.join(__dirname, 'fake-adb.js');

function fakePhone(config, frames) {
  let n = 0;
  let retried = false;
  const server = net.createServer((sock) => {
    sock.on('error', () => {});
    const idx = n++;
    if (idx === 0 && !retried) {
      retried = true; // first connection closes early, like a server that is not listening yet
      n = 0;
      sock.destroy();
      return;
    }
    if (idx !== 0) return; // control socket: idle
    const name = Buffer.alloc(64);
    name.write('Fake Phone');
    sock.write(Buffer.concat([Buffer.from([0]), name, Buffer.from('h264', 'latin1')]));
    const head = (flags, pts, len) => {
      const h = Buffer.alloc(12);
      h.writeUInt32BE((flags | Math.floor(pts / 4294967296)) >>> 0, 0);
      h.writeUInt32BE(pts % 4294967296, 4);
      h.writeUInt32BE(len, 8);
      return h;
    };
    const size = Buffer.alloc(12);
    size.writeUInt32BE(0x80000000, 0);
    size.writeUInt32BE(640, 4);
    size.writeUInt32BE(360, 8);
    sock.write(Buffer.concat([size, head(0x40000000, 0, config.length), config]));
    let i = 0;
    const timer = setInterval(() => {
      if (i >= frames.length || sock.destroyed) {
        clearInterval(timer);
        return;
      }
      const f = frames[i];
      sock.write(Buffer.concat([head(f.key ? 0x20000000 : 0, 1e6 + i * 33333, f.data.length), f.data]));
      i++;
    }, 33);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

e2e('end to end with TT Desk\'s session code: fake phone -> Session -> relay -> ffmpeg -> RTMP server', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 5);
  const phone = await fakePhone(config, frames);
  process.env.FAKE_PORT = String(phone.port);
  process.env.FAKE_LOG = path.join(dir, 'adb.log');
  fs.chmodSync(FAKE_ADB, 0o755);
  const s = new Session({ id: 'w1', adb: new Adb(() => FAKE_ADB), serial: 'FAKE1', serverPath: __filename, options: { mode: 'app', width: 640, height: 360, dpi: 160, videoCodec: 'h264', keyframeInterval: 2 } });
  await s.start();
  for (let i = 0; i < 50 && !s.lastVideoConfig; i++) await new Promise((r) => setTimeout(r, 20));
  assert.ok(s.lastVideoConfig && s.videoCodecName === 'h264', 'the session keeps the codec and the latest SPS/PPS');
  assert.match(fs.readFileSync(process.env.FAKE_LOG, 'utf8'), / video_codec_options=i-frame-interval=2/, 'the phone was asked for 2-second keyframes');
  const port = await freePort();
  const out = path.join(dir, 'received.flv');
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', s]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
  });
  const { chk, server } = await checkThenListen(mgr, port, out);
  assert.strictEqual(chk.ok, true, JSON.stringify(chk.items));
  await mgr.start('w1', 'k1');
  for (let i = 0; i < 80 && mgr.status().status !== 'live'; i++) await new Promise((r) => setTimeout(r, 100));
  assert.strictEqual(mgr.status().status, 'live');
  await new Promise((r) => setTimeout(r, 2500));
  s.stop('user'); // closing the window ends the stream
  for (let i = 0; i < 100 && mgr.status().status !== 'ended'; i++) await new Promise((r) => setTimeout(r, 100));
  await server.exited;
  phone.server.close();
  assert.deepStrictEqual([mgr.status().status, mgr.status().reason], ['ended', 'window-closed']);
  const info = probe(out);
  assert.deepStrictEqual(info.streams.map((x) => x.codec_name).sort(), ['aac', 'h264']);
  const v = info.streams.find((x) => x.codec_name === 'h264');
  assert.deepStrictEqual([v.width, v.height], [640, 360]);
  const keys = keyTimes(out);
  for (let i = 1; i < keys.length; i++) assert.ok(Math.abs(keys[i] - keys[i - 1] - 2) < 0.05, `keyframe gap ${keys[i] - keys[i - 1]}`);
  assert.ok(parseFloat(info.format.duration) > 1.5, `duration ${info.format.duration}`);
});
