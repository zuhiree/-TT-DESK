'use strict';
// TT Desk Gaming T07 — which settings TT Desk's window may change, and to what.
// The window (renderer) only gets the keys below, each with a checked value. Everything else — the paths of the
// programs TT Desk runs (adbPath, serverPath, scrcpyPath), the custom wallpaper file, and any key not listed — can only
// be set by the main process itself (file pickers, wallpaper:choose). A refused key is dropped, never saved.

const PKG = /^[A-Za-z][A-Za-z0-9_]*(\.[A-Za-z0-9_]+)+$/; // Android package name
const SPECIAL = /^__[a-z]+__$/; // TT Desk's own desktop items, e.g. __mirror__
const SERIAL = /^[\x21-\x7e]{1,200}$/; // adb serials: USB ids, ip:port, mDNS names — printable, no spaces
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_LIST = 300;
const MAX_LAYOUT = 500;
const MAX_TESTS = 1000;
const GAME_CONSOLES = ['ps2', 'ps3', 'xbox', 'x360'];

const oneOf = (values) => (v) => (values.includes(v) ? { value: v } : null);
const bool = (v) => (typeof v === 'boolean' ? { value: v } : null);
const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const safeKey = (k) => typeof k === 'string' && k.length > 0 && k.length <= 2048 && !FORBIDDEN_KEYS.has(k);
const itemId = (s) => typeof s === 'string' && s.length <= 255 && (PKG.test(s) || SPECIAL.test(s));
const fraction = (n) => (typeof n === 'number' && Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : null);

function numberIn(values) {
  return (v) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    return typeof n === 'number' && values.includes(n) ? { value: n } : null;
  };
}

function intRange(min, max) {
  return (v) => {
    const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v;
    if (typeof n !== 'number' || !Number.isFinite(n)) return null;
    return { value: Math.min(max, Math.max(min, Math.round(n))) };
  };
}

function idList(v) {
  if (!Array.isArray(v) || v.length > MAX_LIST || !v.every(itemId)) return null;
  return { value: [...new Set(v)] };
}

function layout(keyOk) {
  return (v) => {
    if (!isPlainObject(v)) return null;
    const keys = Object.keys(v);
    if (keys.length > MAX_LAYOUT) return null;
    const out = {};
    for (const k of keys) {
      const p = v[k];
      if (!safeKey(k) || !keyOk(k) || !isPlainObject(p)) return null;
      const x = fraction(p.x);
      const y = fraction(p.y);
      if (x === null || y === null) return null;
      out[k] = { x, y };
    }
    return { value: out };
  };
}

function widgets(v) {
  if (!isPlainObject(v)) return null;
  const out = {};
  for (const [k, on] of Object.entries(v)) {
    if (!['search', 'clock', 'media'].includes(k) || typeof on !== 'boolean') return null;
    out[k] = on;
  }
  return { value: out };
}

// gamingTests: "<serial>|<console>|<path on the device>" -> { result: 'works' | 'fails', emulator, at }
function gamingTests(v) {
  if (!isPlainObject(v)) return null;
  const keys = Object.keys(v);
  if (keys.length > MAX_TESTS) return null;
  const out = {};
  for (const k of keys) {
    const r = v[k];
    const [serial, consoleId, ...rest] = String(k).split('|');
    if (!safeKey(k) || !SERIAL.test(serial) || !GAME_CONSOLES.includes(consoleId) || !rest.join('|')) return null;
    if (!isPlainObject(r) || !['works', 'fails'].includes(r.result)) return null;
    if (!(r.emulator === null || r.emulator === undefined || (typeof r.emulator === 'string' && /^[a-z0-9]{1,32}$/.test(r.emulator)))) return null;
    if (typeof r.at !== 'string' || r.at.length > 40 || Number.isNaN(Date.parse(r.at))) return null;
    out[k] = { result: r.result, emulator: r.emulator || null, at: r.at };
  }
  return { value: out };
}

// gamingEmulators: console -> the emulator id the user prefers ('' = automatic)
function gamingEmulators(v) {
  if (!isPlainObject(v)) return null;
  const out = {};
  for (const [k, id] of Object.entries(v)) {
    if (!GAME_CONSOLES.includes(k) || typeof id !== 'string' || !/^[a-z0-9]{0,32}$/.test(id)) return null;
    out[k] = id;
  }
  return { value: out };
}

