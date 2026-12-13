// Themed app icons: finds the symbol (glyph) inside an app icon so a skin can redraw it in its own
// style — a neon outline, ink on paper, white on a tile or on glass — like the "themed icons" of
// phones. Pure functions on RGBA pixels (no DOM), so they are tested in Node.
//
// How: the icon's background is estimated from a ring of pixels just inside its edges, as a plane
// per color channel (this follows straight gradients such as Instagram's). Pixels far enough from
// that background are the glyph; the cut-off is chosen per icon (Otsu) and never too low.
// Bits touching the edge (rounded corners, borders) are dropped. On a busy background only a white
// symbol is looked for; photos and artwork (most game icons) keep their own picture.

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

// Least-squares plane c = a + b*x + d*y through the samples, for each channel
function fitPlane(samples) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  const sc = [0, 0, 0], sxc = [0, 0, 0], syc = [0, 0, 0];
  for (const [x, y, r, g, b] of samples) {
    n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
    const c = [r, g, b];
    for (let k = 0; k < 3; k++) { sc[k] += c[k]; sxc[k] += x * c[k]; syc[k] += y * c[k]; }
  }
  // Solve [n sx sy; sx sxx sxy; sy sxy syy] * [a b d] = [sc sxc syc]
  const m = [[n, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]];
  const det = (q) => q[0][0] * (q[1][1] * q[2][2] - q[1][2] * q[2][1]) - q[0][1] * (q[1][0] * q[2][2] - q[1][2] * q[2][0]) + q[0][2] * (q[1][0] * q[2][1] - q[1][1] * q[2][0]);
  const D = det(m);
  const planes = [];
  for (let k = 0; k < 3; k++) {
    const v = [sc[k], sxc[k], syc[k]];
    if (Math.abs(D) < 1e-6) {
      planes.push([sc[k] / Math.max(1, n), 0, 0]);
      continue;
    }
    const col = (i) => m.map((row, r) => row.map((x, c) => (c === i ? v[r] : x)));
    planes.push([det(col(0)) / D, det(col(1)) / D, det(col(2)) / D]);
  }
  return planes;
}

// Otsu's threshold over values 0..maxV (histogram of 64 bins)
function otsu(values, maxV) {
  const bins = 64;
  const hist = new Array(bins).fill(0);
  for (const v of values) hist[Math.min(bins - 1, Math.floor((v / maxV) * bins))]++;
  const total = values.length;
  let sum = 0;
  for (let i = 0; i < bins; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, at = 0;
  for (let i = 0; i < bins; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; at = i; }
  }
  return ((at + 1) / bins) * maxV;
}

function rgbToHsv(r, g, b) {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return [h, max ? d / max : 0, max / 255];
}

