'use strict';
// Skin catalog and theme.json formats. Pure functions only (no files, no network), so the same rules
// are used by the app, the tests and scripts/build-skins.mjs. Everything coming from a catalog or a
// package is treated as untrusted: unknown properties are rejected, every value is checked and
// normalised, and only documented theme properties ever reach the interface. See SKINS.md.

const CATALOG_VERSION = 1;
const THEME_SCHEMA = 1;

const CATEGORIES = ['windows', 'macos', 'gaming', 'minimal', 'futuristic'];
const TYPES = ['skin', 'wallpapers'];
const TIERS = ['free', 'pro'];
const FONTS = ['system', 'rounded', 'serif', 'mono'];
const TASKBAR_STYLES = ['transparent', 'solid', 'floating'];
const TASKBAR_LAYOUTS = ['center', 'start', 'dock'];
const TASKBAR_POSITIONS = ['bottom', 'top', 'left', 'right'];
const ICON_SHAPES = ['squircle', 'rounded', 'circle', 'square'];
// How every app icon is drawn: plain (as the app ships it), tile (on a coloured square), plate (raised,
// with a soft shadow and gloss), neon (glowing outline on a dark plate), mono (one tint colour), glass
const ICON_STYLES = ['plain', 'tile', 'plate', 'neon', 'mono', 'glass'];
// Drawn icons a skin can give by role; TT Desk knows which apps (on each phone brand) fill each role
const ICON_ROLES = [
  'phone', 'contacts', 'messages', 'camera', 'gallery', 'settings', 'files', 'browser', 'store', 'music',
  'video', 'clock', 'calculator', 'calendar', 'mail', 'maps', 'notes', 'weather', 'downloads', 'security',
];
const LAUNCHER_STYLES = ['panel', 'menu', 'fullscreen'];
const WINDOW_BUTTONS = ['default', 'windows', 'mac'];
const WINDOW_TITLES = ['start', 'center'];
const CLOCK_WIDGETS = ['analog', 'digital'];
// New in TT Desk 1.5 (themes that use them should set minAppVersion "1.5.0")
const MOTION_PRESETS = ['none', 'calm', 'smooth', 'snappy', 'playful'];
const WINDOW_ANIMATIONS = ['zoom', 'fade', 'slide', 'pop'];
const WINDOW_SHADOWS = ['none', 'soft', 'deep', 'glow'];
const WIDGET_CARDS = ['glass', 'solid', 'outline', 'neon', 'clear'];
const TASKBAR_MAXIMIZED = ['keep', 'solid'];
const VARIANT_MODES = ['light', 'dark'];
const FONT_ROLES = ['ui', 'display'];
// tile, neon, mono and glass icons: drawn in the skin's colors, or each app in its own color
const ICON_COLORS = ['theme', 'app'];
const COLOR_KEYS = [
  'accent', 'accent2', 'text', 'textSoft', 'glass', 'glassBorder', 'glassDark', 'glassDarkBorder',
  'taskbar', 'taskbarPanel', 'windowBar', 'windowBarText', 'desktopText', 'clockAccent',
  'iconPlate', 'iconGlow', 'iconTint', 'launcher',
  // New in 1.5: text and icons on the taskbar, dark glass panels and widgets (for light looks), and
  // text in the Start menu (for a dark menu)
  'panelText', 'launcherText',
];

// Package layout: theme.json + these folders. Only images inside them, a few text files at the root.
const PACKAGE_DIRS = ['assets', 'wallpapers', 'icons', 'preview'];
// Folders a package may add; fonts/ holds WOFF2 web fonts only (data, never code)
const OPTIONAL_DIRS = ['fonts'];
const IMAGE_EXT = ['.png', '.jpg', '.jpeg', '.webp'];
const FONT_EXT = ['.woff2'];
const ROOT_TEXT_FILES = ['license', 'license.txt', 'license.md', 'readme.md', 'readme.txt', 'notice.txt'];
// Written by archivers, never extracted
const IGNORED_NAMES = ['.ds_store', 'thumbs.db', 'desktop.ini'];
const IGNORED_DIRS = ['__macosx'];
// Named in the error so authors know why their package was refused
const EXECUTABLE_EXT = [
  '.js', '.mjs', '.cjs', '.ts', '.exe', '.dll', '.so', '.dylib', '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.vbs',
  '.com', '.scr', '.msi', '.app', '.jar', '.py', '.pyc', '.rb', '.pl', '.php', '.html', '.htm', '.svg', '.xml', '.apk',
  '.node', '.wasm', '.command', '.lnk', '.reg', '.dmg', '.pkg', '.asar', '.css',
];
const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;

