'use strict';
// T09a: text overlay on live streams — encoder choice, overlay picture checks, the relay's re-encode path, the
// "computer too slow" guard and the fall-back to passing the phone's picture through. The end-to-end tests use the
// real ffmpeg (skipped when it is not installed) with a local RTMP server.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const { EventEmitter } = require('events');
const { execFileSync, spawn } = require('child_process');
const { splitNals, nalType } = require('../src/main/h264');
const { LiveManager } = require('../src/main/live');
const { findFfmpeg } = require('../src/main/ffmpeg');
const E = require('../src/main/encoder');
const O = require('../src/main/overlay');
const { checkSettingsPatch } = require('../src/main/settings-policy');

const KEY = 'live_777_TopSecretStreamKey';
const nal = (type, len = 6) => Buffer.concat([Buffer.from([type | 0x60]), Buffer.alloc(len - 1, 0x11)]);
const annexB = (...nals) => Buffer.concat(nals.flatMap((n) => [Buffer.from([0, 0, 0, 1]), n]));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// a real 1x1 PNG (transparent), and a bigger one made with a header only
const PNG_1 = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
const pngOfSize = (w, h) => {
  const b = Buffer.from(PNG_1);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return b;
};

test('encoder: bitrate from the picture size, constant bitrate, a keyframe every 2 seconds', () => {
  assert.deepStrictEqual([E.targetKbps(854, 480), E.targetKbps(1280, 720), E.targetKbps(720, 1280), E.targetKbps(1920, 1080), E.targetKbps(2560, 1440), E.targetKbps(0, 0)], [2500, 4000, 4000, 6000, 6000, 6000]);
  for (const name of Object.keys(E.PROFILES)) {
    const a = E.encoderArgs(name, 4000);
    assert.strictEqual(a[a.indexOf('-c:v') + 1], name);
    assert.strictEqual(a[a.indexOf('-b:v') + 1], '4000k', name);
    assert.strictEqual(a[a.indexOf('-maxrate') + 1], '4000k', name);
    assert.strictEqual(a[a.indexOf('-force_key_frames') + 1], 'expr:gte(t,n_forced*2)', name);
    assert.strictEqual(a[a.indexOf('-pix_fmt') + 1], 'yuv420p', name);
  }
  assert.throws(() => E.encoderArgs('made_up', 1000), /unknown-encoder/);
  const listed = E.parseEncoders(' V....D libx264              libx264 H.264\n V....D h264_nvenc           NVIDIA NVENC\n A....D aac   AAC\n V....D libx265  x265\n');
  assert.deepStrictEqual([...listed].sort(), ['h264_nvenc', 'libx264']);
  assert.ok(E.hasOverlayFilter(' TSC overlay           VV->V      Overlay a video source on top of the input.'));
  assert.ok(!E.hasOverlayFilter(' TSC overlay_cuda      VV->V      Overlay one video on top of another using CUDA'));
  assert.deepStrictEqual(E.ORDER.darwin, ['h264_videotoolbox', 'libx264']);
  assert.strictEqual(E.ORDER.win32.at(-1), 'libx264');
});

