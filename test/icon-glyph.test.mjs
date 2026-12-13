// Themed icons: finding the symbol inside an app icon (src/renderer/js/iconglyph.js)
import test from 'node:test';
import assert from 'node:assert';
import { analyzeIcon, glyphImage, iconHue } from '../src/renderer/js/iconglyph.js';

const S = 96;
function icon(fill) {
  const d = new Uint8ClampedArray(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const [r, g, b, a = 255] = fill(x, y);
    d.set([r, g, b, a], (y * S + x) * 4);
  }
  return d;
}
const at = (r, x, y) => r.mask[y * S + x];
const inBox = (x, y, x0, y0, x1, y1) => x >= x0 && x < x1 && y >= y0 && y < y1;

test('a colored symbol on a white background is found, with the app color', () => {
  const r = analyzeIcon(icon((x, y) => (inBox(x, y, 28, 28, 68, 68) ? [230, 30, 40] : [255, 255, 255])), S, S);
  assert.ok(r.ok, r.reason);
  assert.ok(Math.abs(r.coverage - (40 * 40) / (S * S)) < 0.02, `coverage ${r.coverage}`);
  assert.ok(at(r, 48, 48) > 200 && at(r, 10, 48) === 0);
  assert.deepStrictEqual(r.bbox, [28, 28, 68, 68]);
  assert.ok(r.hue <= 10 || r.hue >= 350, `hue ${r.hue}`);
});

test('a white symbol on a straight gradient (like many app icons) is found, the gradient is not', () => {
  const grad = (x, y) => { const t = (x + y) / (2 * S); return [Math.round(120 + 130 * t), Math.round(40 + 60 * t), Math.round(200 - 150 * t)]; };
  const plus = (x, y) => inBox(x, y, 44, 24, 52, 72) || inBox(x, y, 24, 44, 72, 52);
  const r = analyzeIcon(icon((x, y) => (plus(x, y) ? [255, 255, 255] : grad(x, y))), S, S);
  assert.ok(r.ok, r.reason);
  assert.ok(at(r, 48, 30) > 200, 'symbol');
  assert.strictEqual(at(r, 12, 12), 0, 'gradient corner');
  assert.strictEqual(at(r, 84, 84), 0, 'other gradient corner');
});

test('photos and artwork keep their own picture; a white symbol on a busy background is still found', () => {
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const photo = icon(() => [rnd() * 255, rnd() * 255, rnd() * 255]);
  const r = analyzeIcon(photo, S, S);
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.reason, 'busy-background');

  seed = 7;
  const ring = (x, y) => { const d = Math.hypot(x - 48, y - 48); return d > 18 && d < 26; };
  const busy = analyzeIcon(icon((x, y) => (ring(x, y) ? [255, 255, 255] : [100 + rnd() * 120, 20 + rnd() * 60, 120 + rnd() * 120])), S, S);
  assert.ok(busy.ok, busy.reason);
  assert.ok(at(busy, 48 + 22, 48) > 200 && at(busy, 48, 48) === 0);
});

test('a shape on a transparent background is its own symbol; edges and plain icons are handled', () => {
  const circle = analyzeIcon(icon((x, y) => (Math.hypot(x - 48, y - 48) < 30 ? [20, 160, 80, 255] : [0, 0, 0, 0])), S, S);
  assert.ok(circle.ok, circle.reason);
  assert.ok(at(circle, 48, 48) > 200 && at(circle, 2, 2) === 0);

  const plain = analyzeIcon(icon(() => [40, 120, 220]), S, S);
  assert.strictEqual(plain.ok, false);
  assert.strictEqual(plain.reason, 'no-symbol');

  // A frame along the edge (a border or rounded-corner leftovers) is not part of the symbol
  const framed = analyzeIcon(icon((x, y) => (x < 3 || y < 3 || x > 92 || y > 92 ? [0, 0, 0] : inBox(x, y, 36, 36, 60, 60) ? [0, 0, 0] : [250, 250, 250])), S, S);
  assert.ok(framed.ok, framed.reason);
  assert.strictEqual(at(framed, 1, 48), 0);
  assert.ok(at(framed, 48, 48) > 200);
});

test('the symbol image is white, centred and fills the square; black, white and grey icons have no color', () => {
  const r = analyzeIcon(icon((x, y) => (inBox(x, y, 10, 40, 40, 56) ? [0, 90, 255] : [255, 255, 255])), S, S);
  const img = glyphImage(r, S, S, 64);
  assert.strictEqual(img.length, 64 * 64 * 4);
  const alpha = (x, y) => img[(y * 64 + x) * 4 + 3];
  assert.ok(alpha(32, 32) > 200, 'centred');
  assert.ok(alpha(3, 32) > 100 && alpha(60, 32) > 100, 'scaled to the width');
  assert.strictEqual(alpha(32, 4), 0, 'aspect kept');
  assert.strictEqual(img[(32 * 64 + 32) * 4], 255);
  assert.strictEqual(iconHue(icon(() => [128, 128, 128]), S, S), null);
  assert.strictEqual(glyphImage({ ok: false }, S, S, 8).every((v) => v === 0), true);
});
