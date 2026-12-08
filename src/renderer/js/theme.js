// ThemeEngine: turns the active skin (already validated by the main process) into CSS variables and
// a few body classes. Values are checked again here, so even a bad value can never inject CSS:
// colors must match #hex / rgb() / rgba(), images must be skin addresses, everything else is an
// enum or a clamped number. Removing the skin removes every variable and class it added.
import { setIconOverrides } from './icons.js';

const COLOR_VARS = {
  accent: '--accent',
  accent2: '--accent-2',
  text: '--text',
  textSoft: '--text-soft',
  glass: '--glass',
  glassBorder: '--glass-border',
  glassDark: '--glass-dark',
  glassDarkBorder: '--glass-dark-border',
  taskbar: '--skin-taskbar',
  taskbarPanel: '--skin-tb-panel',
  windowBar: '--skin-wbar',
  windowBarText: '--skin-wbar-text',
  desktopText: '--skin-desk-text',
  clockAccent: '--skin-clock',
  iconPlate: '--skin-icon-plate',
  iconGlow: '--skin-icon-glow',
  iconTint: '--skin-icon-tint',
  launcher: '--skin-launcher',
};
const FONT_STACKS = {
  rounded: '"SF Pro Rounded", ui-rounded, "Nunito", "Varela Round", system-ui, -apple-system, "Segoe UI", Roboto, "SF Arabic", "Geeza Pro", Tahoma, sans-serif',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", "SF Arabic", "Geeza Pro", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Cascadia Mono", "SF Arabic", "Geeza Pro", monospace',
};
const ICON_RADIUS = { squircle: '24%', rounded: '16%', circle: '50%', square: '9%' };
const ENUMS = {
  style: ['transparent', 'solid', 'floating'],
  layout: ['center', 'start', 'dock'],
  position: ['bottom', 'top', 'left', 'right'],
  shape: Object.keys(ICON_RADIUS),
  iconStyle: ['tile', 'plate', 'neon', 'mono', 'glass'], // 'plain' adds nothing
  launcher: ['panel', 'menu', 'fullscreen'],
  buttons: ['windows', 'mac'],
  title: ['start', 'center'],
  clock: ['analog', 'digital'],
};
const ROLE_KEYS = ['phone', 'contacts', 'messages', 'camera', 'gallery', 'settings', 'files', 'browser', 'store', 'music',
  'video', 'clock', 'calculator', 'calendar', 'mail', 'maps', 'notes', 'weather', 'downloads', 'security'];
const COLOR_RE = /^(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d{1,3}|1\.0{1,3}))?\s*\))$/i;
// ddicon://skin/... in the app; a same-origin relative path in the browser demo
const URL_RE = /^(ddicon:\/\/skin\/[A-Za-z0-9%._\-/]+(\?v=[A-Za-z0-9%._-]*)?|(\.\.\/)*skins\/[A-Za-z0-9._\-/]+)$/;

let applied = { vars: [], classes: [] };
let current = null;

const okColor = (v) => typeof v === 'string' && COLOR_RE.test(v.trim());
const okUrl = (v) => typeof v === 'string' && URL_RE.test(v);
const num = (v, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);

function setVar(name, value) {
  document.documentElement.style.setProperty(name, value);
  applied.vars.push(name);
}

function addClass(c) {
  document.body.classList.add(c);
  applied.classes.push(c);
}

export function resetTheme() {
  for (const v of applied.vars) document.documentElement.style.removeProperty(v);
  for (const c of applied.classes) document.body.classList.remove(c);
  applied = { vars: [], classes: [] };
  setIconOverrides({}, {});
  current = null;
}

export function applyTheme(skin) {
  resetTheme();
  if (!skin || !skin.appearance) return;
  const a = skin.appearance;
  current = skin;
  addClass('skin-active');
  for (const [key, cssVar] of Object.entries(COLOR_VARS)) {
    if (a.colors && okColor(a.colors[key])) setVar(cssVar, a.colors[key].trim());
  }
  const r = a.radius ? num(a.radius.window, 0, 28) : null;
  if (r !== null) setVar('--radius', `${r}px`);
  const blur = num(a.blur, 0, 40);
  if (blur !== null) setVar('--skin-blur', `${blur}px`);
  if (FONT_STACKS[a.font]) setVar('--skin-font', FONT_STACKS[a.font]);
  const tb = a.taskbar || {};
  if (ENUMS.style.includes(tb.style)) addClass(`skin-tb-${tb.style}`);
  if (ENUMS.layout.includes(tb.layout) && tb.layout !== 'dock') addClass(`skin-tb-${tb.layout}`);
  const h = num(tb.height, 48, 76);
  if (h !== null) setVar('--tb-h', `${h}px`);
  const ic = a.icons || {};
  if (ENUMS.shape.includes(ic.shape)) setVar('--icon-radius', ICON_RADIUS[ic.shape]);
  if (okUrl(ic.start)) {
    // url() inside a CSS variable resolves against the stylesheet, so pass an absolute address
    setVar('--skin-start-icon', `url("${new URL(ic.start, document.baseURI).href}")`);
    addClass('skin-has-start');
  }
  if (ENUMS.iconStyle.includes(ic.style)) addClass(`skin-ic-${ic.style}`);
  const overrides = {};
  for (const [pkg, url] of Object.entries(ic.apps || {})) if (okUrl(url)) overrides[pkg] = url;
  const roles = {};
  for (const [role, url] of Object.entries(ic.roles || {})) if (ROLE_KEYS.includes(role) && okUrl(url)) roles[role] = url;
  setIconOverrides(overrides, roles);
  const ln = a.launcher || {};
  if (ENUMS.launcher.includes(ln.style) && ln.style !== 'panel') addClass(`skin-launcher-${ln.style}`);
  const wn = a.windows || {};
  if (ENUMS.buttons.includes(wn.buttons)) addClass(`skin-win-${wn.buttons}`);
  if (wn.title === 'center') addClass('skin-wtitle-center');
}

export function currentSkin() {
  return current;
}

// What the skin chose for things the user can also set (taskbar position, desktop clock): the user's
// own choice wins, then the skin's, then TT Desk's default
export function skinChoice(key) {
  const a = (current && current.appearance) || {};
  if (key === 'taskbarPosition') return ENUMS.position.includes(a.taskbar?.position) ? a.taskbar.position : null;
  if (key === 'taskbarLayout') return ENUMS.layout.includes(a.taskbar?.layout) ? a.taskbar.layout : null;
  if (key === 'clockWidget') return ENUMS.clock.includes(a.widgets?.clock) ? a.widgets.clock : null;
  return null;
}

// Wallpaper chosen from a skin or a wallpaper pack: { url, dark } or null
export function skinWallpaper(active) {
  const w = active && active.wallpaper;
  return w && okUrl(w.url) ? { url: w.url, dark: !!w.dark } : null;
}

// Localised text from a catalog or theme: { en, ar } or a string
export function loc(v, lang) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  return v[lang] || v.en || '';
}