test('encoder choice: a listed hardware encoder that fails its test encode is skipped; no overlay filter, no encoder', async () => {
  E.clearEncoderCache();
  const calls = [];
  const runImpl = async (file, args) => {
    calls.push(args.join(' '));
    if (args.includes('-encoders')) return { ok: true, out: ' V....D libx264  x\n V....D h264_nvenc  y\n V....D h264_videotoolbox  z\n' };
    if (args.includes('-filters')) return { ok: true, out: ' TSC overlay           VV->V      Overlay' };
    return { ok: !args.includes('h264_nvenc'), out: '' };
  };
  const tool = { path: '/x/ffmpeg', version: '7.1' };
  const win = await E.pickEncoder(tool, { platform: 'win32', runImpl });
  assert.deepStrictEqual(win, { ok: true, name: 'libx264', tried: [{ name: 'h264_nvenc', ok: false }, { name: 'libx264', ok: true }] });
  const n = calls.length;
  assert.deepStrictEqual(await E.pickEncoder(tool, { platform: 'win32', runImpl }), win, 'remembered');
  assert.strictEqual(calls.length, n, 'no second test encode');
  const mac = await E.pickEncoder(tool, { platform: 'darwin', runImpl });
  assert.deepStrictEqual([mac.name, mac.tried.length], ['h264_videotoolbox', 1]);
  E.clearEncoderCache();
  const noFilter = await E.pickEncoder(tool, { platform: 'linux', runImpl: async (f, a) => (a.includes('-filters') ? { ok: true, out: '' } : runImpl(f, a)) });
  assert.deepStrictEqual(noFilter, { ok: false, why: 'overlay-no-filter', tried: [] });
  E.clearEncoderCache();
  const none = await E.pickEncoder(tool, { platform: 'linux', runImpl: async (f, a) => (a.includes('-encoders') ? { ok: true, out: ' A....D aac x\n' } : runImpl(f, a)) });
  assert.deepStrictEqual(none, { ok: false, why: 'overlay-no-encoder', tried: [] });
  assert.deepStrictEqual(await E.pickEncoder(null), { ok: false, why: 'overlay-no-encoder', tried: [] });
  E.clearEncoderCache();
});

test('overlay picture: only a real PNG within the limits; fixed positions; a private file removed afterwards', () => {
  assert.deepStrictEqual(O.checkPng(PNG_1).ok && [O.checkPng(PNG_1).width, O.checkPng(PNG_1).height], [1, 1]);
  assert.strictEqual(O.checkPng(new Uint8Array(PNG_1)).ok, true, 'bytes from the window (Uint8Array)');
  assert.strictEqual(O.checkPng(Buffer.from('GIF89a........................................')).why, 'overlay-bad-image');
  assert.strictEqual(O.checkPng(pngOfSize(5000, 10)).why, 'overlay-bad-image');
  assert.strictEqual(O.checkPng(pngOfSize(0, 10)).why, 'overlay-bad-image');
  assert.strictEqual(O.checkPng(Buffer.concat([PNG_1, Buffer.alloc(O.MAX_BYTES)])).why, 'overlay-too-big');
  assert.strictEqual(O.checkPng('not bytes').why, 'overlay-bad-image');
  const f = O.overlayFilter('bottom-right', 1920, 1080);
  assert.strictEqual(f, '[0:v][1:v]overlay=x=main_w-overlay_w-32:y=main_h-overlay_h-32:eof_action=repeat:format=auto,format=yuv420p[v]');
  assert.match(O.overlayFilter('top-center', 1280, 720), /x=\(main_w-overlay_w\)\/2:y=22:/);
  // anything else becomes top-left: nothing from the window reaches the filter text
  assert.strictEqual(O.overlayFilter("x';rm -rf /", 1280, 720), O.overlayFilter('top-left', 1280, 720));
  assert.match(O.overlayFilter('top-left', 0, 0), /x=16:y=16:/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ov-'));
  const file = O.writeOverlayFile(PNG_1, 'live-9/../x', dir);
  assert.strictEqual(path.dirname(file), dir);
  assert.match(path.basename(file), /^tt-desk-overlay-live-9x-\d+\.png$/);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  O.removeOverlayFile(file);
  assert.ok(!fs.existsSync(file));
  O.removeOverlayFile(file); // twice is fine
});

test('settings: the overlay setting is checked like every other setting', () => {
  const ok = { enabled: true, text: 'TT Desk ❤ قناتي', position: 'bottom-right', size: 'l' };
  assert.deepStrictEqual(checkSettingsPatch({ liveOverlay: ok }).accepted, { liveOverlay: ok });
  for (const bad of [{ ...ok, position: 'middle' }, { ...ok, size: 'xl' }, { ...ok, text: 'x'.repeat(61) }, { ...ok, text: 'a\nb' }, { ...ok, enabled: 'yes' }, { ...ok, extra: 1 }, 'text', null]) {
    assert.deepStrictEqual(checkSettingsPatch({ liveOverlay: bad }).accepted, {}, JSON.stringify(bad));
  }
});

// ---------------------------------------------------------------- the relay with a stand-in ffmpeg

function ffStub(list, onSpawn = () => {}) {
  return (file, args) => {
    const p = new EventEmitter();
    p.writes = [];
    p.args = args;
    p.stdin = Object.assign(new EventEmitter(), { writable: true, writableLength: 0, write: (b) => p.writes.push(b), end: () => setTimeout(() => p.emit('exit', 0), 5) });
    p.stdout = new EventEmitter();
    p.stderr = new EventEmitter();
    p.kill = () => setTimeout(() => p.emit('exit', null), 1);
    list.push(p);
    onSpawn(p);
    return p;
  };
}

function fakeWindow() {
  const s = new EventEmitter();
  Object.assign(s, { closed: false, serial: 'S1', videoSize: { width: 1280, height: 720 }, videoCodecName: 'h264', options: { keyframeInterval: 2, bitRate: 8e6 }, lastVideoConfig: annexB(Buffer.from([0x67, 0x64, 0, 0x28]), Buffer.from([0x68, 0xee])) });
  return s;
}

function relay(opts = {}) {
  const ffs = [];
  const events = [];
  const window = fakeWindow();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ov-'));
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'youtube', server: 'rtmp://ingest.example.net/live2', key: KEY }) },
    tool: async () => ({ ok: true, rtmp: true, rtmps: true, version: '7.1', path: '/x/ffmpeg' }),
    emit: (st) => events.push(st),
    reachImpl: async () => ({ ok: true, host: 'ingest.example.net', port: 1935 }),
    spawnImpl: ffStub(ffs),
    pickEncoder: async () => ({ ok: true, name: 'libx264' }),
    overlayDir: dir,
    ...opts,
  });
  return { mgr, ffs, events, window, dir };
}
const keyframe = (w, pts) => w.emit('video-packet', { config: false, key: true, pts, data: annexB(nal(5, 30)) });
const frame = (w, pts) => w.emit('video-packet', { config: false, key: false, pts, data: annexB(nal(1, 30)) });
const progress = (ff, bytes, outUs) => ff.stdout.emit('data', `frame=10\nbitrate=4000.0kbits/s\ntotal_size=${bytes}\nout_time_us=${outUs}\nprogress=continue\n`);
const OV = { overlay: { png: PNG_1, position: 'bottom-right' } };
const arg = (ff, name) => ff.args[ff.args.indexOf(name) + 1];