const LIMITS = {
  catalogBytes: 1024 * 1024,
  catalogSkins: 500,
  externalSources: 50,
  packageBytes: 40 * 1024 * 1024,
  previewBytes: 4 * 1024 * 1024,
  themeBytes: 64 * 1024,
  zipEntries: 400,
  fileBytes: 25 * 1024 * 1024,
  totalBytes: 120 * 1024 * 1024,
  pathLength: 160,
  wallpapers: 40,
  iconOverrides: 64,
  fontBytes: 3 * 1024 * 1024,
};

const ID_RE = /^[a-z0-9](?:[a-z0-9-]|\.(?=[a-z0-9])){2,62}$/;
const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const SHA_RE = /^[a-f0-9]{64}$/;
const PKG_RE = /^(?:__mirror__|[A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z0-9_]+){1,20})$/;
const TAG_RE = /^[a-z0-9][a-z0-9 -]{0,23}$/;
const HEX_RE = /^#(?:[0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const RGB_RE = /^rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(0|1|0?\.\d{1,3}|1\.0{1,3}))?\s*\)$/;

class SkinError extends Error {
  constructor(code, message) {
    super(`[${code}] ${message}`);
    this.code = code;
    this.detail = message;
  }
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function fail(code, msg) {
  throw new SkinError(code, msg);
}

function onlyKeys(obj, allowed, where) {
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) fail('theme-invalid', `Unsupported property "${k}" in ${where}`);
}

