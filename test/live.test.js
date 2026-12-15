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
const { splitNals, avcConfigRecord, nalType, parseConfig, toAvcc } = require('../src/main/h264');
const { MkvWriter, opusHead, OPUS_SILENCE, vintSize } = require('../src/main/mkv');
const { LiveManager, reach, joinUrl, redactor, failureReason } = require('../src/main/live');
const { findFfmpeg, parseProtocols } = require('../src/main/ffmpeg');
const { buildServerParams } = require('../src/main/session');

const KEY = 'live_777_TopSecretStreamKey';
const nal = (type, len = 6) => Buffer.concat([Buffer.from([type | 0x60]), Buffer.alloc(len - 1, 0x11)]);
const annexB = (...nals) => Buffer.concat(nals.flatMap((n, i) => [Buffer.from(i % 2 ? [0, 0, 1] : [0, 0, 0, 1]), n]));

test('H.264: NAL splitting (3- and 4-byte start codes), config record, AVCC with or without SPS/PPS', () => {
  const sps = Buffer.from([0x67, 0x64, 0x00, 0x28, 0xac, 0xd9]);
  const pps = Buffer.from([0x68, 0xeb, 0xe3, 0xcb]);
  assert.deepStrictEqual(splitNals(annexB(sps, pps)).map((n) => n.toString('hex')), [sps.toString('hex'), pps.toString('hex')]);
  const rec = avcConfigRecord(sps, pps);
  assert.deepStrictEqual([...rec.subarray(0, 8)], [1, 0x64, 0x00, 0x28, 0xff, 0xe1, 0, sps.length]);
  assert.ok(parseConfig(annexB(sps, pps)).record.equals(rec));
  assert.strictEqual(parseConfig(annexB(sps)), null, 'needs SPS and PPS');
  const idr = nal(5, 20);
  const avcc = toAvcc(annexB(nal(9, 2), sps, pps, idr));
  assert.strictEqual(avcc.readUInt32BE(0), idr.length);
  assert.strictEqual(avcc.length, 4 + idr.length, 'AUD, SPS and PPS left out');
  assert.strictEqual(toAvcc(annexB(nal(9, 2), sps, pps, idr), true).length, 4 + sps.length + 4 + pps.length + 4 + idr.length, 'SPS/PPS kept in-band after a size change');
  assert.strictEqual(toAvcc(annexB(nal(9, 2))), null);
});