test('pre-flight: the overlay is an extra item that never blocks going live', async () => {
  const { mgr } = relay();
  const plain = await mgr.check('w1', 'k1');
  assert.deepStrictEqual(plain.items.map((i) => i.id), ['destination', 'window', 'sound', 'tool', 'server'], 'no overlay asked: same check as before');
  const r = await mgr.check('w1', 'k1', OV);
  assert.strictEqual(r.ok, true);
  assert.deepStrictEqual(r.items.map((i) => i.id), ['destination', 'window', 'sound', 'tool', 'overlay', 'server']);
  assert.deepStrictEqual(r.items.find((i) => i.id === 'overlay').info, { use: true, encoder: 'libx264', kbps: 4000, position: 'bottom-right' });
  const noEnc = relay({ pickEncoder: async () => ({ ok: false, why: 'overlay-no-encoder' }) });
  const r2 = await noEnc.mgr.check('w1', 'k1', OV);
  assert.strictEqual(r2.ok, true, 'no encoder: still allowed, without the overlay');
  assert.deepStrictEqual(r2.items.find((i) => i.id === 'overlay').info, { use: false, why: 'overlay-no-encoder' });
  const bad = await mgr.check('w1', 'k1', { overlay: { png: Buffer.from('nope'), position: 'top-left' } });
  assert.deepStrictEqual([bad.ok, bad.items.find((i) => i.id === 'overlay').info], [true, { use: false, why: 'overlay-bad-image' }]);
});

