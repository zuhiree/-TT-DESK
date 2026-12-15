'use strict';
// TT Desk Gaming T08a — TT Live Studio: sends one game window from the phone to one saved destination.
// The phone already encodes the window as H.264 for TT Desk; the relay wraps those frames in FLV with the phone's
// timestamps and hands them to the user's own ffmpeg, which copies the video unchanged (-c:v copy), adds a silent
// AAC track (platforms require one sound track; the phone's sound comes later) and publishes to RTMP/RTMPS.
// One stream at a time. The stream key is decrypted only here, given to ffmpeg, and removed from anything ffmpeg
// prints before it is kept or shown.
const net = require('net');
const tls = require('tls');
const { spawn } = require('child_process');
const { FlvH264Writer } = require('./flv');

const MAX_QUEUE = 8 * 1024 * 1024; // bytes waiting for ffmpeg before frames are dropped (until the next keyframe)
const CHECK_TTL_MS = 2 * 60 * 1000;
const KEYFRAME_WAIT_MS = 10000;

function joinUrl(server, key) {
  return server.endsWith('/') ? `${server}${key}` : `${server}/${key}`;
}

function redactor(secretKey, url) {
  const parts = [url, secretKey, encodeURIComponent(secretKey)].filter((s) => s && s.length >= 4);
  return (text) => {
    let s = String(text || '');
    for (const p of parts) s = s.split(p).join('[stream key]');
    return s;
  };
}

// Short reason from ffmpeg's last words
function failureReason(text) {
  const s = String(text || '');
  if (/Connection refused/i.test(s)) return 'server-refused';
  if (/timed out|Operation timed out/i.test(s)) return 'server-timeout';
  if (/certificate|tls|ssl/i.test(s)) return 'server-tls';
  if (/Unknown error occurred|Server error|NetStream\.Publish\.(BadName|Denied)|403|Forbidden|Unauthorized/i.test(s)) return 'server-rejected';
  if (/Broken pipe|Connection reset|End of file|I\/O error|Input\/output error/i.test(s)) return 'connection-lost';
  if (/No such file|not found|Protocol not found/i.test(s)) return 'tool-missing';
  return 'stream-failed';
}

function defaultPort(u) {
  return u.port ? Number(u.port) : u.protocol === 'rtmps:' ? 443 : 1935;
}

// Opens a TCP (rtmp) or verified TLS (rtmps) connection to the server and closes it — no stream is started
function reach(server, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let u;
    try {
      u = new URL(server);
    } catch {
      resolve({ ok: false, reason: 'bad-server' });
      return;
    }
    const opts = { host: u.hostname, port: defaultPort(u) };
    const sock = u.protocol === 'rtmps:' ? tls.connect({ ...opts, servername: u.hostname, rejectUnauthorized: true }) : net.connect(opts);
    const done = (r) => {
      clearTimeout(timer);
      sock.removeAllListeners();
      sock.on('error', () => {});
      sock.destroy();
      resolve(r);
    };
    const timer = setTimeout(() => done({ ok: false, reason: 'server-timeout' }), timeoutMs);
    sock.once(u.protocol === 'rtmps:' ? 'secureConnect' : 'connect', () => done({ ok: true, host: u.hostname, port: opts.port }));
    sock.once('error', (e) => {
      const code = e && e.code;
      const reason = code === 'ECONNREFUSED' ? 'server-refused' : code === 'ENOTFOUND' || code === 'EAI_AGAIN' ? 'server-unknown' : /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(String(code || e.message)) ? 'server-tls' : 'server-unreachable';
      done({ ok: false, reason });
    });
  });
}

class LiveManager {
  /**
   * @param {object} o
   * @param {() => Map} o.sessions  open window sessions (id -> Session)
   * @param {object} o.streamKeys  StreamKeys (secret() is used here only)
   * @param {() => Promise<object|null>} o.tool  the ffmpeg to use (src/main/ffmpeg.js findFfmpeg)
   * @param {(state) => void} o.emit  sends a public state to the window
   */
  constructor({ sessions, streamKeys, tool, emit = () => {}, spawnImpl = spawn, reachImpl = reach }) {
    Object.assign(this, { sessions, streamKeys, tool, emit, spawnImpl, reachImpl });
    this.live = null; // the current stream (one at a time)
    this.lastCheck = null; // { sessionId, keyId, ok, at }
    this.seq = 1;
  }