test('Matroska: header, tracks, clusters at keyframes, blocks with track, relative time and key flag', () => {
  assert.deepStrictEqual([...vintSize(5)], [0x85]);
  assert.deepStrictEqual([...vintSize(200)], [0x40, 200]);
  const head = opusHead();
  assert.strictEqual(head.toString('latin1', 0, 8), 'OpusHead');
  assert.deepStrictEqual([head[9], head.readUInt32LE(12)], [2, 48000]);
  const w = new MkvWriter({ avcRecord: Buffer.from([1, 0x64, 0, 0x28, 0xff, 0xe1, 0, 0, 1, 0, 0]), width: 1280, height: 720 });
  const h = w.header();
  assert.deepStrictEqual([...h.subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3]); // EBML
  assert.ok(h.includes(Buffer.from('V_MPEG4/ISO/AVC')) && h.includes(Buffer.from('A_OPUS')) && h.includes(head));
  const k = w.video(1000, true, Buffer.from([0, 0, 0, 1, 0x65]));
  assert.deepStrictEqual([...k.subarray(0, 4)], [0x1f, 0x43, 0xb6, 0x75], 'a keyframe opens a cluster');
  const a = w.audio(1040, OPUS_SILENCE);
  assert.deepStrictEqual([a[0], a[2], a.readInt16BE(3), a[5]], [0xa3, 0x82, 40, 0x80], 'audio block: track 2, +40 ms, key');
  const v = w.video(1033, false, Buffer.from([0, 0, 0, 1, 0x41]));
  assert.deepStrictEqual([v[0], v[2], v.readInt16BE(3), v[5]], [0xa3, 0x81, 33, 0], 'inter frame: same cluster, no key flag');
  assert.deepStrictEqual([...w.audio(22000, OPUS_SILENCE).subarray(0, 4)], [0x1f, 0x43, 0xb6, 0x75], 'a new cluster at the latest every 20 s');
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

function fakeAudio(extra = {}) {
  const a = new EventEmitter();
  Object.assign(a, { closed: false, serial: 'S1', options: { mode: 'audio' }, stopped: false, stop() {
    this.stopped = true;
    this.closed = true;
  } }, extra);
  return a;
}

function fakeWindow(extra = {}) {
  const s = new EventEmitter();
  Object.assign(s, { closed: false, serial: 'S1', videoSize: { width: 640, height: 360 }, videoCodecName: 'h264', options: { keyframeInterval: 2, bitRate: 8e6 }, lastVideoConfig: annexB(Buffer.from([0x67, 0x64, 0, 0x28]), Buffer.from([0x68, 0xee])) }, extra);
  return s;
}

function manager({ window = fakeWindow(), key = { platform: 'twitch', server: 'rtmps://ingest.example.net/app', key: KEY }, tool = { ok: true, rtmp: true, rtmps: true, version: '7.1', path: '/x/ffmpeg' }, reachOk = true, spawnImpl, extra = [], openAudio = async () => fakeAudio(), deviceInfo = async () => ({ canAudio: true }) } = {}) {
  const sessions = new Map([...(window ? [['w1', window]] : []), ...extra]);
  const events = [];
  const mgr = new LiveManager({
    sessions: () => sessions,
    streamKeys: { secret: async (id) => (id === 'k1' ? (key instanceof Error ? Promise.reject(key) : { ...key }) : Promise.reject(new Error('not-found'))) },
    tool: async () => tool,
    emit: (st) => events.push(st),
    reachImpl: async () => (reachOk ? { ok: true, host: 'ingest.example.net', port: 443 } : { ok: false, reason: 'server-refused' }),
    spawnImpl,
    openAudio,
    deviceInfo,
  });
  return { mgr, events, sessions };
}

const reasons = (r) => Object.fromEntries(r.items.map((i) => [i.id, i.ok ? 'ok' : i.reason]));

test('pre-flight: all four checks, each failing for its own reason', async () => {
  let r = await manager().mgr.check('w1', 'k1');
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(reasons(r), { destination: 'ok', window: 'ok', sound: 'ok', tool: 'ok', server: 'ok' });
  assert.deepStrictEqual(r.items.find((i) => i.id === 'sound').info, { source: 'phone', shared: false });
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
  // sound never blocks: it says where the sound will come from
  const soundOf = async (o) => (await manager(o).mgr.check('w1', 'k1')).items.find((i) => i.id === 'sound');
  assert.deepStrictEqual((await soundOf({ extra: [['a1', fakeAudio()]] })).info, { source: 'phone', shared: true });
  assert.deepStrictEqual((await soundOf({ deviceInfo: async () => ({ canAudio: false }) })).info, { source: 'silent', why: 'sound-old-android' });
  assert.deepStrictEqual((await soundOf({ openAudio: null })).info, { source: 'silent', why: 'sound-unavailable' });
  assert.ok((await soundOf({ deviceInfo: async () => ({ canAudio: false }) })).ok);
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
  const args = spawned[0].args.join(' ');
  assert.ok(args.includes('-f matroska -i pipe:0') && args.includes('-c:v copy') && args.includes('-c:a aac') && args.includes('RMS_level'));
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
  assert.deepStrictEqual(chk.items.map((i) => i.id), ['destination', 'window', 'sound', 'tool', 'server']);
  assert.deepStrictEqual(chk.items.find((i) => i.id === 'sound').info, { source: 'silent', why: 'sound-unavailable' }, 'no way to capture sound here: a silent track');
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
  const silent = parseFloat((/mean_volume: ([-\d.]+) dB/.exec(spawnSyncStderr(['-hide_banner', '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-'])) || [])[1]);
  assert.ok(silent <= -90, `the filled sound track is silent (${silent} dB)`);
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

// ---------------------------------------------------------------- the phone's sound (T08b)

function spawnStub(spawned = []) {
  return (file, args) => {
    const p = new EventEmitter();
    p.writes = [];
    p.stdin = Object.assign(new EventEmitter(), { writable: true, writableLength: 0, write: (b) => p.writes.push(b), end: () => setTimeout(() => p.emit('exit', 0), 5) });
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.kill = () => {};
    spawned.push(p);
    return p;
  };
}

test('sound sources: shares a running capture, opens its own otherwise, hands over when TT Desk starts one', async () => {
  const spawned = [];
  const own = fakeAudio({ id: 'own' });
  let opened = 0;
  const { mgr, sessions, events } = manager({ spawnImpl: spawnStub(spawned), openAudio: async () => (opened++, own) });
  await mgr.check('w1', 'k1');
  await mgr.start('w1', 'k1');
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(opened, 1, 'no capture running -> the stream opens its own');
  assert.strictEqual(own.listenerCount('audio-packet'), 1);
  const w = sessions.get('w1');
  w.emit('video-packet', { config: false, key: true, pts: 5e6, data: annexB(nal(5, 30)) });
  own.emit('audio-packet', { config: false, pts: 5e6 + 20000, data: Buffer.from([0xfc, 1, 2]) });
  assert.strictEqual(mgr.status().sound.source, 'phone');
  // TT Desk turns on "phone sound on this computer": its capture is shared, the stream's own one is stopped
  const pcSound = fakeAudio({ id: 'pc' });
  mgr.audioSessionStarted(pcSound);
  assert.strictEqual(own.stopped, true);
  assert.strictEqual(pcSound.listenerCount('audio-packet'), 1);
  // ...and turned off again: the stream opens its own capture once more
  const own2 = fakeAudio({ id: 'own2' });
  mgr.openAudio = async () => (opened++, own2);
  pcSound.emit('closed', {});
  await new Promise((r) => setImmediate(r));
  assert.strictEqual(opened, 2);
  assert.strictEqual(pcSound.stopped, false, 'TT Desk\'s own capture is never stopped by the stream');
  // the phone cannot capture sound: silent track, with the reason
  own2.emit('audio-disabled', {});
  assert.deepStrictEqual([mgr.status().sound.source, mgr.status().sound.why], ['silent', 'sound-unavailable']);
  mgr.stop();
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(events.length > 0 && !JSON.stringify(events).includes(KEY));
});

test('silence fills the sound track up to the picture when the phone sends none; late phone sound is let in', async () => {
  const spawned = [];
  const { mgr, sessions } = manager({ spawnImpl: spawnStub(spawned), openAudio: null });
  await mgr.check('w1', 'k1');
  await mgr.start('w1', 'k1');
  const w = sessions.get('w1');
  for (let i = 0; i < 31; i++) w.emit('video-packet', { config: false, key: i === 0, pts: 1e6 + i * 33333, data: annexB(nal(i === 0 ? 5 : 1, 30)) });
  await new Promise((r) => setTimeout(r, 250));
  const st = mgr.status();
  assert.deepStrictEqual([st.sound.source, st.sound.why], ['silent', 'sound-unavailable']);
  assert.ok(st.sound.silentMs >= 900 && st.sound.silentMs <= 1000, `filled ${st.sound.silentMs} ms for 1 s of picture`);
  mgr.stop();
});

const hasOpus = hasFfmpeg && /libopus/.test(execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' }));
const e2eSound = hasOpus ? test : test.skip;

function oggPackets(buf) {
  const packets = [];
  let cur = [];
  let i = 0;
  while (i + 27 <= buf.length && buf.toString('latin1', i, i + 4) === 'OggS') {
    const n = buf[i + 26];
    let p = i + 27 + n;
    for (const seg of buf.subarray(i + 27, i + 27 + n)) {
      cur.push(buf.subarray(p, p + seg));
      p += seg;
      if (seg < 255) {
        packets.push(Buffer.concat(cur));
        cur = [];
      }
    }
    i = p;
  }
  return packets.slice(2); // OpusHead, OpusTags
}

e2eSound('end to end with the phone\'s sound: Opus from the phone arrives as AAC, in time with the picture, with a level meter', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 6);
  // the phone's sound: 3 s of silence, then a 1 kHz tone (20 ms Opus packets)
  const ogg = path.join(dir, 'sound.opus');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo:d=3', '-f', 'lavfi', '-i', 'sine=f=1000:r=48000:d=4',
    '-filter_complex', '[1]aformat=channel_layouts=stereo[s];[0][s]concat=n=2:v=0:a=1', '-c:a', 'libopus', '-b:a', '96k', '-frame_duration', '20', '-f', 'opus', ogg]);
  const opus = oggPackets(fs.readFileSync(ogg));
  const port = await freePort();
  const out = path.join(dir, 'received.flv');
  const window = fakeWindow({ lastVideoConfig: config });
  const phoneSound = fakeAudio();
  const events = [];
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window], ['a1', phoneSound]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    emit: (st) => events.push(st),
  });
  const { chk, server } = await checkThenListen(mgr, port, out);
  assert.strictEqual(chk.ok, true, JSON.stringify(chk.items));
  assert.deepStrictEqual(chk.items.find((i) => i.id === 'sound').info, { source: 'phone', shared: true });
  await mgr.start('w1', 'k1');
  // picture and sound on the same device clock: video frame i at 1 s + i/30, sound packet k at 1 s + k*20 ms
  const t0 = Date.now();
  let v = 0;
  let a = 0;
  await new Promise((resolve) => {
    const timer = setInterval(() => {
      const now = Date.now() - t0;
      while (v < frames.length && (v * 1000) / 30 <= now) {
        window.emit('video-packet', { config: false, key: frames[v].key, pts: 1e6 + v * 33333.333, data: frames[v].data });
        v++;
      }
      while (a < opus.length && a * 20 <= now - 80) { // sound arrives 80 ms after the picture, as from a real phone
        phoneSound.emit('audio-packet', { config: false, pts: 1e6 + a * 20000, data: opus[a] });
        a++;
      }
      if (v >= frames.length) {
        clearInterval(timer);
        resolve();
      }
    }, 10);
  });
  const during = events.filter((e) => e.status === 'live');
  mgr.stop();
  for (let i = 0; i < 100 && mgr.status().status !== 'ended'; i++) await new Promise((r) => setTimeout(r, 100));
  await server.exited;
  assert.strictEqual(mgr.status().status, 'ended');
  assert.ok(during.some((e) => e.sound.source === 'phone'), 'status says the sound comes from the phone');
  assert.ok(during.some((e) => e.sound.levelDb !== null && e.sound.levelDb > -40), 'the meter shows the tone');
  assert.ok(during.some((e) => e.sound.levelDb !== null && e.sound.levelDb < -80), 'the meter shows the silence');
  const info = probe(out);
  assert.deepStrictEqual(info.streams.map((x) => x.codec_name).sort(), ['aac', 'h264']);
  // the stream starts at the first keyframe (frame 0 = device time 1 s); the tone starts at device time 4 s
  // -> in the stream the tone must start at 3.0 s (the sound arrived 80 ms after the picture: that must not shift it)
  const res = spawnSyncStderr(['-hide_banner', '-i', out, '-vn', '-af', 'silencedetect=n=-50dB:d=0.3', '-f', 'null', '-']);
  const end = /silence_end: ([\d.]+)/.exec(res);
  assert.ok(end, `no tone found: ${res.slice(-400)}`);
  assert.ok(Math.abs(parseFloat(end[1]) - 3.0) < 0.1, `tone starts at ${end[1]} s in the stream, expected 3.0 s (picture and sound in sync)`);
  const vol = spawnSyncStderr(['-hide_banner', '-ss', '3.5', '-t', '1', '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const mean = parseFloat((/mean_volume: ([-\d.]+) dB/.exec(vol) || [])[1]);
  assert.ok(mean > -40, `the tone is in the stream (${mean} dB)`);
});

