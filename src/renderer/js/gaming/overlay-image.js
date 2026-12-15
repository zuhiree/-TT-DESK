// TT Desk Gaming T09a — draws the live overlay text into a small picture with a transparent background.
// The text is drawn by Chromium's canvas, so Arabic and every other script is shaped correctly; the main process only
// receives the picture's PNG bytes (never the text) and places it with ffmpeg's overlay filter.

export const POSITIONS = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
export const SIZES = { s: 0.045, m: 0.065, l: 0.09 }; // text height as a share of the picture's shorter side
export const MARGIN = 0.03; // same margin as the main process (src/main/overlay.js)
export const MAX_TEXT = 60;

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", "Noto Sans Arabic", Tahoma, sans-serif';

// Text as typed, made safe: no line breaks or control characters, at most MAX_TEXT characters
export function cleanText(text) {
  return String(text || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, MAX_TEXT);
}

// A canvas holding the overlay for a picture of videoWidth x videoHeight, or null when there is no text
export function overlayCanvas(text, { size = 'm', videoWidth = 1280, videoHeight = 720 } = {}, doc = document) {
  const value = cleanText(text);
  if (!value) return null;
  const short = Math.min(videoWidth, videoHeight) || 720;
  const maxW = Math.max(64, Math.floor(videoWidth * 0.9));
  let px = Math.max(12, Math.round(short * (SIZES[size] || SIZES.m)));
  const c = doc.createElement('canvas');
  const g = c.getContext('2d');
  const measure = () => {
    g.font = `700 ${px}px ${FONT}`;
    return Math.ceil(g.measureText(value).width);
  };
  let w = measure();
  // a long text is made smaller to fit, never cut
  while (w + px > maxW && px > 12) {
    px = Math.max(12, Math.floor(px * 0.9));
    w = measure();
  }
  const pad = Math.round(px * 0.45);
  c.width = Math.min(maxW, w + pad * 2);
  c.height = Math.round(px * 1.35) + pad;
  g.font = `700 ${px}px ${FONT}`;
  g.fillStyle = 'rgba(10, 12, 20, 0.62)';
  const r = Math.round(px * 0.35);
  g.beginPath();
  if (g.roundRect) g.roundRect(0, 0, c.width, c.height, r);
  else g.rect(0, 0, c.width, c.height);
  g.fill();
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.direction = RTL.test(value) ? 'rtl' : 'ltr';
  g.fillText(value, c.width / 2, c.height / 2, c.width - pad);
  return c;
}

// Where the overlay goes on a picture of w x h (same rule as the ffmpeg filter in the main process)
export function overlayPlace(position, w, h, ow, oh) {
  const m = Math.max(4, Math.round(Math.min(w, h) * MARGIN));
  const p = POSITIONS.includes(position) ? position : 'top-left';
  const x = p.endsWith('left') ? m : p.endsWith('right') ? w - ow - m : Math.round((w - ow) / 2);
  const y = p.startsWith('top') ? m : h - oh - m;
  return { x, y };
}

export function canvasPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error('overlay-bad-image'));
      blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject);
    }, 'image/png');
  });
}