const RULES = {
  lang: oneOf(['', 'en', 'ar']),
  wallpaper: oneOf(['petals', 'aurora', 'dusk', 'ocean', 'custom']),
  uiScale: numberIn([0.85, 1, 1.2]),
  startFullscreen: bool,
  windowPreset: oneOf(['phone', 'tablet', 'desktop']),
  flexDisplay: bool,
  imePolicy: oneOf(['hide', 'local', 'fallback']),
  keepAppsOnClose: bool,
  videoCodec: oneOf(['h264', 'h265']),
  bitRateMbps: intRange(1, 50),
  maxFps: numberIn([30, 60, 90, 120]),
  mirrorMaxSize: numberIn([0, 1024, 1280, 1600, 1920]),
  audioOnConnect: bool,
  audioDup: bool,
  stayAwake: bool,
  keepActive: bool,
  screenOffOnConnect: bool,
  fetchIcons: bool,
  gameHints: bool,
  openMode: oneOf(['window', 'native']),
  widgets,
  pinnedTaskbar: idList,
  pinnedDesktop: idList,
  desktopLayout: layout((k) => k.length <= 255 && (PKG.test(k) || SPECIAL.test(k))),
  widgetLayout: layout((k) => ['search', 'clock', 'media'].includes(k)),
  lastSerial: (v) => (v === '' || (typeof v === 'string' && SERIAL.test(v)) ? { value: v } : null),
  // T09a: the live overlay (text drawn by the window; position and size from fixed lists)
  liveOverlay: (v) => {
    if (!isPlainObject(v) || Object.keys(v).some((k) => !['enabled', 'text', 'position', 'size'].includes(k))) return null;
    if (typeof v.enabled !== 'boolean' || typeof v.text !== 'string' || v.text.length > 60 || /[\u0000-\u001f\u007f]/.test(v.text)) return null;
    if (!['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'].includes(v.position) || !['s', 'm', 'l'].includes(v.size)) return null;
    return { value: { enabled: v.enabled, text: v.text, position: v.position, size: v.size } };
  },
  gamingTests,
  gamingEmulators,
};

// Keys only the main process sets (listed so the refusal reason is clear in logs and tests)
const MAIN_ONLY = ['adbPath', 'serverPath', 'scrcpyPath', 'ffmpegPath', 'customWallpaper', 'appMaxSize'];

/**
 * Checks a settings change coming from the window.
 * @returns {{ accepted: object, refused: string[] }} accepted holds only allowed keys with checked values;
 *   refused lists the key names that were dropped (never their values — they may be paths).
 */
function checkSettingsPatch(patch) {
  const accepted = {};
  const refused = [];
  if (!isPlainObject(patch)) return { accepted, refused: patch == null ? [] : ['(not an object)'] };
  for (const key of Object.keys(patch)) {
    const rule = Object.prototype.hasOwnProperty.call(RULES, key) ? RULES[key] : null;
    const r = rule ? rule(patch[key]) : null;
    if (r) accepted[key] = r.value;
    else refused.push(String(key).slice(0, 64));
  }
  return { accepted, refused };
}

const MAX_PROFILE_BYTES = 256 * 1024;

/** Checks a game-controls profile write from the window: key = Android package (or TT Desk item), value = plain data. */
function checkProfile(key, profile) {
  if (typeof key !== 'string' || key.length > 300 || FORBIDDEN_KEYS.has(key) || !/^[\x21-\x7e]+$/.test(key)) return false;
  if (profile === null || profile === undefined) return true;
  if (!isPlainObject(profile)) return false;
  let json;
  try {
    json = JSON.stringify(profile);
  } catch {
    return false;
  }
  return json.length <= MAX_PROFILE_BYTES && !/"(__proto__|constructor|prototype)"\s*:/.test(json);
}

/** The only custom wallpaper file TT Desk serves: <userData>/wallpaper.<png|jpg|jpeg|webp> (made by wallpaper:choose). */
function isOwnWallpaper(file, userDataDir) {
  if (!file || typeof file !== 'string' || !userDataDir) return false;
  const path = require('path');
  return path.dirname(path.resolve(file)) === path.resolve(userDataDir) && /^wallpaper\.(png|jpe?g|webp)$/i.test(path.basename(file));
}

module.exports = { checkSettingsPatch, checkProfile, isOwnWallpaper, RULES, MAIN_ONLY, isPlainObject };