function spawnSyncStderr(args) {
  return require('child_process').spawnSync('ffmpeg', args, { encoding: 'utf8' }).stderr || '';
}

// Sound through TT Desk's own session code too: a second fake phone connection speaking scrcpy's audio format
function fakePhoneSound(opus) {
  let n = 0;
  let retried = false;
  const server = net.createServer((sock) => {
    sock.on('error', () => {});
    const idx = n++;
    if (idx === 0 && !retried) {
      retried = true;
      n = 0;
      sock.destroy();
      return;
    }
    const name = Buffer.alloc(64);
    name.write('Fake Phone');
    const head = (flags, pts, len) => {
      const h = Buffer.alloc(12);
      h.writeUInt32BE((flags | Math.floor(pts / 4294967296)) >>> 0, 0);
      h.writeUInt32BE(pts % 4294967296, 4);
      h.writeUInt32BE(len, 8);
      return h;
    };
    const oh = opusHead();
    sock.write(Buffer.concat([Buffer.from([0]), name, Buffer.from('opus', 'latin1'), head(0x40000000, 0, oh.length), oh]));
    let k = 0;
    const timer = setInterval(() => {
      if (k >= opus.length || sock.destroyed) {
        clearInterval(timer);
        return;
      }
      sock.write(Buffer.concat([head(0, 1e6 + k * 20000, opus[k].length), opus[k]]));
      k++;
    }, 20);
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port })));
}