// The app's own color: the strongest saturated hue in the icon, or null for black/white/grey icons
export function iconHue(data, w, h) {
  const bins = new Float64Array(36);
  let weight = 0;
  for (let i = 0; i < w * h; i++) {
    if (data[i * 4 + 3] < 128) continue;
    const [hh, s, v] = rgbToHsv(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    if (s < 0.35 || v < 0.3) continue;
    const wt = s * v;
    bins[Math.floor(hh / 10) % 36] += wt;
    weight += wt;
  }
  if (weight < w * h * 0.03) return null;
  let best = 0;
  for (let i = 1; i < 36; i++) if (bins[i] + (bins[i - 1] || 0) * 0.5 > bins[best] + (bins[best - 1] || 0) * 0.5) best = i;
  // weighted centre of the peak and its neighbours (wrapping round the hue circle)
  let sx = 0, sy = 0;
  for (const j of [best - 1, best, best + 1]) {
    const k = (j + 36) % 36;
    const a = ((k * 10 + 5) * Math.PI) / 180;
    sx += Math.cos(a) * bins[k];
    sy += Math.sin(a) * bins[k];
  }
  return Math.round(((Math.atan2(sy, sx) * 180) / Math.PI + 360) % 360);
}

// White (or nearly white) symbol on a busy background, e.g. a camera on a radial gradient.
// Fills `mask` and returns true when such a symbol covers a sensible part of the icon.
function lightGlyph(data, w, h, mask) {
  let sum = 0;
  for (let p = 0; p < w * h; p++) {
    const i = p * 4;
    const lo = Math.min(data[i], data[i + 1], data[i + 2]);
    const hi = Math.max(data[i], data[i + 1], data[i + 2]);
    const v = data[i + 3] < 128 || hi - lo > 40 ? 0 : clamp01((lo - 200) / 40);
    mask[p] = Math.round(v * 255);
    sum += v;
  }
  dropEdgeParts(mask, w, h);
  const cov = sum / (w * h);
  if (cov >= 0.03 && cov <= 0.45) return true;
  mask.fill(0);
  return false;
}

// Clears every part of the mask that is connected to the outer 3% of the icon
function dropEdgeParts(mask, w, h) {
  const edge = Math.max(1, Math.round(Math.min(w, h) * 0.03));
  const seen = new Uint8Array(w * h);
  const stack = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= edge && y >= edge && x < w - edge && y < h - edge) continue;
      const p = y * w + x;
      if (mask[p] > 40 && !seen[p]) { seen[p] = 1; stack.push(p); }
    }
  }
  while (stack.length) {
    const p = stack.pop();
    mask[p] = 0;
    const x = p % w, y = (p - x) / w;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const q = ny * w + nx;
      if (!seen[q] && mask[q] > 40) { seen[q] = 1; stack.push(q); }
    }
  }
}

