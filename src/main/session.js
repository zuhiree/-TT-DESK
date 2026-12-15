'use strict';
// A scrcpy-server session (protocol of scrcpy 5.0.1), implemented in Node.
// Video/audio packets are forwarded to the renderer, which decodes them with WebCodecs.
const net = require('net');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { SCRCPY_VERSION } = require('./tools');

const SERVER_CLASS = 'com.genymobile.scrcpy.Server';

class StreamReader {
  constructor(socket) {
    this.socket = socket;
    this.chunks = [];
    this.length = 0;
    this.waiter = null;
    this.ended = false;
    this.error = null;
    socket.on('data', (d) => {
      this.chunks.push(d);
      this.length += d.length;
      this.wake();
    });
    socket.on('end', () => {
      this.ended = true;
      this.wake();
    });
    socket.on('close', () => {
      this.ended = true;
      this.wake();
    });
    socket.on('error', (e) => {
      this.error = e;
      this.ended = true;
      this.wake();
    });
  }

  wake() {
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w();
    }
  }

  async read(n) {
    while (this.length < n) {
      if (this.ended) throw this.error || new Error('stream ended');
      await new Promise((r) => {
        this.waiter = r;
      });
    }
    let buf;
    if (this.chunks[0].length >= n) {
      const first = this.chunks[0];
      buf = first.subarray(0, n);
      if (first.length === n) this.chunks.shift();
      else this.chunks[0] = first.subarray(n);
    } else {
      const all = Buffer.concat(this.chunks);
      buf = all.subarray(0, n);
      this.chunks = all.length > n ? [all.subarray(n)] : [];
    }
    this.length -= n;
    return Buffer.from(buf); // copy, so the payload outlives the socket buffers
  }
}