e2eSound('end to end with TT Desk\'s session code, picture and sound: fake phone -> Sessions -> relay -> ffmpeg -> RTMP server', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 5);
  const ogg = path.join(dir, 'tone.opus');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=440:r=48000:d=6', '-ac', '2', '-c:a', 'libopus', '-frame_duration', '20', '-f', 'opus', ogg]);
  const phone = await fakePhone(config, frames);
  const phoneSound = await fakePhoneSound(oggPackets(fs.readFileSync(ogg)));
  process.env.FAKE_LOG = path.join(dir, 'adb.log');
  fs.chmodSync(FAKE_ADB, 0o755);
  const adb = new Adb(() => FAKE_ADB);
  process.env.FAKE_PORT = String(phone.port);
  const v = new Session({ id: 'w1', adb, serial: 'FAKE1', serverPath: __filename, options: { mode: 'app', width: 640, height: 360, dpi: 160, videoCodec: 'h264', keyframeInterval: 2 } });
  await v.start();
  process.env.FAKE_PORT = String(phoneSound.port);
  const a = new Session({ id: 'a1', adb, serial: 'FAKE1', serverPath: __filename, options: { mode: 'audio' } });
  await a.start();
  for (let i = 0; i < 50 && !(v.lastVideoConfig && a.lastAudioConfig); i++) await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(a.lastAudioConfig.toString('latin1', 0, 8), 'OpusHead', 'the sound session keeps the Opus header');
  const port = await freePort();
  const out = path.join(dir, 'received.flv');
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', v], ['a1', a]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
  });
  const { chk, server } = await checkThenListen(mgr, port, out);
  assert.deepStrictEqual(chk.items.find((i) => i.id === 'sound').info, { source: 'phone', shared: true });
  await mgr.start('w1', 'k1');
  await new Promise((r) => setTimeout(r, 3500));
  assert.strictEqual(mgr.status().sound.source, 'phone');
  v.stop('user');
  for (let i = 0; i < 100 && mgr.status().status !== 'ended'; i++) await new Promise((r) => setTimeout(r, 100));
  await server.exited;
  a.stop('user');
  phone.server.close();
  phoneSound.server.close();
  assert.strictEqual(a.closed, true);
  const info = probe(out);
  assert.deepStrictEqual(info.streams.map((x) => x.codec_name).sort(), ['aac', 'h264']);
  const vol = spawnSyncStderr(['-hide_banner', '-ss', '1', '-t', '1', '-i', out, '-vn', '-af', 'volumedetect', '-f', 'null', '-']);
  const mean = parseFloat((/mean_volume: ([-\d.]+) dB/.exec(vol) || [])[1]);
  assert.ok(mean > -40, `the phone's tone is in the stream (${mean} dB)`);
});

