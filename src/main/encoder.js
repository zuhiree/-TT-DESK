'use strict';
// TT Desk Gaming T09a — the video encoder used when TT Desk re-encodes a stream on this computer (overlay on).
// Without an overlay the phone's own H.264 is passed through untouched (no encoder). With one, the picture has to be
// decoded, drawn on and encoded again: TT Desk uses the computer's hardware encoder when one works, else libx264.
// Each candidate is tried once with a one-second test encode (a listed hardware encoder may have no hardware behind it).
const { execFile } = require('child_process');

const KEY_EVERY_S = 2; // YouTube: keyframe frequency 2 s recommended, never more than 4 s
const FORCE_KEYS = `expr:gte(t,n_forced*${KEY_EVERY_S})`;
const MAX_KBPS = 6000; // Twitch's ceiling; inside YouTube's H.264 ranges for 720p and 1080p

// Target bitrate from the picture's shorter side (a 1920x1080 or 1080x1920 window is "1080p")
function targetKbps(width, height) {
  const p = Math.min(Number(width) || 0, Number(height) || 0) || Number(height) || Number(width) || 0;
  if (p > 0 && p <= 480) return 2500;
  if (p > 0 && p <= 720) return 4000;
  return MAX_KBPS;
}

const rate = (k) => ['-b:v', `${k}k`, '-maxrate', `${k}k`, '-bufsize', `${k * 2}k`];
// Constant bitrate (YouTube: "Bitrate encoding: CBR"), a keyframe every 2 seconds whatever the frame rate
const PROFILES = {
  h264_videotoolbox: (k) => ['-c:v', 'h264_videotoolbox', '-realtime', '1', '-profile:v', 'high', ...rate(k)],
  h264_nvenc: (k) => ['-c:v', 'h264_nvenc', '-preset', 'p4', '-tune', 'll', '-rc', 'cbr', '-forced-idr', '1', ...rate(k)],
  h264_qsv: (k) => ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-forced_idr', '1', ...rate(k)],
  h264_amf: (k) => ['-c:v', 'h264_amf', '-usage', 'lowlatency', '-rc', 'cbr', ...rate(k)],
  libx264: (k) => ['-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency', '-x264-params', 'nal-hrd=cbr:scenecut=0', ...rate(k)],
};
const ORDER = {
  darwin: ['h264_videotoolbox', 'libx264'],
  win32: ['h264_nvenc', 'h264_qsv', 'h264_amf', 'libx264'],
  linux: ['h264_nvenc', 'libx264'],
};

function encoderArgs(name, kbps) {
  const p = PROFILES[name];
  if (!p) throw new Error('unknown-encoder');
  return [...p(kbps), '-pix_fmt', 'yuv420p', '-force_key_frames', FORCE_KEYS, '-g', '120'];
}

// "-encoders" lines look like " V....D libx264  libx264 H.264 / AVC ..."; keep the video encoders TT Desk knows
function parseEncoders(text) {
  const out = new Set();
  for (const line of String(text || '').split(/\r?\n/)) {
    const m = /^\s*V\S*\s+(\S+)\s/.exec(line);
    if (m && PROFILES[m[1]]) out.add(m[1]);
  }
  return out;
}

function hasOverlayFilter(text) {
  return /^\s*\S*\s+overlay\s+VV->V\s/m.test(String(text || ''));
}

function run(file, args, timeout) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }, (err, stdout, stderr) => resolve({ ok: !err, out: `${stdout || ''}${stderr || ''}` }));
  });
}

// One second of a test picture through the encoder with the exact settings a stream would use
function trialArgs(name) {
  return ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'color=c=black:s=640x360:r=30', '-t', '1', ...encoderArgs(name, 2500), '-f', 'null', '-'];
}

const cache = new Map();

// { ok, name, tried: [{ name, ok }] } or { ok: false, why: 'overlay-no-filter' | 'overlay-no-encoder', tried }
async function pickEncoder(tool, { platform = process.platform, runImpl = run, timeoutMs = 15000 } = {}) {
  if (!tool || !tool.path) return { ok: false, why: 'overlay-no-encoder', tried: [] };
  const id = `${tool.path}|${tool.version}|${platform}`;
  if (cache.has(id)) return cache.get(id);
  const [enc, filters] = await Promise.all([runImpl(tool.path, ['-hide_banner', '-encoders'], 8000), runImpl(tool.path, ['-hide_banner', '-filters'], 8000)]);
  let result;
  if (!hasOverlayFilter(filters.out)) result = { ok: false, why: 'overlay-no-filter', tried: [] };
  else {
    const listed = parseEncoders(enc.out);
    const tried = [];
    result = null;
    for (const name of ORDER[platform] || ORDER.linux) {
      if (!listed.has(name)) continue;
      const r = await runImpl(tool.path, trialArgs(name), timeoutMs);
      tried.push({ name, ok: r.ok });
      if (r.ok) {
        result = { ok: true, name, tried };
        break;
      }
    }
    if (!result) result = { ok: false, why: 'overlay-no-encoder', tried };
  }
  cache.set(id, result);
  return result;
}

function clearEncoderCache() {
  cache.clear();
}

module.exports = { pickEncoder, encoderArgs, targetKbps, parseEncoders, hasOverlayFilter, trialArgs, clearEncoderCache, PROFILES, ORDER, FORCE_KEYS, MAX_KBPS };