test('with an overlay the picture is drawn on and re-encoded; the picture file is private and removed at the end', async () => {
  const { mgr, ffs, events, window, dir } = relay();
  await mgr.check('w1', 'k1', OV);
  await mgr.start('w1', 'k1', OV);
  const ff = ffs[0];
  const pic = ff.args[ff.args.indexOf('pipe:0') + 2];
  assert.strictEqual(ff.args[ff.args.indexOf('pipe:0') + 1], '-i');
  assert.strictEqual(path.dirname(pic), dir);
  assert.ok(fs.readFileSync(pic).equals(PNG_1), 'the window\'s picture, unchanged');
  assert.strictEqual(arg(ff, '-filter_complex'), O.overlayFilter('bottom-right', 1280, 720));
  assert.deepStrictEqual([arg(ff, '-c:v'), arg(ff, '-b:v'), arg(ff, '-force_key_frames')], ['libx264', '4000k', 'expr:gte(t,n_forced*2)']);
  assert.ok(ff.args.includes('[v]') && !ff.args.includes('copy'), 'not passed through');
  assert.deepStrictEqual(ff.args.slice(ff.args.indexOf('-map'), ff.args.indexOf('-map') + 4), ['-map', '[v]', '-map', '0:a:0']);
  keyframe(window, 1e6);
  progress(ff, 4000, 100000);
  const st = mgr.status();
  assert.strictEqual(st.status, 'live');
  assert.deepStrictEqual(st.overlay, { active: true, encoder: 'libx264', kbps: 4000, position: 'bottom-right', off: null, lagMs: 0 });
  assert.ok(!JSON.stringify(events).includes(pic) && !JSON.stringify(events).includes(KEY), 'no file path or key in what the window gets');
  mgr.stop();
  await wait(30);
  assert.strictEqual(mgr.status().status, 'ended');
  assert.ok(!fs.existsSync(pic), 'the overlay file is deleted when the stream ends');
});

test('without an overlay, or when the check found no encoder, the phone\'s picture is passed through', async () => {
  const a = relay();
  await a.mgr.check('w1', 'k1');
  await a.mgr.start('w1', 'k1', OV); // overlay sent at start but not checked: not used
  assert.deepStrictEqual([arg(a.ffs[0], '-c:v'), a.ffs[0].args.includes('-filter_complex')], ['copy', false]);
  assert.deepStrictEqual(a.mgr.status().overlay, { active: false, encoder: null, kbps: null, position: null, off: 'check-needed', lagMs: 0 });
  a.mgr.stop();
  const b = relay({ pickEncoder: async () => ({ ok: false, why: 'overlay-no-filter' }) });
  await b.mgr.check('w1', 'k1', OV);
  await b.mgr.start('w1', 'k1', OV);
  assert.deepStrictEqual([arg(b.ffs[0], '-c:v'), b.mgr.status().overlay.off], ['copy', 'overlay-no-filter']);
  assert.deepStrictEqual(fs.readdirSync(b.dir), [], 'no picture file written');
  b.mgr.stop();
  const c = relay();
  await c.mgr.check('w1', 'k1');
  await c.mgr.start('w1', 'k1');
  assert.strictEqual(c.mgr.status().overlay, null);
  c.mgr.stop();
});