// ---------------------------------------------------------------- reconnecting (T08c)

function ffStub(list) {
  return (file, args) => {
    const p = new EventEmitter();
    p.writes = [];
    p.args = args;
    p.stdin = Object.assign(new EventEmitter(), { writable: true, writableLength: 0, write: (b) => p.writes.push(b), end: () => setTimeout(() => p.emit('exit', 0), 5) });
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.kill = () => setTimeout(() => p.emit('exit', null), 1);
    list.push(p);
    return p;
  };
}
const progress = (ff, bytes) => ff.stdout.emit('data', `bitrate=5000.0kbits/s\ntotal_size=${bytes}\nout_time_us=${bytes * 10}\nprogress=continue\n`);
const dropWith = (ff, text, code = 1) => {
  ff.stderr.emit('data', `${text}\n`);
  ff.emit('exit', code);
};
const keyframe = (w, pts) => w.emit('video-packet', { config: false, key: true, pts, data: annexB(nal(5, 30)) });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function liveManager(opts = {}) {
  const ffs = [];
  const m = manager({ spawnImpl: ffStub(ffs), openAudio: null });
  Object.assign(m.mgr, opts);
  await m.mgr.check('w1', 'k1');
  await m.mgr.start('w1', 'k1');
  const w = m.sessions.get('w1');
  keyframe(w, 1e6);
  progress(ffs[0], 4000);
  assert.strictEqual(m.mgr.status().status, 'live');
  return { ...m, ffs, w };
}