  // Pre-flight check: every item must be ok before start() accepts. Never starts a stream.
  async check(sessionId, keyId) {
    const items = [];
    const add = (id, ok, reason = null, info = null) => items.push({ id, ok, reason, info });
    // 1. destination: the saved key can be read
    let dest = null;
    try {
      dest = await this.streamKeys.secret(String(keyId || ''));
      const url = new URL(dest.server);
      add('destination', true, null, { platform: dest.platform, host: url.hostname, scheme: url.protocol.replace(':', '') });
    } catch (e) {
      add('destination', false, e.message === 'unreadable' ? 'key-unreadable' : 'key-missing');
    }
    // 2. window: open, H.264, keyframes every 2 s, picture available
    const s = this.sessions().get(String(sessionId || ''));
    if (!s || s.closed) add('window', false, 'window-missing');
    else if (s.videoCodecName && s.videoCodecName !== 'h264') add('window', false, 'window-codec', { codec: s.videoCodecName });
    else if (!(s.options && s.options.keyframeInterval > 0 && s.options.keyframeInterval <= 4)) add('window', false, 'window-not-ready');
    else if (!s.lastVideoConfig) add('window', false, 'window-no-picture');
    else add('window', true, null, { bitRate: s.options.bitRate || null, keyframeInterval: s.options.keyframeInterval });
    // 3. streaming tool
    const tool = await this.tool();
    const scheme = dest ? new URL(dest.server).protocol.replace(':', '') : null;
    if (!tool) add('tool', false, 'tool-missing');
    else if (!tool.ok) add('tool', false, 'tool-incomplete', { version: tool.version });
    else if (scheme && !tool[scheme]) add('tool', false, 'tool-no-protocol', { version: tool.version, scheme });
    else add('tool', true, null, { version: tool.version, path: tool.path });
    // 4. server reachable (connection only; nothing is sent)
    if (!dest) add('server', false, 'key-missing');
    else {
      const r = await this.reachImpl(dest.server);
      add('server', r.ok, r.ok ? null : r.reason, r.ok ? { host: r.host, port: r.port } : null);
    }
    const ok = items.every((i) => i.ok);
    this.lastCheck = { sessionId: String(sessionId), keyId: String(keyId), ok, at: Date.now() };
    return { ok, items, checkedAt: this.lastCheck.at };
  }

  status() {
    return this.live ? this.publicState(this.live) : null;
  }

  publicState(l) {
    const { id, sessionId, keyId, platform, host, status, startedAt, liveAt, endedAt, frames, droppedFrames, bitrateKbps, sentBytes, reason, detail } = l;
    return { id, sessionId, keyId, platform, host, status, startedAt, liveAt, endedAt, frames, droppedFrames, bitrateKbps, sentBytes, reason, detail };
  }

  update(l, patch) {
    Object.assign(l, patch);
    this.emit(this.publicState(l));
  }

