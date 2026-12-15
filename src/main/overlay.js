'use strict';
// TT Desk Gaming T09a — the overlay picture drawn on a live stream.
// The window draws the text (so every language and script is shaped by Chromium) into a small PNG with a transparent
// background and sends its bytes; the main process checks them, writes them to a private temporary file for ffmpeg and
// deletes it when the stream ends. The position is one of a fixed list; nothing the user types reaches ffmpeg's
// arguments or filter text.
const fs = require('fs');
const os = require('os');
const path = require('path');

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_SIDE = 4096;
const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
const MARGIN = 0.03; // of the picture's shorter side

// { ok, width, height } for a real PNG within the limits, else { ok: false, why }
function checkPng(bytes) {
  const b = Buffer.isBuffer(bytes) ? bytes : bytes instanceof Uint8Array ? Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength) : null;
  if (!b || b.length < 33) return { ok: false, why: 'overlay-bad-image' };
  if (b.length > MAX_BYTES) return { ok: false, why: 'overlay-too-big' };
  if (!b.subarray(0, 8).equals(PNG_MAGIC) || b.toString('latin1', 12, 16) !== 'IHDR') return { ok: false, why: 'overlay-bad-image' };
  const width = b.readUInt32BE(16);
  const height = b.readUInt32BE(20);
  if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) return { ok: false, why: 'overlay-bad-image' };
  return { ok: true, width, height, bytes: b };
}

const position = (p) => (POSITIONS.includes(p) ? p : 'top-left');

// ffmpeg overlay filter for a picture of w x h (input 0 = the game, input 1 = the overlay picture)
function overlayFilter(pos, width, height) {
  const short = Math.min(width || 0, height || 0);
  const m = short > 0 ? Math.max(4, Math.round(short * MARGIN)) : 16; // picture size not known yet: 16 px
  const p = position(pos);
  const x = p.endsWith('left') ? `${m}` : p.endsWith('right') ? `main_w-overlay_w-${m}` : '(main_w-overlay_w)/2';
  const y = p.startsWith('top') ? `${m}` : `main_h-overlay_h-${m}`;
  // the overlay picture is a single frame: eof_action=repeat keeps it on every frame of the game
  return `[0:v][1:v]overlay=x=${x}:y=${y}:eof_action=repeat:format=auto,format=yuv420p[v]`;
}

// Private file for one stream (owner read/write only)
function writeOverlayFile(bytes, id, dir = os.tmpdir()) {
  const file = path.join(dir, `tt-desk-overlay-${String(id).replace(/[^A-Za-z0-9-]/g, '')}-${process.pid}.png`);
  fs.writeFileSync(file, bytes, { mode: 0o600 });
  return file;
}

function removeOverlayFile(file) {
  if (!file) return;
  try {
    fs.unlinkSync(file);
  } catch {
    /* already gone */
  }
}

module.exports = { checkPng, overlayFilter, writeOverlayFile, removeOverlayFile, position, POSITIONS, MAX_BYTES, MAX_SIDE };