test('a computer that cannot keep up: after the set time the overlay is turned off and the stream goes on without it', async () => {
  const { mgr, ffs, window, dir } = relay({ overlayLagMs: 3000, overlaySlowMs: 1500 });
  await mgr.check('w1', 'k1', OV);
  await mgr.start('w1', 'k1', OV);
  keyframe(window, 1e6);
  progress(ffs[0], 4000, 100000);
  assert.strictEqual(mgr.status().status, 'live');
  // the phone has sent 10 s of picture, the encoder has only got through 2 s
  for (let i = 1; i <= 300; i++) frame(window, 1e6 + i * 33333);
  progress(ffs[0], 9000, 2000000);
  assert.ok(mgr.status().overlay.lagMs > 7000, `lag ${mgr.status().overlay.lagMs}`);
  // a short spike is forgiven: catching up again resets the clock
  progress(ffs[0], 9500, 9900000);
  assert.ok(mgr.status().overlay.lagMs < 3000);
  await wait(1200);
  assert.strictEqual(ffs.length, 1, 'not turned off for a moment of lag');
  progress(ffs[0], 9900, 3000000);
  for (let k = 0; k < 40 && ffs.length < 2; k++) await wait(100);
  assert.strictEqual(ffs.length, 2, 'a new ffmpeg was started');
  const st = mgr.status();
  assert.deepStrictEqual([st.status, st.overlay.active, st.overlay.off, st.reconnect.reason], ['reconnecting', false, 'overlay-too-slow', 'overlay-off']);
  assert.deepStrictEqual([arg(ffs[1], '-c:v'), ffs[1].args.includes('-filter_complex')], ['copy', false], 'phone picture passed through again');
  assert.deepStrictEqual(fs.readdirSync(dir), [], 'overlay file deleted at once');
  keyframe(window, 20e6);
  progress(ffs[1], 3000, 100000);
  const back = mgr.status();
  assert.deepStrictEqual([back.status, back.reconnects, back.overlay.off], ['live', 1, 'overlay-too-slow']);
  mgr.stop();
});

test('frames dropped because the encoder\'s queue is full also count as "cannot keep up"', async () => {
  const { mgr, ffs, window } = relay({ overlaySlowMs: 1000 });
  await mgr.check('w1', 'k1', OV);
  await mgr.start('w1', 'k1', OV);
  keyframe(window, 1e6);
  progress(ffs[0], 4000, 100000);
  ffs[0].stdin.writableLength = 64 * 1024 * 1024;
  frame(window, 1.1e6);
  assert.ok(mgr.status().droppedFrames >= 1);
  for (let k = 0; k < 40 && ffs.length < 2; k++) await wait(100);
  assert.deepStrictEqual([ffs.length, mgr.status().overlay.off], [2, 'overlay-too-slow']);
  mgr.stop();
});

test('re-encoding that fails to start goes on without the overlay; a network failure is not mistaken for it', async () => {
  const a = relay();
  await a.mgr.check('w1', 'k1', OV);
  await a.mgr.start('w1', 'k1', OV);
  a.ffs[0].stderr.emit('data', '[h264_nvenc @ 0x1] No capable devices found\nError initializing output stream 0:0 -- Error while opening encoder\n');
  a.ffs[0].emit('exit', 1);
  for (let k = 0; k < 20 && a.ffs.length < 2; k++) await wait(20);
  const st = a.mgr.status();
  assert.deepStrictEqual([a.ffs.length, st.status, st.overlay.off, st.reconnect], [2, 'connecting', 'overlay-failed', null]);
  assert.strictEqual(arg(a.ffs[1], '-c:v'), 'copy');
  keyframe(a.window, 1e6);
  progress(a.ffs[1], 4000, 100000);
  assert.deepStrictEqual([a.mgr.status().status, a.mgr.status().reconnects], ['live', 0]);
  a.mgr.stop();
  const b = relay();
  await b.mgr.check('w1', 'k1', OV);
  await b.mgr.start('w1', 'k1', OV);
  b.ffs[0].stderr.emit('data', 'Connection refused\n');
  b.ffs[0].emit('exit', 1);
  await wait(50);
  assert.deepStrictEqual([b.ffs.length, b.mgr.status().status, b.mgr.status().reason, b.mgr.status().overlay.active], [1, 'failed', 'server-refused', true]);
  assert.deepStrictEqual(fs.readdirSync(b.dir), [], 'file removed when the stream fails');
});

// ---------------------------------------------------------------- end to end with the real ffmpeg