  async start(sessionId, keyId) {
    if (this.live && ['connecting', 'live', 'stopping'].includes(this.live.status)) throw new Error('busy');
    const c = this.lastCheck;
    if (!c || !c.ok || c.sessionId !== String(sessionId) || c.keyId !== String(keyId) || Date.now() - c.at > CHECK_TTL_MS) throw new Error('check-needed');
    const s = this.sessions().get(String(sessionId));
    if (!s || s.closed || !s.lastVideoConfig) throw new Error('window-missing');
    const tool = await this.tool();
    if (!tool || !tool.ok) throw new Error('tool-missing');
    const dest = await this.streamKeys.secret(String(keyId));
    const url = joinUrl(dest.server, dest.key);
    const redact = redactor(dest.key, url);
    const l = {
      id: `live-${this.seq++}`, sessionId: String(sessionId), keyId: String(keyId), platform: dest.platform, host: new URL(dest.server).hostname,
      status: 'connecting', startedAt: Date.now(), liveAt: null, endedAt: null, frames: 0, droppedFrames: 0, bitrateKbps: 0, sentBytes: 0,
      reason: null, detail: null,
    };
    this.live = l;
    this.lastCheck = null; // a new check is needed for the next stream
    const args = [
      '-hide_banner', '-nostdin', '-loglevel', 'warning', '-progress', 'pipe:1', '-stats_period', '1',
      // the picture's format is known from the sequence header: no need to analyse seconds of video before sending
      // (not "-fflags nobuffer": it drops the frames read while probing)
      '-thread_queue_size', '512', '-probesize', '65536', '-analyzeduration', '300000', '-f', 'flv', '-i', 'pipe:0',
      '-re', '-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100',
      '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
      '-shortest', '-flvflags', 'no_duration_filesize', '-f', 'flv', url,
    ];
    const ff = this.spawnImpl(tool.path, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    dest.key = null; // not kept here any longer than needed
    l.ff = ff;
    l.redact = redact;
    l.lastErr = [];
    l.writer = new FlvH264Writer();
    l.started = false; // header + sequence header written
    l.waitKey = true; // skip frames until a keyframe
    l.t0 = null;
    l.lastTs = -1;
    ff.stdin.on('error', () => {}); // ffmpeg gone: handled by 'exit'
    ff.stdout.on('data', (d) => this.onProgress(l, String(d)));
    ff.stderr.on('data', (d) => {
      for (const line of redact(String(d)).split(/\r?\n/)) if (line.trim()) l.lastErr.push(line.trim().slice(0, 300));
      l.lastErr = l.lastErr.slice(-8);
    });
    ff.on('error', () => this.finish(l, 'failed', 'tool-missing'));
    ff.on('exit', (code) => {
      if (l.status === 'stopping') this.finish(l, 'ended', l.stopReason || null);
      else this.finish(l, code === 0 ? 'ended' : 'failed', code === 0 ? 'source-ended' : failureReason(l.lastErr.join('\n')));
    });
    // video from the window
    l.onPacket = (p) => this.onPacket(l, p);
    l.onClosed = () => this.stop('window-closed');
    s.on('video-packet', l.onPacket);
    s.once('closed', l.onClosed);
    l.session = s;
    this.write(l, l.writer.header());
    const seq = l.writer.setConfig(s.lastVideoConfig, 0);
    if (!seq) {
      this.stop('window-no-picture');
      throw new Error('window-no-picture');
    }
    this.write(l, seq);
    l.started = true;
    l.keyTimer = setTimeout(() => {
      if (l.waitKey && l.status === 'connecting') this.stop('no-keyframe');
    }, KEYFRAME_WAIT_MS);
    this.emit(this.publicState(l));
    return this.publicState(l);
  }

  write(l, buf) {
    if (!buf || !l.ff || !l.ff.stdin.writable) return false;
    l.ff.stdin.write(buf);
    return true;
  }

  onPacket(l, p) {
    if (!l.started || !['connecting', 'live'].includes(l.status)) return;
    if (p.config) {
      const seq = l.writer.setConfig(p.data, Math.max(0, l.lastTs));
      if (seq && l.writer.config.changed) {
        this.write(l, seq);
        l.detail = 'resolution-changed';
      }
      return;
    }
    if (l.waitKey && !p.key) return;
    if (l.ff.stdin.writableLength > MAX_QUEUE) {
      // the connection is not keeping up: drop frames until the next keyframe so the picture recovers cleanly
      l.relayDropped = (l.relayDropped || 0) + 1;
      l.droppedFrames = l.relayDropped + (l.ffDropped || 0);
      l.waitKey = true;
      return;
    }
    if (l.waitKey) {
      l.waitKey = false;
      clearTimeout(l.keyTimer);
    }
    if (l.t0 === null) l.t0 = p.pts;
    let ts = (p.pts - l.t0) / 1000; // scrcpy timestamps are in microseconds
    if (!(ts > l.lastTs)) ts = l.lastTs + 1;
    l.lastTs = ts;
    if (this.write(l, l.writer.frame(p.data, ts, p.key))) l.sentFrames = (l.sentFrames || 0) + 1;
  }

  onProgress(l, text) {
    const v = {};
    for (const line of text.split(/\r?\n/)) {
      const m = /^(\w+)=(.*)$/.exec(line.trim());
      if (m) v[m[1]] = m[2].trim();
    }
    // with stream copy ffmpeg reports no frame count: frames are counted by the relay, "live" = ffmpeg is sending
    const patch = { frames: l.sentFrames || 0 };
    if (v.total_size && /^\d+$/.test(v.total_size)) patch.sentBytes = parseInt(v.total_size, 10);
    const outUs = /^\d+$/.test(v.out_time_us || '') ? parseInt(v.out_time_us, 10) : 0;
    if (v.bitrate) {
      const b = parseFloat(v.bitrate);
      if (Number.isFinite(b)) patch.bitrateKbps = Math.round(b);
    }
    if (v.drop_frames) {
      l.ffDropped = parseInt(v.drop_frames, 10) || 0;
      patch.droppedFrames = (l.relayDropped || 0) + l.ffDropped;
    }
    if (l.status === 'connecting' && patch.frames > 0 && outUs > 0 && patch.sentBytes > 0) {
      patch.status = 'live';
      patch.liveAt = Date.now();
    }
    this.update(l, patch);
  }

  stop(reason = 'user') {
    const l = this.live;
    if (!l || !['connecting', 'live'].includes(l.status)) return false;
    l.stopReason = reason === 'user' ? null : reason;
    this.update(l, { status: 'stopping' });
    this.detach(l);
    try {
      l.ff.stdin.end(); // ffmpeg finishes the stream and exits (-shortest)
    } catch {
      /* ignore */
    }
    l.killTimer = setTimeout(() => {
      try {
        l.ff.kill('SIGKILL');
      } catch {
        /* ignore */
      }
    }, 8000);
    return true;
  }

  detach(l) {
    clearTimeout(l.keyTimer);
    if (l.session) {
      l.session.removeListener('video-packet', l.onPacket);
      l.session.removeListener('closed', l.onClosed);
      l.session = null;
    }
  }

  finish(l, status, reason) {
    if (['ended', 'failed'].includes(l.status)) return;
    this.detach(l);
    clearTimeout(l.killTimer);
    this.update(l, { status, reason: reason || null, endedAt: Date.now() });
    l.ff = null;
  }

  // last lines ffmpeg printed, with the key removed (for the "details" view)
  log() {
    return this.live ? [...this.live.lastErr] : [];
  }
}

module.exports = { LiveManager, reach, joinUrl, redactor, failureReason };
