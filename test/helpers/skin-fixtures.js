'use strict';
// Builders for skin store tests: tiny real images, valid packages and catalogs, and a fake fetch.
const zlib = require('zlib');
const crypto = require('crypto');
const { createZip, crc32 } = require('../../scripts/lib/zip-writer');

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

// A real w×h PNG filled with one color
function png(w = 2, h = 2, rgb = [40, 120, 220]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: w }, () => rgb).flat())]);
  const raw = Buffer.concat(Array.from({ length: h }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// A buffer with a real WOFF2 signature (the validator checks the signature, not the font tables)
function woff2(size = 64) {
  const b = Buffer.alloc(size, 0);
  b.write('wOF2', 0, 'latin1');
  return b;
}

function theme(over = {}) {
  return {
    schemaVersion: 1,
    id: 'test.ocean',
    type: 'skin',
    name: { en: 'Ocean', ar: 'المحيط' },
    version: '1.0.0',
    author: 'Tester',
    license: 'CC0-1.0',
    minAppVersion: '1.0.0',
    appearance: {
      colors: { accent: '#1e90ff', taskbar: 'rgba(10, 20, 30, 0.6)' },
      radius: { window: 12 },
      blur: 20,
      font: 'rounded',
      taskbar: { style: 'floating', layout: 'center', height: 60 },
      icons: { shape: 'circle', start: 'icons/start.png', apps: { 'com.android.settings': 'icons/settings.png' } },
    },
    wallpaper: { file: 'wallpapers/main.png', dark: true },
    preview: 'preview/preview.png',
    ...over,
  };
}

// Entries of a valid package; `extra` adds or replaces entries
function packageEntries(t = theme(), extra = []) {
  const base = [
    { name: 'theme.json', data: JSON.stringify(t, null, 2) },
    { name: 'assets/', dir: true },
    { name: 'wallpapers/', dir: true },
    { name: 'icons/', dir: true },
    { name: 'preview/', dir: true },
    { name: 'wallpapers/main.png', data: png(4, 3, [10, 30, 60]) },
    { name: 'icons/start.png', data: png(2, 2, [255, 255, 255]) },
    { name: 'icons/settings.png', data: png(2, 2, [90, 90, 90]) },
    { name: 'preview/preview.png', data: png(4, 3, [20, 40, 80]) },
    { name: 'LICENSE.txt', data: 'CC0' },
  ];
  const names = new Set(extra.map((e) => e.name));
  return [...base.filter((e) => !names.has(e.name)), ...extra];
}

function makePackage(t, extra) {
  return createZip(packageEntries(t, extra));
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

function catalogEntry(pkg, over = {}) {
  return {
    id: 'test.ocean',
    type: 'skin',
    name: { en: 'Ocean', ar: 'المحيط' },
    description: { en: 'Blue and calm' },
    author: { name: 'Tester', url: 'https://example.com' },
    version: '1.0.0',
    category: 'minimal',
    tags: ['blue', 'Calm'],
    featured: true,
    preview: 'https://cdn.example.com/ocean.png',
    download: 'https://cdn.example.com/ocean-1.0.0.ttskin',
    sha256: pkg ? sha256(pkg) : '0'.repeat(64),
    size: pkg ? pkg.length : 100,
    license: { name: 'CC0 1.0', url: 'https://creativecommons.org/publicdomain/zero/1.0/' },
    minAppVersion: '1.0.0',
    tier: 'free',
    source: { name: 'Test catalog', url: 'https://example.com' },
    ...over,
  };
}

// fake fetch: routes = { url: Buffer | { status, body, headers, url, chunk } }
function fakeFetch(routes, log = []) {
  return async (url, init = {}) => {
    log.push(url);
    const r = routes[url];
    if (!r) return new Response('missing', { status: 404 });
    const spec = Buffer.isBuffer(r) || typeof r === 'string' ? { body: r } : r;
    if (spec.throw) throw new Error(spec.throw);
    const body = Buffer.from(spec.body || '');
    const size = spec.chunk || 4096;
    let i = 0;
    const stream = new ReadableStream({
      async pull(ctrl) {
        if (init.signal && init.signal.aborted) return ctrl.error(new Error('aborted'));
        if (spec.delay) await new Promise((res) => setTimeout(res, spec.delay));
        if (i >= body.length) return ctrl.close();
        ctrl.enqueue(new Uint8Array(body.subarray(i, i + size)));
        i += size;
      },
    });
    const headers = { 'content-length': String(body.length), ...(spec.headers || {}) };
    if (spec.noLength) delete headers['content-length'];
    const res = new Response(stream, { status: spec.status || 200, headers });
    Object.defineProperty(res, 'url', { value: spec.url || url });
    return res;
  };
}

module.exports = { png, woff2, theme, packageEntries, makePackage, sha256, catalogEntry, fakeFetch, createZip };
