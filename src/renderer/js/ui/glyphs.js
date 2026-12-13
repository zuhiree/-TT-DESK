// Themed app icons in the interface: when a skin draws icons as neon, tiles, ink or glass, every app
// icon on screen (Start menu, desktop, taskbar, search, notifications) is redrawn from its symbol.
// The symbol is found once per icon (iconglyph.js) and cached; icons whose symbol cannot be found
// cleanly (photos, game artwork) keep their own picture on the skin's plate.
import { analyzeIcon, glyphImage } from '../iconglyph.js';
import { dd } from '../bridge.js';
import { on } from '../store.js';
import { setGlyphProvider } from '../icons.js';

const SIZE = 96;
const cache = new Map(); // icon key -> { glyph: dataURL|null, hue: number|null }
const waiting = new Map(); // icon key -> Promise
const queue = [];
let running = 0;
let observer = null;

// The same app icon is shown with different ?v= values: cache by address without the query
const keyOf = (src) => String(src || '').replace(/\?.*$/, '');

export function glyphsActive() {
  return typeof document !== 'undefined' && document.body && document.body.classList.contains('skin-glyphs');
}

function markup(entry, key) {
  if (!entry || !entry.glyph) return '';
  const hue = Number.isFinite(entry.hue) ? `--app-h:${entry.hue};` : '';
  const k = String(key).replace(/["<>&]/g, '');
  return `<i class="app-glyph${hue ? ' has-hue' : ''}" data-key="${k}" style="--glyph:url(${entry.glyph});${hue}" aria-hidden="true"><b><i></i></b></i>`;
}

// Extra markup for an app icon whose symbol is already known (used while rendering, so icons shown
// again appear themed at once)
export function cachedGlyphHtml(src) {
  const key = keyOf(src);
  return markup(cache.get(key), key);
}

// The themed symbol after this icon, if it belongs to the icon's current picture; a stale one is removed
function glyphAfter(img, key) {
  const next = img.nextElementSibling;
  if (!next || !next.classList.contains('app-glyph')) return null;
  if (next.dataset.key === key.replace(/["<>&]/g, '')) return next;
  next.remove();
  return null;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('icon not readable'));
    img.src = url;
  });
}

// RGBA pixels of an icon at 96×96. Icons served by the app (ddicon://) cannot be read by the page,
// so the main process sends a small copy (apps:icon-data); data: and page-relative icons are read here.
async function pixels(src, pkg) {
  let url = src;
  if (!/^data:image\//.test(src) && !src.startsWith(location.origin) && !/^(\.\.?\/|[a-z0-9_-]+\/)/i.test(src)) {
    url = pkg ? await dd.invoke('apps:icon-data', pkg).catch(() => null) : null;
    if (!url) return null;
  }
  const img = await loadImage(url);
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0, SIZE, SIZE);
  return g.getImageData(0, 0, SIZE, SIZE).data;
}

function toDataUrl(rgba) {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  c.getContext('2d').putImageData(new ImageData(rgba, SIZE, SIZE), 0, 0);
  return c.toDataURL('image/png');
}

async function compute(src, pkg) {
  try {
    const data = await pixels(src, pkg);
    if (!data) return { glyph: null, hue: null };
    const r = analyzeIcon(data, SIZE, SIZE);
    return { glyph: r.ok ? toDataUrl(glyphImage(r, SIZE, SIZE, SIZE)) : null, hue: r.hue };
  } catch {
    return { glyph: null, hue: null };
  }
}

function pump() {
  while (running < 3 && queue.length) {
    const { key, src, pkg, resolve } = queue.shift();
    running++;
    compute(src, pkg)
      .then((entry) => {
        cache.set(key, entry);
        resolve(entry);
        decorate(key);
      })
      .finally(() => {
        running--;
        waiting.delete(key);
        // Let the interface breathe between icons
        setTimeout(pump, 0);
      });
  }
}

function request(src, pkg) {
  const key = keyOf(src);
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (waiting.has(key)) return waiting.get(key);
  const p = new Promise((resolve) => queue.push({ key, src, pkg, resolve }));
  waiting.set(key, p);
  pump();
  return p;
}

// Pictures a skin gives as finished icons or as symbols are never analysed
const ICON_IMGS = 'img.app-img:not(.skin-icon):not(.skin-sym)';

// Adds the themed symbol next to every icon with this address that does not have it yet
function decorate(key) {
  const entry = cache.get(key);
  if (!entry || !entry.glyph) return;
  for (const img of document.querySelectorAll(ICON_IMGS)) {
    if (keyOf(img.getAttribute('src')) !== key || glyphAfter(img, key)) continue;
    img.insertAdjacentHTML('afterend', markup(entry, key));
  }
}

function scan(root = document) {
  if (!glyphsActive()) return;
  const imgs = root.querySelectorAll ? root.querySelectorAll(ICON_IMGS) : [];
  for (const img of imgs) {
    const src = img.getAttribute('src');
    if (!src) continue;
    const key = keyOf(src);
    if (glyphAfter(img, key)) continue;
    if (cache.has(key)) decorate(key);
    else request(src, img.dataset.pkg || '');
  }
}

export function initGlyphs() {
  if (observer || typeof MutationObserver !== 'function') return;
  setGlyphProvider(cachedGlyphHtml);
  let pending = false;
  const later = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      scan();
    });
  };
  observer = new MutationObserver((records) => {
    if (!glyphsActive()) return;
    for (const r of records) {
      if (r.addedNodes.length || (r.type === 'attributes' && r.target.matches && r.target.matches(ICON_IMGS))) {
        later();
        return;
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });
  on('skin-changed', later);
  later();
}

// for tests and screenshots
export function _glyphCache() {
  return cache;
}