function connectOnce(port) {
  return new Promise((resolve, reject) => {
    const s = net.connect({ host: '127.0.0.1', port });
    s.setNoDelay(true);
    s.once('connect', () => resolve(s));
    s.once('error', reject);
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function buildServerParams(o, scid) {
  const p = [`scid=${scid}`, 'log_level=info', 'tunnel_forward=true'];
  if (o.mode === 'audio') {
    p.push('video=false', 'control=false', 'audio=true', 'audio_codec=opus');
    if (o.audioDup) p.push('audio_dup=true');
    return p;
  }
  p.push('audio=false');
  p.push(`video_codec=${o.videoCodec === 'h265' ? 'h265' : 'h264'}`);
  if (o.bitRate) p.push(`video_bit_rate=${Math.round(o.bitRate)}`);
  if (o.maxFps) p.push(`max_fps=${Math.round(o.maxFps)}`);
  if (o.maxSize) p.push(`max_size=${Math.round(o.maxSize)}`);
  if (o.stayAwake) p.push('stay_awake=true');
  // TT Live Studio (T08a): game windows ask the encoder for a keyframe every N seconds (scrcpy's default is 10;
  // live platforms want 2, at most 4). scrcpy applies codec options after its defaults.
  if (Number.isInteger(o.keyframeInterval) && o.keyframeInterval > 0 && o.keyframeInterval <= 10) p.push(`video_codec_options=i-frame-interval=${o.keyframeInterval}`);
  if (o.mode === 'app' || o.mode === 'blank') {
    const w = Math.max(200, Math.round(o.width || 1080) & ~1);
    const h = Math.max(200, Math.round(o.height || 1920) & ~1);
    p.push(`new_display=${w}x${h}/${Math.round(o.dpi || 240)}`);
    if (o.flex) p.push('flex_display=true');
    if (o.imePolicy && ['local', 'fallback', 'hide'].includes(o.imePolicy)) p.push(`display_ime_policy=${o.imePolicy}`);
    if (o.keepAppsOnClose) p.push('vd_destroy_content=false');
    if (o.keepActive) p.push('keep_active=true');
  } else if (o.keepActive) {
    p.push('keep_active=true');
  }
  return p;
}

class Session extends EventEmitter {
  constructor({ id, adb, serial, serverPath, options }) {
    super();
    this.id = id;
    this.adb = adb;
    this.serial = serial;
    this.serverPath = serverPath;
    this.options = options;
    this.scid = (Math.floor(Math.random() * 0x7fffffff) >>> 0).toString(16).padStart(8, '0');
    this.remotePath = `/data/local/tmp/ttdesk-${this.scid}.jar`;
    this.sockets = {};
    this.proc = null;
    this.port = null;
    this.closed = false;
    this.lastError = '';
    this.displayId = null;
    this.deviceName = '';
  }

  async start() {
    const { adb, serial } = this;
    const push = await adb.run(['push', this.serverPath, this.remotePath], { serial, timeout: 30000 });
    if (push.code !== 0) throw new Error(`push failed: ${(push.stderr || push.stdout).trim()}`);

    const fwd = await adb.run(['forward', 'tcp:0', `localabstract:scrcpy_${this.scid}`], { serial, timeout: 10000 });
    this.port = parseInt(String(fwd.stdout).trim(), 10);
    if (!this.port) throw new Error(`adb forward failed: ${(fwd.stderr || fwd.stdout).trim()}`);

    const params = buildServerParams(this.options, this.scid);
    const cmd = `CLASSPATH=${this.remotePath} app_process / ${SERVER_CLASS} ${SCRCPY_VERSION} ${params.join(' ')}`;
    this.proc = spawn(adb.path, ['-s', serial, 'shell', cmd], { windowsHide: true });
    let procExited = false;
    const onLine = (line) => {
      if (!line.trim()) return;
      this.emit('log', line);
      const m = line.match(/New display: (\d+)x(\d+)\/(\d+) \(id=(\d+)\)/);
      if (m) {
        this.displayId = parseInt(m[4], 10);
        this.emit('display', { id: this.displayId, width: +m[1], height: +m[2], dpi: +m[3] });
      }
      if (/ERROR:|Exception|not supported/i.test(line)) this.lastError = line.replace(/^\[server\]\s*/, '').trim();
    };
    const lineSplitter = () => {
      let rest = '';
      return (d) => {
        rest += d.toString('utf8');
        const lines = rest.split(/\r?\n/);
        rest = lines.pop();
        lines.forEach(onLine);
      };
    };
    this.proc.stdout.on('data', lineSplitter());
    this.proc.stderr.on('data', lineSplitter());
    this.proc.on('close', () => {
      procExited = true;
      if (!this.closed) this.stop('server-exit');
    });

    const want = [];
    if (this.options.mode !== 'audio') want.push('video');
    if (this.options.mode === 'audio') want.push('audio');
    if (this.options.mode !== 'audio') want.push('control');

    // First socket: retry until the server listens (forward tunnel accepts even if nobody listens on the device)
    let first = null;
    let firstReader = null;
    for (let attempt = 0; attempt < 100 && !first; attempt++) {
      if (procExited || this.closed) break;
      try {
        const s = await connectOnce(this.port);
        const reader = new StreamReader(s);
        try {
          await reader.read(1); // dummy byte
          first = s;
          firstReader = reader;
        } catch {
          s.destroy();
          await sleep(100);
        }
      } catch {
        await sleep(100);
      }
    }
    if (!first) {
      await sleep(200);
      const reason = this.lastError || 'could not connect to the device server';
      this.stop('connect-failed');
      throw new Error(reason);
    }
    this.sockets[want[0]] = { socket: first, reader: firstReader };
    for (const name of want.slice(1)) {
      const s = await connectOnce(this.port);
      if (name === 'control') {
        // Read directly (device messages: clipboard, ...); attach the listener right away so nothing is lost
        s.on('data', (d) => this.emit('control-data', d));
        s.on('close', () => this.stop('control-closed'));
        s.on('error', () => {});
        this.sockets[name] = { socket: s, reader: null };
      } else {
        this.sockets[name] = { socket: s, reader: new StreamReader(s) };
      }
    }
    adb.run(['forward', '--remove', `tcp:${this.port}`], { serial, timeout: 5000 }).catch(() => {});

    const meta = await firstReader.read(64);
    const zero = meta.indexOf(0);
    this.deviceName = meta.subarray(0, zero >= 0 ? zero : 64).toString('utf8');
    this.emit('ready', { deviceName: this.deviceName });

    if (this.sockets.video) this.videoLoop(this.sockets.video.reader).catch((e) => this.stop(e.message));
    if (this.sockets.audio) this.audioLoop(this.sockets.audio.reader).catch((e) => this.stop(e.message));
    return { deviceName: this.deviceName };
  }

  async videoLoop(r) {
    const codec = (await r.read(4)).readUInt32BE(0);
    if (codec === 0 || codec === 1) throw new Error(codec === 0 ? 'video disabled by device' : 'video configuration error');
    this.videoCodecName = Buffer.from([codec >>> 24, (codec >> 16) & 255, (codec >> 8) & 255, codec & 255]).toString('latin1').replace(/\0/g, '');
    this.emit('video-codec', { codec: this.videoCodecName });
    for (;;) {
      const h = await r.read(12);
      if (h[0] & 0x80) {
        this.videoSize = { width: h.readUInt32BE(4), height: h.readUInt32BE(8) };
        this.emit('video-session', { ...this.videoSize, clientResized: (h[3] & 1) === 1 });
        continue;
      }
      const hi = h.readUInt32BE(0);
      const lo = h.readUInt32BE(4);
      const config = (hi & 0x40000000) !== 0;
      const key = (hi & 0x20000000) !== 0;
      const pts = (hi & 0x1fffffff) * 4294967296 + lo;
      const len = h.readUInt32BE(8);
      const data = await r.read(len);
      if (config) this.lastVideoConfig = data; // TT Live Studio (T08a) starts a stream from the latest SPS/PPS
      this.emit('video-packet', { config, key, pts: config ? 0 : pts, data });
    }
  }

  async audioLoop(r) {
    const codec = (await r.read(4)).readUInt32BE(0);
    if (codec === 0) {
      this.audioUnavailable = true;
      this.emit('audio-disabled', { reason: this.lastError || 'audio capture is not available on this device' });
      return;
    }
    if (codec === 1) throw new Error('audio configuration error');
    for (;;) {
      const h = await r.read(12);
      const hi = h.readUInt32BE(0);
      const lo = h.readUInt32BE(4);
      const config = (hi & 0x40000000) !== 0;
      const pts = (hi & 0x1fffffff) * 4294967296 + lo;
      const len = h.readUInt32BE(8);
      const data = await r.read(len);
      if (config) this.lastAudioConfig = data; // OpusHead, for TT Live Studio (T08b)
      this.emit('audio-packet', { config, pts: config ? 0 : pts, data });
    }
  }

  sendControl(buf) {
    const c = this.sockets.control;
    if (!c || this.closed) return false;
    c.socket.write(Buffer.from(buf));
    return true;
  }

  stop(reason = 'stopped') {
    if (this.closed) return;
    this.closed = true;
    for (const { socket } of Object.values(this.sockets)) {
      try {
        socket.destroy();
      } catch {
        /* ignore */
      }
    }
    if (this.proc) {
      try {
        this.proc.kill();
      } catch {
        /* ignore */
      }
    }
    if (this.port) this.adb.run(['forward', '--remove', `tcp:${this.port}`], { serial: this.serial, timeout: 5000 }).catch(() => {});
    this.emit('closed', { reason, error: this.lastError });
  }
}

async function listAppsWithServer(adb, serial, serverPath) {
  const { parseAppList } = require('./parsers');
  const remote = '/data/local/tmp/ttdesk-list.jar';
  const push = await adb.run(['push', serverPath, remote], { serial, timeout: 30000 });
  if (push.code !== 0) throw new Error('push failed');
  const r = await adb.run(['shell', `CLASSPATH=${remote} app_process / ${SERVER_CLASS} ${SCRCPY_VERSION} list_apps=true log_level=info`], { serial, timeout: 90000 });
  return parseAppList(r.stdout + '\n' + r.stderr);
}

module.exports = { Session, StreamReader, buildServerParams, listAppsWithServer };