// data: RGBA bytes of a w×h icon. Returns
//   { ok, mask (alpha per pixel 0..255), coverage, bbox: [x0, y0, x1, y1], hue, reason }
// ok=false means "keep the original picture" (photo, artwork, or no clear symbol).
export function analyzeIcon(data, w, h) {
  const hue = iconHue(data, w, h);
  const n = w * h;
  const mask = new Uint8ClampedArray(n);
  const fail = (reason) => ({ ok: false, mask, coverage: 0, bbox: null, hue, reason });

  // Ring just inside the edges (skips rounded corners and anti-aliased borders)
  const inner = Math.round(Math.min(w, h) * 0.05);
  const outer = Math.round(Math.min(w, h) * 0.13);
  const ring = [];
  let ringAll = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dEdge = Math.min(x, y, w - 1 - x, h - 1 - y);
      if (dEdge < inner || dEdge > outer) continue;
      // skip the corner areas, which rounded icons leave empty or blended
      const cx = Math.min(x, w - 1 - x), cy = Math.min(y, h - 1 - y);
      if (cx < outer * 1.6 && cy < outer * 1.6) continue;
      ringAll++;
      const i = (y * w + x) * 4;
      if (data[i + 3] > 200) ring.push([x / w, y / h, data[i], data[i + 1], data[i + 2]]);
    }
  }

  let opaque = 0;
  for (let i = 0; i < n; i++) if (data[i * 4 + 3] > 128) opaque++;
  if (opaque < n * 0.05) return fail('empty');

  let transparentBg = false;
  if (ring.length < ringAll * 0.5) {
    // Transparent background: the symbol is the shape itself
    transparentBg = true;
    for (let i = 0; i < n; i++) mask[i] = data[i * 4 + 3];
  } else {
    // Robust plane: refit without the ring pixels that belong to the symbol (a big logo can reach the ring)
    let samples = ring;
    let planes = fitPlane(samples);
    const resid = (sm, pl) => sm.map(([x, y, r, g, b]) => Math.sqrt((r - (pl[0][0] + pl[0][1] * x + pl[0][2] * y)) ** 2 + (g - (pl[1][0] + pl[1][1] * x + pl[1][2] * y)) ** 2 + (b - (pl[2][0] + pl[2][1] * x + pl[2][2] * y)) ** 2));
    for (let it = 0; it < 3; it++) {
      const rs = resid(samples, planes);
      const med = [...rs].sort((a, b) => a - b)[Math.floor(rs.length / 2)];
      const keep = samples.filter((_, i) => rs[i] <= Math.max(14, med * 2.5));
      if (keep.length === samples.length || keep.length < ring.length * 0.45) break;
      samples = keep;
      planes = fitPlane(samples);
    }
    const rs = resid(samples, planes);
    const noise = Math.sqrt(rs.reduce((a, v) => a + v * v, 0) / rs.length);
    const pred = (x, y, k) => planes[k][0] + planes[k][1] * x + planes[k][2] * y;
    if (noise > 26 || samples.length < ring.length * 0.45) {
      // Busy background (a radial gradient, a photo): a white symbol on it can still be found
      if (!lightGlyph(data, w, h, mask)) return fail('busy-background');
    } else {
      const dist = new Float32Array(n);
      const values = [];
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = y * w + x;
          const i = p * 4;
          if (data[i + 3] < 128) continue;
          let d2 = 0;
          for (let k = 0; k < 3; k++) d2 += (data[i + k] - pred(x / w, y / h, k)) ** 2;
          dist[p] = Math.sqrt(d2);
          values.push(dist[p]);
        }
      }
      const t = Math.max(otsu(values, 442), noise * 3 + 24, 48);
      for (let p = 0; p < n; p++) {
        const a = data[p * 4 + 3] / 255;
        mask[p] = Math.round(255 * a * clamp01((dist[p] - (t - 14)) / 28));
      }
    }
    // Bits touching the outer edge are the icon's own border or rounded corners, not the symbol
    dropEdgeParts(mask, w, h);
  }
  void transparentBg;

  // Bounding box and how much of the icon the symbol covers
  let x0 = w, y0 = h, x1 = -1, y1 = -1, sum = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const m = mask[y * w + x];
      sum += m;
      if (m > 96) {
        if (x < x0) x0 = x;
        if (y < y0) y0 = y;
        if (x > x1) x1 = x;
        if (y > y1) y1 = y;
      }
    }
  }
  const coverage = sum / 255 / n;
  if (x1 < 0 || coverage < 0.012) return fail('no-symbol');
  if (coverage > 0.62) return fail('symbol-is-background');
  return { ok: true, mask, coverage, bbox: [x0, y0, x1 + 1, y1 + 1], hue, reason: null };
}

// The glyph as RGBA (white, alpha = mask), cropped to its box and centred in a size×size square
export function glyphImage(result, w, h, size = 96) {
  const out = new Uint8ClampedArray(size * size * 4);
  if (!result || !result.ok) return out;
  const [x0, y0, x1, y1] = result.bbox;
  const bw = x1 - x0, bh = y1 - y0;
  const scale = (size * 0.96) / Math.max(bw, bh);
  const ox = (size - bw * scale) / 2, oy = (size - bh * scale) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // bilinear sample of the mask
      const sx = (x + 0.5 - ox) / scale + x0 - 0.5, sy = (y + 0.5 - oy) / scale + y0 - 0.5;
      const ix = Math.floor(sx), iy = Math.floor(sy), fx = sx - ix, fy = sy - iy;
      const at = (xx, yy) => (xx < 0 || yy < 0 || xx >= w || yy >= h ? 0 : result.mask[yy * w + xx]);
      const a = at(ix, iy) * (1 - fx) * (1 - fy) + at(ix + 1, iy) * fx * (1 - fy) + at(ix, iy + 1) * (1 - fx) * fy + at(ix + 1, iy + 1) * fx * fy;
      const o = (y * size + x) * 4;
      out[o] = out[o + 1] = out[o + 2] = 255;
      out[o + 3] = Math.round(a);
    }
  }
  return out;
}