const hasFfmpeg = (() => {
  try {
    return /libx264/.test(execFileSync('ffmpeg', ['-hide_banner', '-encoders'], { encoding: 'utf8' })) && /\soverlay\s/.test(execFileSync('ffmpeg', ['-hide_banner', '-filters'], { encoding: 'utf8' }));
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

// A phone-like H.264 stream of a plain blue picture (so the overlay is easy to find in what the server receives)
function makeBlue(dir, seconds) {
  const file = path.join(dir, 'blue.h264');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2050c0:size=640x360:rate=30', '-t', String(seconds),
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
  p.exited = new Promise((r) => p.on('exit', r));
  return new Promise((resolve) => setTimeout(() => resolve(p), 600));
}

async function checkThenListen(mgr, port, out, opts) {
  const standIn = net.createServer((s) => s.destroy());
  await new Promise((r) => standIn.listen(port, '127.0.0.1', r));
  const chk = await mgr.check('w1', 'k1', opts);
  await new Promise((r) => standIn.close(r));
  return { chk, server: await listen(port, out) };
}

// The average colour of a box of the frame at time t (RGB 0..255)
function boxColour(file, t, x, y, w, h) {
  const raw = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `crop=${w}:${h}:${x}:${y},scale=1:1:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return [...raw.subarray(0, 3)];
}
const keyTimes = (file) => execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', file], { encoding: 'utf8' })
  .trim().split('\n').filter((l) => /K/.test(l.split(',')[1] || '')).map((l) => parseFloat(l.split(',')[0]));
const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,width,height', '-of', 'json', file], { encoding: 'utf8' }));

function feeder(window, frames, from = 0) {
  let i = from;
  const timer = setInterval(() => {
    if (i < frames.length) window.emit('video-packet', { config: false, key: frames[i].key, pts: 1e6 + i * 33333, data: frames[i].data });
    i++;
  }, 33);
  return () => clearInterval(timer);
}

e2e('end to end: the overlay is drawn on the stream the server receives, re-encoded with a keyframe every 2 seconds', { timeout: 90000 }, async () => {
  E.clearEncoderCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ov-e2e-'));
  const { config, frames } = makeBlue(dir, 8);
  // the overlay picture: a white 160x48 box, as the window would send it
  const pngFile = path.join(dir, 'overlay.png');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=160x48', '-frames:v', '1', '-pix_fmt', 'rgba', pngFile]);
  const opts = { overlay: { png: fs.readFileSync(pngFile), position: 'bottom-right' } };
  const port = await freePort();
  const out = path.join(dir, 'received.flv');
  const window = Object.assign(new EventEmitter(), { closed: false, serial: 'S1', videoSize: { width: 640, height: 360 }, videoCodecName: 'h264', options: { keyframeInterval: 2 }, lastVideoConfig: config });
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    overlayDir: dir,
  });
  const { chk, server } = await checkThenListen(mgr, port, out, opts);
  const ovItem = chk.items.find((i) => i.id === 'overlay');
  assert.strictEqual(chk.ok, true, JSON.stringify(chk.items));
  assert.deepStrictEqual([ovItem.info.use, ovItem.info.encoder, ovItem.info.kbps], [true, 'libx264', 2500], JSON.stringify(ovItem));
  await mgr.start('w1', 'k1', opts);
  const stopFeed = feeder(window, frames);
  for (let k = 0; k < 80 && mgr.status().status !== 'live'; k++) await wait(100);
  assert.strictEqual(mgr.status().status, 'live', mgr.log().join('\n'));
  await wait(6000);
  stopFeed();
  const live = mgr.status();
  assert.deepStrictEqual([live.overlay.active, live.overlay.off], [true, null], 'this computer kept up');
  mgr.stop();
  for (let k = 0; k < 100 && mgr.status().status !== 'ended'; k++) await wait(100);
  await server.exited;
  assert.strictEqual(mgr.status().status, 'ended');
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.startsWith('tt-desk-overlay')), [], 'overlay file removed');
  const info = probe(out);
  assert.deepStrictEqual(info.streams.map((s) => s.codec_name).sort(), ['aac', 'h264']);
  const v = info.streams.find((s) => s.codec_name === 'h264');
  assert.deepStrictEqual([v.width, v.height], [640, 360], 'same picture size');
  // margin: 3% of 360 = 11 px; the box is 160x48 in the bottom-right corner
  const inBox = boxColour(out, 2, 640 - 11 - 150, 360 - 11 - 40, 140, 30);
  const outside = boxColour(out, 2, 20, 20, 100, 60);
  assert.ok(inBox.every((c) => c > 220), `overlay is white in the corner: ${inBox}`);
  assert.ok(outside[2] > 150 && outside[0] < 80, `the game stays blue elsewhere: ${outside}`);
  const keys = keyTimes(out);
  const gaps = keys.slice(1).map((k, i) => k - keys[i]);
  assert.ok(keys.length >= 3 && gaps.every((g) => g > 1.8 && g < 2.2), `keyframes every 2 s: ${keys}`);
});

e2e('end to end: a computer that falls behind gets the overlay turned off; the stream reconnects with the phone\'s picture', { timeout: 90000 }, async () => {
  E.clearEncoderCache();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-ov-e2e-'));
  const { config, frames } = makeBlue(dir, 14);
  const pngFile = path.join(dir, 'overlay.png');
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=white:s=160x48', '-frames:v', '1', '-pix_fmt', 'rgba', pngFile]);
  const opts = { overlay: { png: fs.readFileSync(pngFile), position: 'top-left' } };
  const port = await freePort();
  const window = Object.assign(new EventEmitter(), { closed: false, serial: 'S1', videoSize: { width: 640, height: 360 }, videoCodecName: 'h264', options: { keyframeInterval: 2 }, lastVideoConfig: config });
  const mgr = new LiveManager({
    sessions: () => new Map([['w1', window]]),
    streamKeys: { secret: async () => ({ platform: 'custom', server: `rtmp://127.0.0.1:${port}/live`, key: KEY }) },
    tool: () => findFfmpeg(),
    overlayDir: dir,
    // pretend the computer is always behind (any lag counts), so the guard acts after 2 s on air
    overlayLagMs: -1,
    overlaySlowMs: 2000,
    reconnectDelays: [1000, 1000, 1000],
  });
  const { server: first } = await checkThenListen(mgr, port, path.join(dir, 'first.flv'), opts);
  await mgr.start('w1', 'k1', opts);
  const stopFeed = feeder(window, frames);
  for (let k = 0; k < 80 && mgr.status().status !== 'live'; k++) await wait(100);
  assert.strictEqual(mgr.status().status, 'live');
  await first.exited; // the switch ends the first connection; this one-shot server then exits ...
  const second = await listen(port, path.join(dir, 'second.flv')); // ... so a new one takes the next connection
  for (let k = 0; k < 120 && !(mgr.status().status === 'live' && mgr.status().reconnects === 1); k++) await wait(100);
  const st = mgr.status();
  assert.deepStrictEqual([st.status, st.reconnects, st.overlay.active, st.overlay.off], ['live', 1, false, 'overlay-too-slow'], JSON.stringify(st) + mgr.log().join('\n'));
  await wait(2500);
  stopFeed();
  mgr.stop();
  for (let k = 0; k < 100 && mgr.status().status !== 'ended'; k++) await wait(100);
  await second.exited;
  assert.deepStrictEqual(fs.readdirSync(dir).filter((f) => f.startsWith('tt-desk-overlay')), []);
  const firstCorner = boxColour(path.join(dir, 'first.flv'), 0.5, 15, 15, 120, 30);
  assert.ok(firstCorner.every((c) => c > 220), `first connection had the overlay: ${firstCorner}`);
  const second0 = path.join(dir, 'second.flv');
  assert.deepStrictEqual(probe(second0).streams.map((s) => s.codec_name).sort(), ['aac', 'h264']);
  const corner = boxColour(second0, 0.5, 15, 15, 120, 30);
  assert.ok(corner[2] > 150 && corner[0] < 80, `after the switch the corner is the phone's blue again: ${corner}`);
});