test('a dropped connection after going live is retried with growing waits; back on air counts one reconnect', async () => {
  const { mgr, ffs, w, events } = await liveManager({ reconnectDelays: [40, 80, 120] });
  dropWith(ffs[0], `[out#0/flv] Error writing trailer of rtmp://ingest.example.net/app/${KEY}: Broken pipe`);
  let st = mgr.status();
  assert.deepStrictEqual([st.status, st.reconnect.attempt, st.reconnect.of, st.reconnect.reason], ['reconnecting', 1, 3, 'connection-lost']);
  assert.ok(!JSON.stringify(st).includes(KEY) && !mgr.log().join('\n').includes(KEY), 'the key stays out of the status and the details');
  keyframe(w, 2e6); // frames during the gap are not kept
  assert.strictEqual(ffs.length, 1, 'waits before trying again');
  await wait(60);
  assert.strictEqual(ffs.length, 2, 'second connection started');
  assert.deepStrictEqual([...ffs[1].writes[0].subarray(0, 4)], [0x1a, 0x45, 0xdf, 0xa3], 'it starts with a new stream header');
  assert.ok(ffs[1].args.includes('-rw_timeout'), 'a blocked network write ends ffmpeg');
  w.emit('video-packet', { config: false, key: false, pts: 3e6, data: annexB(nal(1, 30)) });
  assert.strictEqual(ffs[1].writes.length, 1, 'waits for a keyframe before sending picture again');
  keyframe(w, 3.1e6);
  progress(ffs[1], 1500);
  st = mgr.status();
  assert.deepStrictEqual([st.status, st.reconnects, st.reconnect], ['live', 1, null]);
  assert.ok(st.offlineMs >= 40, `off air ${st.offlineMs} ms`);
  assert.strictEqual(st.sentBytes, 4000 + 1500, 'bytes counted over both connections');
  assert.ok(events.some((e) => e.status === 'reconnecting'));
  mgr.stop();
  await wait(20);
  assert.strictEqual(mgr.status().status, 'ended');
});

test('when the retries run out the stream fails with the reason and the number of attempts', async () => {
  const { mgr, ffs } = await liveManager({ reconnectDelays: [10, 10] });
  dropWith(ffs[0], 'Connection reset by peer');
  for (let i = 1; i <= 2; i++) {
    await wait(25);
    assert.strictEqual(ffs.length, i + 1);
    dropWith(ffs[i], 'Connection to tcp://ingest.example.net:443 failed: Connection refused');
  }
  const st = mgr.status();
  assert.deepStrictEqual([st.status, st.reason, st.attempts], ['failed', 'server-refused', 2]);
  await wait(30);
  assert.strictEqual(ffs.length, 3, 'no more attempts');
});

test('no retries before the stream was ever live, or when the server rejects the stream', async () => {
  const ffs = [];
  const m = manager({ spawnImpl: ffStub(ffs), openAudio: null });
  m.mgr.reconnectDelays = [10];
  await m.mgr.check('w1', 'k1');
  await m.mgr.start('w1', 'k1');
  dropWith(ffs[0], 'Connection refused');
  assert.deepStrictEqual([m.mgr.status().status, m.mgr.status().reason], ['failed', 'server-refused']);
  const { mgr, ffs: f2 } = await liveManager({ reconnectDelays: [10] });
  dropWith(f2[0], 'Server error: NetStream.Publish.BadName');
  await wait(25);
  assert.deepStrictEqual([mgr.status().status, mgr.status().reason, f2.length], ['failed', 'server-rejected', 1]);
});