// Plain text from a catalog or theme: no control characters, trimmed, length-limited.
function cleanText(v, max) {
  if (typeof v !== 'string') return '';
  // eslint-disable-next-line no-control-regex
  return v.replace(/[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

// "Name" or { "en": "Name", "ar": "الاسم" }
function localized(v, max, required, what) {
  const out = {};
  if (typeof v === 'string') out.en = cleanText(v, max);
  else if (isObj(v)) {
    for (const lang of ['en', 'ar']) if (typeof v[lang] === 'string') out[lang] = cleanText(v[lang], max);
  }
  if (!out.en && out.ar) out.en = out.ar;
  if (required && !out.en) fail('catalog-invalid', `missing ${what}`);
  return out;
}

function httpsUrl(v, what, code = 'not-https') {
  if (typeof v !== 'string' || v.length > 2048) fail(code, `${what} is not a valid address`);
  let u;
  try {
    u = new URL(v);
  } catch {
    fail(code, `${what} is not a valid address`);
  }
  if (u.protocol !== 'https:') fail('not-https', `${what} must use https://`);
  if (u.username || u.password || !u.hostname) fail(code, `${what} is not allowed`);
  return u.href;
}

// A catalog may give a package or preview as a path relative to the catalog itself
// ("packages/x.ttskin"), so the same catalog works from main, a branch, a commit or a fork.
// Relative paths must stay inside the catalog's folder: no leading "/", no "." or ".." segments,
// no query, fragment or escapes. Anything with a scheme is checked as a full address.
const SCHEME_RE = /^[a-z][a-z0-9+.-]*:/i;
const REL_PATH_RE = /^[A-Za-z0-9_~-][A-Za-z0-9._~-]*(\/[A-Za-z0-9_~-][A-Za-z0-9._~-]*)*$/;
function catalogUrl(v, what, baseUrl) {
  if (typeof v === 'string' && !SCHEME_RE.test(v)) {
    if (!baseUrl) fail('catalog-invalid', `${what} is a relative path but the catalog has no address`);
    if (v.length > 512 || !REL_PATH_RE.test(v) || v.split('/').some((seg) => /^\.+$/.test(seg))) {
      fail('catalog-invalid', `${what} must be a plain path inside the catalog folder`);
    }
    return httpsUrl(new URL(v, httpsUrl(baseUrl, 'catalog address')).href, what);
  }
  return httpsUrl(v, what);
}

function compareVersions(a, b) {
  const pa = String(a || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const pb = String(b || '0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d > 0 ? 1 : -1;
  }
  return 0;
}

// ------------------------------------------------------------------------------------------ catalog
function parseCatalogEntry(e, defaults = {}) {
  if (!isObj(e)) fail('catalog-invalid', 'entry is not an object');
  if (typeof e.id !== 'string' || !ID_RE.test(e.id)) fail('catalog-invalid', 'invalid id');
  const type = e.type === undefined ? 'skin' : e.type;
  if (!TYPES.includes(type)) fail('catalog-invalid', `unknown type "${cleanText(String(type), 20)}"`);
  if (typeof e.version !== 'string' || !VERSION_RE.test(e.version)) fail('catalog-invalid', 'invalid version');
  if (!CATEGORIES.includes(e.category)) fail('catalog-invalid', 'unknown category');
  const tier = e.tier === undefined ? 'free' : e.tier;
  if (!TIERS.includes(tier)) fail('catalog-invalid', 'tier must be free or pro');
  const minApp = e.minAppVersion === undefined ? '0.0.0' : e.minAppVersion;
  if (typeof minApp !== 'string' || !VERSION_RE.test(minApp)) fail('catalog-invalid', 'invalid minAppVersion');

  const author = isObj(e.author) ? e.author : { name: e.author };
  const authorName = cleanText(author.name, 60);
  if (!authorName) fail('catalog-invalid', 'missing author');
  if (!isObj(e.license) || !cleanText(e.license.name, 60)) fail('catalog-invalid', 'missing license name');

  let download = null;
  let sha256 = null;
  if (e.download !== undefined && e.download !== null) {
    download = catalogUrl(e.download, 'download', defaults.baseUrl);
    if (typeof e.sha256 !== 'string' || !SHA_RE.test(e.sha256.toLowerCase())) fail('catalog-invalid', 'missing or invalid sha256');
    sha256 = e.sha256.toLowerCase();
  } else if (tier === 'free') fail('catalog-invalid', 'free skin without a download');

  let size = null;
  if (e.size !== undefined) {
    if (!Number.isInteger(e.size) || e.size <= 0) fail('catalog-invalid', 'invalid size');
    if (e.size > LIMITS.packageBytes) fail('too-large', 'package is larger than the allowed size');
    size = e.size;
  }
  const tags = Array.isArray(e.tags)
    ? [...new Set(e.tags.map((t) => cleanText(String(t), 24).toLowerCase()).filter((t) => TAG_RE.test(t)))].slice(0, 12)
    : [];
  const src = isObj(e.source) ? e.source : {};
  return {
    id: e.id,
    type,
    name: localized(e.name, 60, true, 'name'),
    description: localized(e.description, 600, false),
    author: { name: authorName, url: author.url ? safeUrl(author.url) : null },
    version: e.version,
    category: e.category,
    tags,
    featured: e.featured === true,
    preview: catalogUrl(e.preview, 'preview', defaults.baseUrl),
    download,
    sha256,
    size,
    license: { name: cleanText(e.license.name, 60), url: e.license.url ? safeUrl(e.license.url) : null },
    minAppVersion: minApp,
    tier,
    source: {
      name: cleanText(src.name, 60) || defaults.sourceName || '',
      url: src.url ? safeUrl(src.url) : defaults.sourceUrl || null,
    },
  };
}

// Optional links (author page, license): dropped instead of failing the whole entry
function safeUrl(v) {
  try {
    return httpsUrl(v, 'link');
  } catch {
    return null;
  }
}

function parseExternalSource(s) {
  if (!isObj(s)) fail('catalog-invalid', 'source is not an object');
  if (typeof s.id !== 'string' || !ID_RE.test(s.id)) fail('catalog-invalid', 'invalid source id');
  const type = s.type === 'skins' ? 'skins' : 'wallpapers';
  return {
    id: s.id,
    type,
    name: localized(s.name, 60, true, 'source name'),
    description: localized(s.description, 300, false),
    url: httpsUrl(s.url, 'source link'),
  };
}

// Parses a catalog. Invalid entries are skipped (and reported in `rejected`) so one bad skin never
// hides the others; a catalog that is not a TT Desk catalog at all is an error.
// `baseUrl` is the address the catalog was read from: relative package and preview paths resolve
// against it (a copy read from disk passes the address it was originally downloaded from).
function parseCatalog(json, { sourceName = '', sourceUrl = null, baseUrl = null } = {}) {
  let data = json;
  if (typeof json === 'string' || Buffer.isBuffer(json)) {
    if (json.length > LIMITS.catalogBytes) fail('too-large', 'catalog is too large');
    try {
      data = JSON.parse(String(json));
    } catch {
      fail('catalog-invalid', 'the catalog is not valid JSON');
    }
  }
  if (!isObj(data) || !Number.isInteger(data.catalogVersion)) fail('catalog-invalid', 'not a TT Desk skin catalog');
  if (data.catalogVersion > CATALOG_VERSION) fail('catalog-newer', 'this catalog needs a newer TT Desk');
  if (data.catalogVersion < 1) fail('catalog-invalid', 'unknown catalog version');
  if (!Array.isArray(data.skins)) fail('catalog-invalid', 'catalog has no skins list');
  const name = cleanText(data.name, 60) || sourceName;
  const defaults = { sourceName: name, sourceUrl, baseUrl };
  const skins = [];
  const rejected = [];
  const seen = new Set();
  for (const raw of data.skins.slice(0, LIMITS.catalogSkins)) {
    try {
      const s = parseCatalogEntry(raw, defaults);
      if (seen.has(s.id)) throw new SkinError('catalog-invalid', 'duplicate id');
      seen.add(s.id);
      skins.push(s);
    } catch (err) {
      rejected.push({ id: isObj(raw) && typeof raw.id === 'string' ? cleanText(raw.id, 64) : '?', reason: err.detail || err.message });
    }
  }
  const externalSources = [];
  for (const raw of (Array.isArray(data.externalSources) ? data.externalSources : []).slice(0, LIMITS.externalSources)) {
    try {
      externalSources.push(parseExternalSource(raw));
    } catch (err) {
      rejected.push({ id: isObj(raw) && typeof raw.id === 'string' ? cleanText(raw.id, 64) : '?', reason: err.detail || err.message });
    }
  }
  return {
    catalogVersion: data.catalogVersion,
    name,
    updated: cleanText(data.updated, 32),
    skins,
    externalSources,
    rejected,
  };
}

// ------------------------------------------------------------------------------------------ theme.json
function color(v, where) {
  if (typeof v !== 'string') fail('theme-invalid', `${where} must be a color`);
  const s = v.trim();
  if (HEX_RE.test(s)) return s.toLowerCase();
  const m = RGB_RE.exec(s);
  if (m && [m[1], m[2], m[3]].every((n) => Number(n) <= 255)) {
    return m[4] === undefined ? `rgb(${m[1]}, ${m[2]}, ${m[3]})` : `rgba(${m[1]}, ${m[2]}, ${m[3]}, ${Number(m[4])})`;
  }
  fail('theme-invalid', `${where} is not a supported color (use #rrggbb or rgba(r, g, b, a))`);
}

function int(v, min, max, where) {
  if (!Number.isFinite(v)) fail('theme-invalid', `${where} must be a number`);
  return Math.round(Math.min(max, Math.max(min, v)));
}

function oneOf(v, list, where) {
  if (!list.includes(v)) fail('theme-invalid', `${where} must be one of: ${list.join(', ')}`);
  return v;
}

// Relative path of a file inside the package, e.g. "wallpapers/night.jpg" (or "fonts/x.woff2")
function assetPath(v, folders, where) {
  if (typeof v !== 'string' || !v || v.length > LIMITS.pathLength) fail('theme-invalid', `${where} is not a valid file path`);
  if (!/^[A-Za-z0-9_\-./]+$/.test(v)) fail('theme-invalid', `${where} may only use letters, numbers, - _ . and /`);
  const parts = v.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) fail('theme-invalid', `${where} is not a valid file path`);
  if (!folders.includes(parts[0]) || parts.length < 2) fail('theme-invalid', `${where} must be inside ${folders.join('/ or ')}/`);
  const ext = extname(v);
  if (parts[0] === 'fonts') {
    if (!FONT_EXT.includes(ext)) fail('type-not-allowed', `${where} must be a WOFF2 font`);
    return v;
  }
  if (!IMAGE_EXT.includes(ext)) fail('type-not-allowed', `${where} must be a PNG, JPEG or WebP image`);
  return v;
}

function extname(p) {
  const base = String(p).split('/').pop().toLowerCase();
  const i = base.lastIndexOf('.');
  return i > 0 ? base.slice(i) : '';
}

function validateAppearance(a) {
  if (!isObj(a)) fail('theme-invalid', 'appearance must be an object');
  onlyKeys(a, ['colors', 'radius', 'blur', 'font', 'fonts', 'motion', 'variants', 'taskbar', 'icons', 'launcher', 'windows', 'widgets'], 'appearance');
  const out = {};
  if (a.colors !== undefined) out.colors = validateColors(a.colors, 'appearance.colors');
  if (a.fonts !== undefined) {
    if (!isObj(a.fonts)) fail('theme-invalid', 'appearance.fonts must be an object');
    onlyKeys(a.fonts, FONT_ROLES, 'appearance.fonts');
    out.fonts = {};
    for (const [role, file] of Object.entries(a.fonts)) out.fonts[role] = assetPath(file, ['fonts'], `appearance.fonts.${role}`);
  }
  if (a.motion !== undefined) {
    if (!isObj(a.motion)) fail('theme-invalid', 'appearance.motion must be an object');
    onlyKeys(a.motion, ['preset', 'windows'], 'appearance.motion');
    out.motion = {};
    if (a.motion.preset !== undefined) out.motion.preset = oneOf(a.motion.preset, MOTION_PRESETS, 'appearance.motion.preset');
    if (a.motion.windows !== undefined) out.motion.windows = oneOf(a.motion.windows, WINDOW_ANIMATIONS, 'appearance.motion.windows');
  }
  if (a.variants !== undefined) {
    if (!isObj(a.variants)) fail('theme-invalid', 'appearance.variants must be an object');
    onlyKeys(a.variants, VARIANT_MODES, 'appearance.variants');
    out.variants = {};
    for (const [mode, v] of Object.entries(a.variants)) {
      const where = `appearance.variants.${mode}`;
      if (!isObj(v)) fail('theme-invalid', `${where} must be an object`);
      onlyKeys(v, ['colors', 'wallpaper'], where);
      out.variants[mode] = {};
      if (v.colors !== undefined) out.variants[mode].colors = validateColors(v.colors, `${where}.colors`);
      if (v.wallpaper !== undefined) out.variants[mode].wallpaper = assetPath(v.wallpaper, ['wallpapers'], `${where}.wallpaper`);
    }
  }
  if (a.radius !== undefined) {
    if (!isObj(a.radius)) fail('theme-invalid', 'appearance.radius must be an object');
    onlyKeys(a.radius, ['window'], 'appearance.radius');
    out.radius = {};
    if (a.radius.window !== undefined) out.radius.window = int(a.radius.window, 0, 28, 'appearance.radius.window');
  }
  if (a.blur !== undefined) out.blur = int(a.blur, 0, 40, 'appearance.blur');
  if (a.font !== undefined) out.font = oneOf(a.font, FONTS, 'appearance.font');
  if (a.taskbar !== undefined) {
    if (!isObj(a.taskbar)) fail('theme-invalid', 'appearance.taskbar must be an object');
    onlyKeys(a.taskbar, ['style', 'layout', 'height', 'position', 'maximized'], 'appearance.taskbar');
    out.taskbar = {};
    if (a.taskbar.style !== undefined) out.taskbar.style = oneOf(a.taskbar.style, TASKBAR_STYLES, 'appearance.taskbar.style');
    if (a.taskbar.layout !== undefined) out.taskbar.layout = oneOf(a.taskbar.layout, TASKBAR_LAYOUTS, 'appearance.taskbar.layout');
    if (a.taskbar.height !== undefined) out.taskbar.height = int(a.taskbar.height, 48, 76, 'appearance.taskbar.height');
    if (a.taskbar.position !== undefined) out.taskbar.position = oneOf(a.taskbar.position, TASKBAR_POSITIONS, 'appearance.taskbar.position');
    if (a.taskbar.maximized !== undefined) out.taskbar.maximized = oneOf(a.taskbar.maximized, TASKBAR_MAXIMIZED, 'appearance.taskbar.maximized');
  }
  if (a.icons !== undefined) {
    if (!isObj(a.icons)) fail('theme-invalid', 'appearance.icons must be an object');
    onlyKeys(a.icons, ['shape', 'style', 'color', 'symbols', 'start', 'apps', 'roles'], 'appearance.icons');
    out.icons = {};
    if (a.icons.shape !== undefined) out.icons.shape = oneOf(a.icons.shape, ICON_SHAPES, 'appearance.icons.shape');
    if (a.icons.style !== undefined) out.icons.style = oneOf(a.icons.style, ICON_STYLES, 'appearance.icons.style');
    if (a.icons.color !== undefined) out.icons.color = oneOf(a.icons.color, ICON_COLORS, 'appearance.icons.color');
    if (a.icons.symbols !== undefined) {
      if (typeof a.icons.symbols !== 'boolean') fail('theme-invalid', 'appearance.icons.symbols must be true or false');
      out.icons.symbols = a.icons.symbols;
    }
    if (a.icons.roles !== undefined) {
      if (!isObj(a.icons.roles)) fail('theme-invalid', 'appearance.icons.roles must be an object');
      onlyKeys(a.icons.roles, ICON_ROLES, 'appearance.icons.roles');
      out.icons.roles = {};
      for (const [role, file] of Object.entries(a.icons.roles)) out.icons.roles[role] = assetPath(file, ['icons'], `appearance.icons.roles.${role}`);
    }
    if (a.icons.start !== undefined) out.icons.start = assetPath(a.icons.start, ['icons'], 'appearance.icons.start');
    if (a.icons.apps !== undefined) {
      if (!isObj(a.icons.apps)) fail('theme-invalid', 'appearance.icons.apps must be an object');
      const entries = Object.entries(a.icons.apps);
      if (entries.length > LIMITS.iconOverrides) fail('theme-invalid', 'too many icon overrides');
      out.icons.apps = {};
      for (const [pkg, file] of entries) {
        if (!PKG_RE.test(pkg)) fail('theme-invalid', `"${cleanText(pkg, 40)}" is not an Android package name`);
        out.icons.apps[pkg] = assetPath(file, ['icons'], `appearance.icons.apps.${pkg}`);
      }
    }
  }
  if (a.launcher !== undefined) {
    if (!isObj(a.launcher)) fail('theme-invalid', 'appearance.launcher must be an object');
    onlyKeys(a.launcher, ['style'], 'appearance.launcher');
    out.launcher = {};
    if (a.launcher.style !== undefined) out.launcher.style = oneOf(a.launcher.style, LAUNCHER_STYLES, 'appearance.launcher.style');
  }
  if (a.windows !== undefined) {
    if (!isObj(a.windows)) fail('theme-invalid', 'appearance.windows must be an object');
    onlyKeys(a.windows, ['buttons', 'title', 'border', 'shadow'], 'appearance.windows');
    out.windows = {};
    if (a.windows.buttons !== undefined) out.windows.buttons = oneOf(a.windows.buttons, WINDOW_BUTTONS, 'appearance.windows.buttons');
    if (a.windows.title !== undefined) out.windows.title = oneOf(a.windows.title, WINDOW_TITLES, 'appearance.windows.title');
    if (a.windows.border !== undefined) {
      const b = a.windows.border;
      if (!isObj(b)) fail('theme-invalid', 'appearance.windows.border must be an object');
      onlyKeys(b, ['width', 'color'], 'appearance.windows.border');
      out.windows.border = {};
      if (b.width !== undefined) out.windows.border.width = int(b.width, 0, 3, 'appearance.windows.border.width');
      if (b.color !== undefined) out.windows.border.color = color(b.color, 'appearance.windows.border.color');
    }
    if (a.windows.shadow !== undefined) out.windows.shadow = oneOf(a.windows.shadow, WINDOW_SHADOWS, 'appearance.windows.shadow');
  }
  if (a.widgets !== undefined) {
    if (!isObj(a.widgets)) fail('theme-invalid', 'appearance.widgets must be an object');
    onlyKeys(a.widgets, ['clock', 'card', 'radius'], 'appearance.widgets');
    out.widgets = {};
    if (a.widgets.clock !== undefined) out.widgets.clock = oneOf(a.widgets.clock, CLOCK_WIDGETS, 'appearance.widgets.clock');
    if (a.widgets.card !== undefined) out.widgets.card = oneOf(a.widgets.card, WIDGET_CARDS, 'appearance.widgets.card');
    if (a.widgets.radius !== undefined) out.widgets.radius = int(a.widgets.radius, 0, 32, 'appearance.widgets.radius');
  }
  return out;
}

function validateColors(c, where) {
  if (!isObj(c)) fail('theme-invalid', `${where} must be an object`);
  onlyKeys(c, COLOR_KEYS, where);
  const out = {};
  for (const [k, v] of Object.entries(c)) out[k] = color(v, `${where}.${k}`);
  return out;
}

function validateWallpaper(w, where) {
  if (!isObj(w)) fail('theme-invalid', `${where} must be an object`);
  onlyKeys(w, ['file', 'dark', 'name'], where);
  return {
    file: assetPath(w.file, ['wallpapers'], `${where}.file`),
    dark: w.dark === true,
    name: localized(w.name, 40, false),
  };
}

// Validates and normalises theme.json. Throws SkinError with a readable message on the first problem.
function validateTheme(json) {
  let t = json;
  if (typeof json === 'string' || Buffer.isBuffer(json)) {
    if (json.length > LIMITS.themeBytes) fail('theme-invalid', 'theme.json is too large');
    try {
      t = JSON.parse(String(json));
    } catch {
      fail('theme-invalid', 'theme.json is not valid JSON');
    }
  }
  if (!isObj(t)) fail('theme-invalid', 'theme.json must contain an object');
  onlyKeys(t, ['schemaVersion', 'id', 'type', 'name', 'version', 'author', 'description', 'license', 'minAppVersion', 'appearance', 'wallpaper', 'wallpapers', 'preview'], 'theme.json');
  if (t.schemaVersion !== THEME_SCHEMA) fail('theme-invalid', `schemaVersion must be ${THEME_SCHEMA}`);
  if (typeof t.id !== 'string' || !ID_RE.test(t.id)) fail('theme-invalid', 'invalid id');
  if (typeof t.version !== 'string' || !VERSION_RE.test(t.version)) fail('theme-invalid', 'invalid version');
  const type = oneOf(t.type === undefined ? 'skin' : t.type, TYPES, 'type');
  const minApp = t.minAppVersion === undefined ? '0.0.0' : t.minAppVersion;
  if (typeof minApp !== 'string' || !VERSION_RE.test(minApp)) fail('theme-invalid', 'invalid minAppVersion');
  const name = localized(t.name, 60, false);
  if (!name.en) fail('theme-invalid', 'missing name');
  const out = {
    schemaVersion: THEME_SCHEMA,
    id: t.id,
    type,
    name,
    version: t.version,
    author: cleanText(isObj(t.author) ? t.author.name : t.author, 60),
    description: localized(t.description, 600, false),
    license: cleanText(t.license, 60),
    minAppVersion: minApp,
    appearance: {},
    wallpaper: null,
    wallpapers: [],
    preview: null,
  };
  if (type === 'skin') {
    if (t.appearance === undefined) fail('theme-invalid', 'a skin needs an "appearance" section');
    out.appearance = validateAppearance(t.appearance);
  } else if (t.appearance !== undefined) fail('theme-invalid', 'a wallpaper pack cannot change the appearance');
  if (t.wallpaper !== undefined) out.wallpaper = validateWallpaper(t.wallpaper, 'wallpaper');
  if (t.wallpapers !== undefined) {
    if (!Array.isArray(t.wallpapers)) fail('theme-invalid', 'wallpapers must be a list');
    if (t.wallpapers.length > LIMITS.wallpapers) fail('theme-invalid', 'too many wallpapers');
    out.wallpapers = t.wallpapers.map((w, i) => validateWallpaper(w, `wallpapers[${i}]`));
  }
  if (type === 'wallpapers' && !out.wallpapers.length) fail('theme-invalid', 'a wallpaper pack needs a "wallpapers" list');
  if (t.preview !== undefined) out.preview = assetPath(t.preview, ['preview'], 'preview');
  return out;
}

// Every file a theme points at, so the validator can check they exist and are real images
function themeFiles(theme) {
  const files = new Set();
  const a = theme.appearance || {};
  if (a.icons && a.icons.start) files.add(a.icons.start);
  if (a.icons && a.icons.apps) Object.values(a.icons.apps).forEach((f) => files.add(f));
  if (a.icons && a.icons.roles) Object.values(a.icons.roles).forEach((f) => files.add(f));
  if (a.fonts) Object.values(a.fonts).forEach((f) => files.add(f));
  if (a.variants) Object.values(a.variants).forEach((v) => v.wallpaper && files.add(v.wallpaper));
  if (theme.wallpaper) files.add(theme.wallpaper.file);
  theme.wallpapers.forEach((w) => files.add(w.file));
  if (theme.preview) files.add(theme.preview);
  return [...files];
}

// ------------------------------------------------------------------------------------------ package paths
// Decides what happens to one path inside a skin package: { action: 'dir'|'file'|'skip' } or a SkinError.
function classifyPackagePath(name) {
  if (typeof name !== 'string' || !name) fail('zip-unsafe', 'empty file name');
  if (name.length > LIMITS.pathLength + 1) fail('zip-unsafe', 'a file name is too long');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\\:*?"<>|]/.test(name)) fail('zip-unsafe', `unsafe file name "${cleanText(name, 60)}"`);
  if (name.startsWith('/') || /^[A-Za-z]:/.test(name)) fail('zip-unsafe', 'absolute paths are not allowed');
  const isDir = name.endsWith('/');
  const parts = (isDir ? name.slice(0, -1) : name).split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') fail('zip-unsafe', `path traversal is not allowed ("${cleanText(name, 60)}")`);
    if (WINDOWS_RESERVED.test(p) || /[. ]$/.test(p)) fail('zip-unsafe', `"${cleanText(p, 40)}" is not a valid file name on Windows`);
  }
  const lower = parts.map((p) => p.toLowerCase());
  if (IGNORED_DIRS.includes(lower[0]) || IGNORED_NAMES.includes(lower[lower.length - 1]) || lower[lower.length - 1].startsWith('._')) return { action: 'skip' };
  const known = (d) => PACKAGE_DIRS.includes(d) || OPTIONAL_DIRS.includes(d);
  if (isDir) {
    if (!known(lower[0])) fail('type-not-allowed', `folder "${cleanText(parts[0], 40)}" is not part of the skin format`);
    if (parts.length > 4) fail('zip-unsafe', 'folders are nested too deep');
    return { action: 'dir', parts };
  }
  const ext = extname(name);
  if (EXECUTABLE_EXT.includes(ext)) fail('type-not-allowed', `"${cleanText(parts[parts.length - 1], 60)}" is a program, script or web file, which skins can never contain`);
  if (parts.length === 1) {
    if (lower[0] === 'theme.json' || ROOT_TEXT_FILES.includes(lower[0])) return { action: 'file', parts, text: true };
    fail('type-not-allowed', `"${cleanText(parts[0], 60)}" is not allowed at the top of a skin package`);
  }
  if (!known(lower[0])) fail('type-not-allowed', `folder "${cleanText(parts[0], 40)}" is not part of the skin format`);
  if (parts.length > 5) fail('zip-unsafe', 'folders are nested too deep');
  if (lower[0] === 'fonts') {
    if (!FONT_EXT.includes(ext)) fail('type-not-allowed', `"${cleanText(parts[parts.length - 1], 60)}" is not a WOFF2 font (the fonts/ folder holds fonts only)`);
    return { action: 'file', parts, text: false, font: true };
  }
  if (!IMAGE_EXT.includes(ext)) fail('type-not-allowed', `"${cleanText(parts[parts.length - 1], 60)}" is not a PNG, JPEG or WebP image`);
  return { action: 'file', parts, text: false };
}

// Real image type from the first bytes, so a renamed program is never served as a picture
function imageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

// Real font type from the first bytes: only WOFF2 ("wOF2") is accepted
function fontType(buf) {
  if (!buf || buf.length < 12) return null;
  return buf.toString('latin1', 0, 4) === 'wOF2' ? 'font/woff2' : null;
}

function typeMatchesExt(type, file) {
  const ext = extname(file);
  if (type === 'font/woff2') return ext === '.woff2';
  return (type === 'image/png' && ext === '.png') || (type === 'image/jpeg' && (ext === '.jpg' || ext === '.jpeg')) || (type === 'image/webp' && ext === '.webp');
}

module.exports = {
  CATALOG_VERSION,
  THEME_SCHEMA,
  CATEGORIES,
  TYPES,
  TIERS,
  FONTS,
  TASKBAR_STYLES,
  TASKBAR_LAYOUTS,
  TASKBAR_POSITIONS,
  ICON_SHAPES,
  ICON_STYLES,
  ICON_ROLES,
  LAUNCHER_STYLES,
  WINDOW_BUTTONS,
  WINDOW_TITLES,
  CLOCK_WIDGETS,
  MOTION_PRESETS,
  WINDOW_ANIMATIONS,
  WINDOW_SHADOWS,
  WIDGET_CARDS,
  TASKBAR_MAXIMIZED,
  VARIANT_MODES,
  FONT_ROLES,
  ICON_COLORS,
  COLOR_KEYS,
  PACKAGE_DIRS,
  OPTIONAL_DIRS,
  IMAGE_EXT,
  FONT_EXT,
  LIMITS,
  ID_RE,
  SkinError,
  parseCatalog,
  parseCatalogEntry,
  validateTheme,
  themeFiles,
  classifyPackagePath,
  imageType,
  fontType,
  typeMatchesExt,
  httpsUrl,
  compareVersions,
  cleanText,
};
