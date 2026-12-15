'use strict';
// TT Desk Gaming T08a/T08b — TT Live Studio: sends one game window from the phone to one saved destination.
// The phone already encodes the window as H.264 for TT Desk and its sound as Opus. The relay writes both into a live
// Matroska stream with the phone's own timestamps and hands it to the user's own ffmpeg, which copies the video
// unchanged (-c:v copy), converts the sound to AAC (what the platforms take) and publishes to RTMP/RTMPS.
// When the phone sends no sound (Android 10 or older, capture refused, a gap), the relay fills in silent Opus frames,
// so the stream always has a continuous sound track. One stream at a time. The stream key is decrypted only here,
// given to ffmpeg, and removed from anything ffmpeg prints before it is kept or shown.
const net = require('net');
const tls = require('tls');
const { spawn } = require('child_process');
const H = require('./h264');
const { MkvWriter, OPUS_SILENCE, OPUS_FRAME_MS } = require('./mkv');
const E = require('./encoder');
const O = require('./overlay');

const MAX_QUEUE = 8 * 1024 * 1024; // bytes waiting for ffmpeg before frames are dropped (until the next keyframe)
const CHECK_TTL_MS = 2 * 60 * 1000;
const KEYFRAME_WAIT_MS = 10000;
const SAME_CLOCK_US = 3e6; // audio and video timestamps closer than this come from the same clock (one device)
const FILL_EVERY_MS = 100;
// T08c: a stream that has been live and loses its connection is retried with growing waits (about a minute in all)
const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 15000, 15000];
const RETRYABLE = new Set(['connection-lost', 'connection-stalled', 'server-refused', 'server-timeout', 'server-unreachable', 'server-unknown', 'stream-failed']);
const RW_TIMEOUT_US = 10000000; // ffmpeg gives up on a network write after 10 s
const STALL_MS = 12000; // no bytes leaving for this long while live -> the connection is treated as dead
const CONNECT_TIMEOUT_MS = 20000; // a connection that sends nothing for this long after starting is given up
// a stream is running in these states (connected, trying to connect or reconnect, finishing)
const ACTIVE = ['connecting', 'live', 'reconnecting', 'stopping'];
const RUNNING = ['connecting', 'live', 'reconnecting'];
const SOUND_QUIET_MS = 1000; // no phone sound for this long -> "silent" in the status
// overlay (T09a): the computer re-encodes the picture. When it falls this far behind the phone for this long, the
// overlay is turned off and the phone's picture is passed through again (the stream carries on)
const OVERLAY_LAG_MS = 3000;
const OVERLAY_SLOW_MS = 8000;
// reasons that come from the network or the server, not from re-encoding
const NETWORK = new Set(['server-refused', 'server-unknown', 'server-timeout', 'server-tls', 'server-rejected', 'connection-lost', 'connection-stalled', 'server-unreachable']);
// ffmpeg logs the sound level (RMS, dB) 5 times a second, for the meter. Through its log (info level) rather than
// ametadata's file= option, whose output is buffered and arrives only in large bursts.
const METER = 'asetnsamples=n=9600:p=0,astats=metadata=1:reset=1,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level';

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
  if (/Failed to resolve hostname|Name or service not known|nodename nor servname|No address associated/i.test(s)) return 'server-unknown';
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
   * @param {(serial) => Promise<Session>} [o.openAudio]  starts a sound capture session on the phone (owned by the stream)
   * @param {(serial) => Promise<object>} [o.deviceInfo]  { canAudio } for the check
   */
  constructor({ sessions, streamKeys, tool, emit = () => {}, spawnImpl = spawn, reachImpl = reach, openAudio = null, deviceInfo = null, reconnectDelays = RECONNECT_DELAYS, stallMs = STALL_MS, connectTimeoutMs = CONNECT_TIMEOUT_MS,
    pickEncoder = E.pickEncoder, overlayDir = require('os').tmpdir(), overlayLagMs = OVERLAY_LAG_MS, overlaySlowMs = OVERLAY_SLOW_MS }) {
    Object.assign(this, { sessions, streamKeys, tool, emit, spawnImpl, reachImpl, openAudio, deviceInfo, reconnectDelays, stallMs, connectTimeoutMs, pickEncoder, overlayDir, overlayLagMs, overlaySlowMs });
    this.live = null; // the current stream (one at a time)
    this.lastCheck = null; // { sessionId, keyId, ok, at }
    this.seq = 1;
  }

  // A sound session already running for this phone (TT Desk's "phone sound on this computer"), if any
  findAudio(serial) {
    for (const s of this.sessions().values()) {
      if (s && !s.closed && s.serial === serial && s.options && s.options.mode === 'audio' && !s.audioUnavailable) return s;
    }
    return null;
  }

  // Pre-flight check: every item must be ok before start() accepts. Never starts a stream.
  // opts.overlay (T09a): { png: bytes, position } — checked here, never blocks going live (without a working encoder
  // the stream goes out without the overlay)
  async check(sessionId, keyId, opts = {}) {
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
    else if (!s.lastVideoConfig || !H.parseConfig(s.lastVideoConfig)) add('window', false, 'window-no-picture');
    else add('window', true, null, { bitRate: s.options.bitRate || null, keyframeInterval: s.options.keyframeInterval });
    // 3. sound: never blocks going live — without the phone's sound the stream gets a silent track
    if (s && !s.closed) {
      if (this.findAudio(s.serial)) add('sound', true, null, { source: 'phone', shared: true });
      else {
        let info = null;
        try {
          info = this.deviceInfo ? await this.deviceInfo(s.serial) : null;
        } catch {
          info = null;
        }
        if (info && info.canAudio === false) add('sound', true, null, { source: 'silent', why: 'sound-old-android' });
        else if (!this.openAudio) add('sound', true, null, { source: 'silent', why: 'sound-unavailable' });
        else add('sound', true, null, { source: 'phone', shared: false });
      }
    }
    // 4. streaming tool
    const tool = await this.tool();
    const scheme = dest ? new URL(dest.server).protocol.replace(':', '') : null;
    if (!tool) add('tool', false, 'tool-missing');
    else if (!tool.ok) add('tool', false, 'tool-incomplete', { version: tool.version });
    else if (scheme && !tool[scheme]) add('tool', false, 'tool-no-protocol', { version: tool.version, scheme });
    else add('tool', true, null, { version: tool.version, path: tool.path });
    // 5. overlay: a valid picture and an encoder on this computer that works
    let overlay = null;
    if (opts && opts.overlay) {
      const png = O.checkPng(opts.overlay.png);
      const pos = O.position(opts.overlay.position);
      const size = (s && s.videoSize) || {};
      if (!png.ok) overlay = { use: false, why: png.why };
      else if (!tool || !tool.ok) overlay = { use: false, why: 'overlay-no-encoder' };
      else {
        const enc = await this.pickEncoder(tool);
        overlay = enc.ok ? { use: true, encoder: enc.name, kbps: E.targetKbps(size.width, size.height), position: pos } : { use: false, why: enc.why };
      }
      add('overlay', true, null, overlay);
    }
    // 6. server reachable (connection only; nothing is sent)
    if (!dest) add('server', false, 'key-missing');
    else {
      const r = await this.reachImpl(dest.server);
      add('server', r.ok, r.ok ? null : r.reason, r.ok ? { host: r.host, port: r.port } : null);
    }
    const ok = items.every((i) => i.ok);
    this.lastCheck = { sessionId: String(sessionId), keyId: String(keyId), ok, at: Date.now(), overlay };
    return { ok, items, checkedAt: this.lastCheck.at };
  }

  status() {
    return this.live ? this.publicState(this.live) : null;
  }

  publicState(l) {
    const { id, sessionId, keyId, platform, host, status, startedAt, liveAt, endedAt, frames, droppedFrames, bitrateKbps, sentBytes, reason, detail } = l;
    const sound = { source: l.soundSource, why: l.soundWhy, levelDb: l.levelDb, silentMs: Math.round(l.silentMs || 0) };
    const reconnect = l.reconnect ? { attempt: l.reconnect.attempt, of: l.reconnect.of, since: l.reconnect.since, reason: l.reconnect.reason, nextAt: l.reconnect.nextAt } : null;
    const ov = l.overlay;
    const overlay = ov ? { active: ov.active, encoder: ov.encoder || null, kbps: ov.kbps || null, position: ov.position || null, off: ov.off || null, lagMs: ov.lagMs || 0 } : null;
    return { id, sessionId, keyId, platform, host, status, startedAt, liveAt, endedAt, frames, droppedFrames, bitrateKbps, sentBytes, reason, detail, sound,
      reconnect, reconnects: l.reconnects || 0, offlineMs: l.offlineMs || 0, attempts: l.attempts || 0, overlay };
  }

  update(l, patch) {
    Object.assign(l, patch);
    this.emit(this.publicState(l));
  }

  async start(sessionId, keyId, opts = {}) {
    if (this.live && ACTIVE.includes(this.live.status)) throw new Error('busy');
    const c = this.lastCheck;
    if (!c || !c.ok || c.sessionId !== String(sessionId) || c.keyId !== String(keyId) || Date.now() - c.at > CHECK_TTL_MS) throw new Error('check-needed');
    const s = this.sessions().get(String(sessionId));
    const cfg = s && !s.closed && s.lastVideoConfig ? H.parseConfig(s.lastVideoConfig) : null;
    if (!cfg) throw new Error('window-missing');
    const tool = await this.tool();
    if (!tool || !tool.ok) throw new Error('tool-missing');
    const dest = await this.streamKeys.secret(String(keyId));
    const url = joinUrl(dest.server, dest.key);
    const l = {
      id: `live-${this.seq++}`, sessionId: String(sessionId), keyId: String(keyId), platform: dest.platform, host: new URL(dest.server).hostname,
      status: 'connecting', startedAt: Date.now(), liveAt: null, endedAt: null, frames: 0, droppedFrames: 0, bitrateKbps: 0, sentBytes: 0,
      reason: null, detail: null, soundSource: 'silent', soundWhy: 'sound-starting', levelDb: null, silentMs: 0,
      // reconnecting (T08c): attempt n of N while the connection is being restored; totals for the whole stream
      reconnect: null, reconnects: 0, offlineMs: 0,
    };
    // overlay (T09a): the picture is written to a private temporary file for ffmpeg, deleted when the stream ends
    if (opts && opts.overlay) {
      const co = c.overlay;
      const png = O.checkPng(opts.overlay.png);
      if (!co) l.overlay = { active: false, off: 'check-needed' };
      else if (!co.use) l.overlay = { active: false, off: co.why };
      else if (!png.ok) l.overlay = { active: false, off: png.why };
      else {
        let file = null;
        try {
          file = O.writeOverlayFile(png.bytes, l.id, this.overlayDir);
        } catch {
          file = null;
        }
        l.overlay = file ? { active: true, encoder: co.encoder, kbps: co.kbps, position: O.position(opts.overlay.position), file, off: null, lagMs: 0 } : { active: false, off: 'overlay-no-file' };
      }
    }
    this.live = l;
    this.lastCheck = null; // a new check is needed for the next stream
    // kept in memory for reconnecting while this stream runs (never shown, logged or sent to the window)
    Object.assign(l, { url, toolPath: tool.path, redact: redactor(dest.key, url), lastErr: [], configRecord: cfg.record, lastVideoPts: null, lastLevelEmit: 0, bytesBefore: 0 });
    dest.key = null;
    // video from the window
    l.onPacket = (p) => this.onPacket(l, p);
    l.onClosed = () => this.stop('window-closed');
    s.on('video-packet', l.onPacket);
    s.once('closed', l.onClosed);
    l.session = s;
    l.fillTimer = setInterval(() => this.fillSilence(l), FILL_EVERY_MS);
    l.stallTimer = setInterval(() => this.checkStall(l), 1000);
    this.launch(l);
    // sound: share the one already running for this phone, or open one for the stream
    const shared = this.findAudio(s.serial);
    if (shared) this.attachAudio(l, shared, false);
    else this.openOwnAudio(l, s.serial);
    this.emit(this.publicState(l));
    return this.publicState(l);
  }

  // One connection to the server: a new ffmpeg, a new stream header, picture from the next keyframe
  launch(l) {
    const s = l.session;
    const size = (s && s.videoSize) || {};
    const ov = l.overlay && l.overlay.active ? l.overlay : null;
    // without an overlay the phone's picture is passed through untouched; with one it is drawn on and re-encoded here
    const video = ov
      ? ['-i', ov.file, '-filter_complex', O.overlayFilter(ov.position, size.width, size.height), '-map', '[v]', '-map', '0:a:0', ...E.encoderArgs(ov.encoder, ov.kbps)]
      : ['-map', '0:v:0', '-map', '0:a:0', '-c:v', 'copy'];
    const args = [
      '-hide_banner', '-nostdin', '-nostats', '-loglevel', 'info', '-progress', 'pipe:1', '-stats_period', '1',
      // the picture's format is known from the stream header: no need to analyse seconds of video before sending
      // (not "-fflags nobuffer": it drops the frames read while probing)
      '-thread_queue_size', '1024', '-probesize', '65536', '-analyzeduration', '300000', '-f', 'matroska', '-i', 'pipe:0',
      ...video, '-af', METER, '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2',
      // a network write that blocks this long ends ffmpeg, so a dead connection is noticed (then reconnected)
      '-rw_timeout', String(RW_TIMEOUT_US),
      '-flvflags', 'no_duration_filesize', '-f', 'flv', l.url,
    ];
    const ff = this.spawnImpl(l.toolPath, args, { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    Object.assign(l, {
      ff, accepting: true, connStart: Date.now(), connFrames: 0, lastGrowth: Date.now(), lastBytes: 0, killedFor: null, connLive: false, connDropped: 0,
      mkv: new MkvWriter({ avcRecord: l.configRecord, width: size.width, height: size.height }),
      waitKey: true, t0: null, vArrival0: null, lastTs: -1, lastAudioTs: -OPUS_FRAME_MS, audioMap: null, lastPhoneSoundAt: 0,
    });
    ff.stdin.on('error', () => {}); // ffmpeg gone: handled by 'exit'
    ff.stdout.on('data', (d) => {
      if (l.ff === ff) this.onProgress(l, String(d));
    });
    let errBuf = '';
    ff.stderr.on('data', (d) => {
      errBuf += String(d);
      const lines = errBuf.split(/\r?\n/);
      errBuf = lines.pop();
      for (const line of lines) this.onErrLine(l, line);
    });
    ff.on('error', () => {
      if (l.ff === ff) this.finish(l, 'failed', 'tool-missing');
    });
    ff.on('exit', (code) => {
      if (l.ff !== ff) return;
      this.connectionEnded(l, code);
    });
    this.write(l, l.mkv.header());
    clearTimeout(l.keyTimer);
    l.keyTimer = setTimeout(() => {
      if (l.waitKey && l.ff === ff && ['connecting', 'reconnecting'].includes(l.status)) this.stop('no-keyframe');
    }, KEYFRAME_WAIT_MS);
  }

  // ffmpeg ended. Stopping -> ended; after the stream has been live, a network problem -> try again; else failed.
  connectionEnded(l, code) {
    l.accepting = false;
    l.bytesBefore += l.lastBytes || 0;
    l.ff = null;
    if (l.status === 'stopping') return this.finish(l, 'ended', l.stopReason || null);
    // the overlay was turned off (computer too slow): start again at once with the phone's picture passed through
    if (l.killedFor === 'overlay-off') return this.relaunchNow(l);
    if (code === 0 && !l.killedFor) return this.finish(l, 'ended', 'source-ended');
    const reason = l.killedFor || failureReason(l.lastErr.join('\n'));
    // re-encoding failed before anything was sent (encoder or filter error, not the network): go on without the overlay
    if (l.overlay && l.overlay.active && !l.connLive && !l.lastBytes && !NETWORK.has(reason)) {
      this.overlayOff(l, 'overlay-failed', false);
      return this.relaunchNow(l);
    }
    const attempt = l.reconnect ? l.reconnect.attempt : 0;
    if (l.liveAt && RETRYABLE.has(reason) && attempt < this.reconnectDelays.length) return this.scheduleReconnect(l, reason, attempt + 1);
    return this.finish(l, 'failed', reason, attempt ? { attempts: attempt } : null);
  }

  scheduleReconnect(l, reason, attempt) {
    const delay = this.reconnectDelays[attempt - 1];
    const since = l.reconnect ? l.reconnect.since : Date.now();
    this.update(l, { status: 'reconnecting', bitrateKbps: 0, levelDb: null, reconnect: { attempt, of: this.reconnectDelays.length, since, reason, nextAt: Date.now() + delay } });
    clearTimeout(l.retryTimer);
    l.retryTimer = setTimeout(() => {
      if (l.status === 'reconnecting' && l.session) this.launch(l);
    }, delay);
  }

  // A new connection right away (the overlay was turned off). After the stream has been live this is a reconnection:
  // the platform sees the stream drop and come back, so it is counted like one.
  relaunchNow(l) {
    l.killedFor = null;
    if (l.liveAt) {
      const r = l.reconnect;
      this.update(l, { status: 'reconnecting', bitrateKbps: 0, levelDb: null, reconnect: { attempt: (r ? r.attempt : 0) + 1, of: this.reconnectDelays.length, since: r ? r.since : Date.now(), reason: 'overlay-off', nextAt: Date.now() } });
    } else this.update(l, {});
    setImmediate(() => {
      if (RUNNING.includes(l.status) && l.session && !l.ff) this.launch(l);
    });
  }

  // Turn the overlay off for the rest of the stream; kill = end the running ffmpeg (connectionEnded starts a new one)
  overlayOff(l, why, kill = true) {
    const ov = l.overlay;
    if (!ov || !ov.active) return;
    Object.assign(ov, { active: false, off: why, slowSince: null, lagMs: 0 });
    O.removeOverlayFile(ov.file);
    ov.file = null;
    if (!kill || !l.ff) return;
    l.killedFor = 'overlay-off';
    try {
      l.ff.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }

  // The computer keeps falling behind the phone while re-encoding: turn the overlay off
  checkOverlay(l, now) {
    const ov = l.overlay;
    if (!ov || !ov.active) return;
    if (!l.ff || l.killedFor || l.status !== 'live') {
      ov.slowSince = null;
      return;
    }
    const lagging = ov.lagMs > this.overlayLagMs || l.ff.stdin.writableLength > MAX_QUEUE / 2 || l.connDropped > 0;
    if (!lagging) {
      ov.slowSince = null;
      return;
    }
    if (!ov.slowSince) ov.slowSince = now;
    if (now - ov.slowSince >= this.overlaySlowMs) this.overlayOff(l, 'overlay-too-slow');
  }

  // Data stopped leaving while frames keep coming (a silently dead connection), or a connection that never starts
  // sending (a server that does not answer): end this ffmpeg; connectionEnded() then reconnects or fails
  checkStall(l) {
    if (!l.ff || l.killedFor) return;
    const now = Date.now();
    this.checkOverlay(l, now);
    if (l.killedFor) return;
    let why = null;
    if (l.status === 'live' && now - l.lastGrowth > this.stallMs) why = 'connection-stalled';
    else if (['connecting', 'reconnecting'].includes(l.status) && !l.lastBytes && now - l.connStart > this.connectTimeoutMs) why = 'server-timeout';
    if (!why) return;
    l.killedFor = why;
    try {
      l.ff.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }

  // ------------------------------------------------------------ sound

  async openOwnAudio(l, serial) {
    if (!this.openAudio) {
      l.soundWhy = 'sound-unavailable';
      return;
    }
    try {
      const a = await this.openAudio(serial);
      if (!RUNNING.includes(l.status)) {
        a.stop('live-ended');
        return;
      }
      this.attachAudio(l, a, true);
    } catch {
      if (RUNNING.includes(l.status)) this.update(l, { soundWhy: 'sound-unavailable' });
    }
  }

  attachAudio(l, a, own) {
    this.detachAudio(l);
    l.audio = { session: a, own, onPacket: (p) => this.onAudio(l, p), onDisabled: () => this.soundLost(l, 'sound-unavailable'), onClosed: () => this.soundLost(l, 'sound-closed') };
    l.audioMap = null; // timing is worked out again from this source's first packet
    a.on('audio-packet', l.audio.onPacket);
    a.once('audio-disabled', l.audio.onDisabled);
    a.once('closed', l.audio.onClosed);
    if (a.audioUnavailable) this.soundLost(l, 'sound-unavailable');
  }

  detachAudio(l) {
    const au = l.audio;
    if (!au) return;
    au.session.removeListener('audio-packet', au.onPacket);
    au.session.removeListener('audio-disabled', au.onDisabled);
    au.session.removeListener('closed', au.onClosed);
    if (au.own) au.session.stop('live-ended');
    l.audio = null;
  }

  soundLost(l, why) {
    const wasShared = l.audio && !l.audio.own;
    const serial = l.audio && l.audio.session.serial;
    this.detachAudio(l);
    if (!RUNNING.includes(l.status)) return;
    this.update(l, { soundSource: 'silent', soundWhy: why });
    // the phone sound on this computer was turned off: keep the stream's sound with a capture of its own
    if (wasShared && why === 'sound-closed' && serial) this.openOwnAudio(l, serial);
  }

  // Called by the main process when TT Desk starts "phone sound on this computer" during a stream: one capture is
  // shared (two captures of the same phone can take the sound from each other)
  audioSessionStarted(a) {
    const l = this.live;
    if (!l || !RUNNING.includes(l.status) || !l.session || a.serial !== l.session.serial) return;
    if (l.audio && l.audio.session === a) return;
    this.attachAudio(l, a, false);
  }

  onAudio(l, p) {
    if (p.config || l.t0 === null || !l.accepting) return;
    const now = Date.now();
    l.lastPhoneArrival = now; // the phone is sending sound (even if this packet is older than what was filled)
    if (!l.audioMap) {
      // same device clock as the picture? (both come from the phone) -> use the timestamps as they are
      const same = l.lastVideoPts !== null && Math.abs(p.pts - l.lastVideoPts) < SAME_CLOCK_US;
      l.audioMap = same ? { same: true } : { same: false, pts0: p.pts, at0: now - l.vArrival0 };
    }
    const ts = l.audioMap.same ? (p.pts - l.t0) / 1000 : (p.pts - l.audioMap.pts0) / 1000 + l.audioMap.at0;
    if (ts <= l.lastAudioTs) return; // before the stream started, or already covered by silence
    if (this.write(l, l.mkv.audio(ts, p.data))) {
      l.lastAudioTs = ts;
      l.lastPhoneSoundAt = now;
      if (l.soundSource !== 'phone') this.update(l, { soundSource: 'phone', soundWhy: null });
    }
  }

  // Keep the sound track continuous: silent 20 ms frames up to just behind the picture when the phone sends none
  fillSilence(l) {
    if (l.t0 === null || !l.accepting) return;
    const now = Date.now();
    if (now - (l.lastPhoneArrival || 0) < 150) return; // phone sound is flowing: let it catch up instead of filling
    const target = l.lastTs - 60;
    while (l.lastAudioTs + OPUS_FRAME_MS <= target) {
      l.lastAudioTs += OPUS_FRAME_MS;
      this.write(l, l.mkv.audio(l.lastAudioTs, OPUS_SILENCE));
      l.silentMs += OPUS_FRAME_MS;
    }
    if (l.soundSource === 'phone' && now - l.lastPhoneSoundAt > SOUND_QUIET_MS) this.update(l, { soundSource: 'silent', soundWhy: l.audio ? 'sound-gap' : l.soundWhy });
  }

  // ------------------------------------------------------------ video

  write(l, buf) {
    if (!buf || !l.ff || !l.ff.stdin.writable) return false;
    l.ff.stdin.write(buf);
    return true;
  }

  onPacket(l, p) {
    if (p.config) {
      const cfg = H.parseConfig(p.data);
      if (cfg && !cfg.record.equals(l.configRecord)) {
        // new picture parameters (should not happen while live: the window size is locked): sent in-band
        l.configRecord = cfg.record;
        l.paramsPending = true;
        l.detail = 'resolution-changed';
      }
      return;
    }
    l.lastVideoPts = p.pts;
    if (!l.accepting) return; // between connections: frames are not kept (the next connection starts at a keyframe)
    if (l.waitKey && !p.key) return;
    if (l.ff.stdin.writableLength > MAX_QUEUE) {
      // the connection is not keeping up: drop frames until the next keyframe so the picture recovers cleanly
      l.relayDropped = (l.relayDropped || 0) + 1;
      l.connDropped++;
      l.droppedFrames = l.relayDropped + (l.ffDropped || 0);
      l.waitKey = true;
      return;
    }
    if (l.waitKey) {
      l.waitKey = false;
      clearTimeout(l.keyTimer);
    }
    if (l.t0 === null) {
      l.t0 = p.pts;
      l.vArrival0 = Date.now();
    }
    let ts = (p.pts - l.t0) / 1000; // scrcpy timestamps are in microseconds
    if (!(ts > l.lastTs)) ts = l.lastTs + 1;
    const keepParams = p.key && l.paramsPending;
    const avcc = H.toAvcc(p.data, keepParams);
    if (!avcc) return;
    if (keepParams) l.paramsPending = false;
    l.lastTs = ts;
    if (this.write(l, l.mkv.video(ts, p.key, avcc))) {
      l.sentFrames = (l.sentFrames || 0) + 1;
      l.connFrames++;
    }
  }

  onErrLine(l, line) {
    const m = /RMS_level=(\S+)/.exec(line);
    if (m) {
      const v = parseFloat(m[1]);
      l.levelDb = Number.isFinite(v) ? Math.round(v * 10) / 10 : -100; // -inf: silence
      const now = Date.now();
      if (now - l.lastLevelEmit > 240 && RUNNING.includes(l.status)) {
        l.lastLevelEmit = now;
        this.emit(this.publicState(l));
      }
      return;
    }
    if (/(^|\]\s*)frame:\d+\s+pts:/.test(line.trim()) || !line.trim()) return; // meter bookkeeping
    l.lastErr.push(l.redact(line).trim().slice(0, 300));
    l.lastErr = l.lastErr.slice(-8);
  }

  onProgress(l, text) {
    const v = {};
    for (const line of text.split(/\r?\n/)) {
      const m = /^(\w+)=(.*)$/.exec(line.trim());
      if (m) v[m[1]] = m[2].trim();
    }
    // with stream copy ffmpeg reports no frame count: frames are counted by the relay, "live" = ffmpeg is sending
    const patch = { frames: l.sentFrames || 0 };
    if (v.total_size && /^\d+$/.test(v.total_size)) {
      const bytes = parseInt(v.total_size, 10);
      if (bytes > l.lastBytes) l.lastGrowth = Date.now(); // data is leaving (for the stall check)
      l.lastBytes = bytes;
      patch.sentBytes = l.bytesBefore + bytes; // the whole stream, over all connections
    }
    const outUs = /^\d+$/.test(v.out_time_us || '') ? parseInt(v.out_time_us, 10) : 0;
    if (v.bitrate) {
      const b = parseFloat(v.bitrate);
      if (Number.isFinite(b)) patch.bitrateKbps = Math.round(b);
    }
    if (v.drop_frames) {
      l.ffDropped = parseInt(v.drop_frames, 10) || 0;
      patch.droppedFrames = (l.relayDropped || 0) + l.ffDropped;
    }
    // overlay: how far the re-encoded picture is behind what the phone has sent
    if (l.overlay && l.overlay.active && outUs > 0) l.overlay.lagMs = Math.max(0, Math.round(l.lastTs - outUs / 1000));
    if (l.connFrames > 0 && outUs > 0 && l.lastBytes > 0) l.connLive = true;
    if (['connecting', 'reconnecting'].includes(l.status) && l.connFrames > 0 && outUs > 0 && l.lastBytes > 0) {
      patch.status = 'live';
      if (!l.liveAt) patch.liveAt = Date.now();
      if (l.reconnect) {
        // back on air after a drop
        patch.reconnects = (l.reconnects || 0) + 1;
        patch.offlineMs = (l.offlineMs || 0) + (Date.now() - l.reconnect.since);
        patch.reconnect = null;
      }
    }
    this.update(l, patch);
  }

  stop(reason = 'user') {
    const l = this.live;
    if (!l || !RUNNING.includes(l.status)) return false;
    l.stopReason = reason === 'user' ? null : reason;
    if (!l.ff) {
      // between two connections (reconnecting): nothing to finish
      this.finish(l, 'ended', l.stopReason);
      return true;
    }
    this.update(l, { status: 'stopping' });
    this.detach(l);
    try {
      l.ff.stdin.end(); // ffmpeg finishes the stream and exits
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
    clearTimeout(l.retryTimer);
    clearInterval(l.fillTimer);
    clearInterval(l.stallTimer);
    this.detachAudio(l);
    if (l.session) {
      l.session.removeListener('video-packet', l.onPacket);
      l.session.removeListener('closed', l.onClosed);
      l.session = null;
    }
  }

  finish(l, status, reason, extra = null) {
    if (['ended', 'failed'].includes(l.status)) return;
    this.detach(l);
    clearTimeout(l.killTimer);
    if (l.overlay) {
      O.removeOverlayFile(l.overlay.file);
      l.overlay.file = null;
    }
    const patch = { status, reason: reason || null, endedAt: Date.now(), levelDb: null, attempts: extra && extra.attempts ? extra.attempts : 0 };
    if (l.reconnect) {
      patch.offlineMs = (l.offlineMs || 0) + (Date.now() - l.reconnect.since);
      patch.reconnect = null;
    }
    this.update(l, patch);
    l.ff = null;
    l.accepting = false;
    l.url = null; // the key is not kept after the stream
  }

  // last lines ffmpeg printed, with the key removed (for the "details" view)
  log() {
    return this.live ? [...this.live.lastErr] : [];
  }
}

module.exports = { LiveManager, reach, joinUrl, redactor, failureReason };