test('Stop or closing the window while reconnecting ends the stream at once, with no further attempts', async () => {
  const a = await liveManager({ reconnectDelays: [60] });
  dropWith(a.ffs[0], 'Broken pipe');
  assert.strictEqual(a.mgr.stop(), true);
  assert.strictEqual(a.mgr.status().status, 'ended');
  assert.ok(a.mgr.status().offlineMs >= 0);
  await wait(90);
  assert.strictEqual(a.ffs.length, 1);
  const b = await liveManager({ reconnectDelays: [60] });
  dropWith(b.ffs[0], 'Broken pipe');
  b.w.emit('closed', {});
  assert.deepStrictEqual([b.mgr.status().status, b.mgr.status().reason], ['ended', 'window-closed']);
  await wait(90);
  assert.strictEqual(b.ffs.length, 1);
});

test('a silently dead connection (no bytes leaving) is ended and retried; a server that never answers is given up', async () => {
  const { mgr, ffs } = await liveManager({ reconnectDelays: [20], stallMs: 200 });
  await wait(1300); // the check runs every second
  let st = mgr.status();
  assert.deepStrictEqual([st.status, st.reconnect && st.reconnect.reason], ['reconnecting', 'connection-stalled']);
  await wait(40);
  assert.strictEqual(ffs.length, 2);
  mgr.stop();
  const fresh = [];
  const m = manager({ spawnImpl: ffStub(fresh), openAudio: null });
  m.mgr.connectTimeoutMs = 200;
  await m.mgr.check('w1', 'k1');
  await m.mgr.start('w1', 'k1');
  await wait(1300);
  st = m.mgr.status();
  assert.deepStrictEqual([st.status, st.reason], ['failed', 'server-timeout']);
});

e2e('end to end: the server goes away mid-stream and comes back; the stream reconnects and carries on', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-live-'));
  const { config, frames } = makeH264(dir, 10);
  const port = await freePort();
  const window = fakeWindow({ lastVideoConfig: config });
  const events = [];
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    emit: (st) => events.push(st),
    reconnectDelays: [1500, 1500, 1500],
  });
  const { server: first } = await checkThenListen(mgr, port, path.join(dir, 'first.flv'));
  await mgr.start('w1', 'k1');
  let i = 0;
  const feed = setInterval(() => {
    if (i < frames.length) window.emit('video-packet', { config: false, key: frames[i].key, pts: 1e6 + i * 33333, data: frames[i].data });
    i++;
  }, 33);
  for (let k = 0; k < 60 && mgr.status().status !== 'live'; k++) await wait(100);
  assert.strictEqual(mgr.status().status, 'live');
  await wait(1500);
  first.kill('SIGKILL'); // the server disappears
  for (let k = 0; k < 60 && mgr.status().status !== 'reconnecting'; k++) await wait(100);
  assert.strictEqual(mgr.status().status, 'reconnecting', JSON.stringify(mgr.status()));
  const second = await listen(port, path.join(dir, 'second.flv')); // ... and comes back
  for (let k = 0; k < 100 && !(mgr.status().status === 'live' && mgr.status().reconnects === 1); k++) await wait(100);
  const st = mgr.status();
  assert.deepStrictEqual([st.status, st.reconnects], ['live', 1], JSON.stringify(st) + mgr.log().join('\n'));
  assert.ok(st.offlineMs > 0 && st.offlineMs < 10000, `off air ${st.offlineMs} ms`);
  await wait(2000);
  clearInterval(feed);
  mgr.stop();
  for (let k = 0; k < 100 && mgr.status().status !== 'ended'; k++) await wait(100);
  await second.exited;
  assert.strictEqual(mgr.status().status, 'ended');
  assert.ok(!JSON.stringify(events).includes(KEY) && !mgr.log().join('\n').includes(KEY));
  const info = probe(path.join(dir, 'second.flv'));
  assert.deepStrictEqual(info.streams.map((x) => x.codec_name).sort(), ['aac', 'h264'], 'the server got picture and sound again');
  const firstPacket = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=flags', '-of', 'csv=p=0', '-read_intervals', '%+#1', path.join(dir, 'second.flv')], { encoding: 'utf8' }).trim();
  assert.match(firstPacket, /^K/, 'the reconnected stream starts with a keyframe');
});
