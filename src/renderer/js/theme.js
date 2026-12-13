// ThemeEngine: turns the active skin (already validated by the main process) into CSS variables and
// a few body classes. Values are checked again here, so even a bad value can never inject CSS:
// colors must match #hex / rgb() / rgba(), files must be skin addresses, everything else is an
// enum or a clamped number. Removing the skin removes every variable and class it added.
//
// Also the look settings that work with every skin (and with no skin): light/dark for skins that
// have both looks, the glass level (clear ... tinted), and the computer's "reduce transparency".
import { setIconOverrides } from './icons.js';
import { state, on, emit } from './store.js';

// Glass-like colors are set as "-base" variables; app.css derives the real ones from them, so the
// glass level can make them clearer or more solid without touching the skin's values.
const COLOR_VARS = {
  accent: '--accent',
  accent2: '--accent-2',
  text: '--text',
  textSoft: '--text-soft',
  glass: '--glass-base',
  glassBorder: '--glass-border',
  glassDark: '--glass-dark-base',
  glassDarkBorder: '--glass-dark-border',
  taskbar: '--skin-taskbar-base',
  taskbarPanel: '--skin-tb-panel-base',
  windowBar: '--skin-wbar',
  windowBarText: '--skin-wbar-text',
  desktopText: '--skin-desk-text',
  clockAccent: '--skin-clock',
  iconPlate: '--skin-icon-plate',
  iconGlow: '--skin-icon-glow',
  iconTint: '--skin-icon-tint',
  launcher: '--skin-launcher-base',
  panelText: '--skin-panel-text',
  launcherText: '--skin-launcher-text',
};
const BASE_STACK = 'system-ui, -apple-system, "Segoe UI", "SF Pro Text", Roboto, "SF Arabic", "Geeza Pro", Tahoma, sans-serif';
const FONT_STACKS = {
  rounded: '"SF Pro Rounded", ui-rounded, "Nunito", "Varela Round", system-ui, -apple-system, "Segoe UI", Roboto, "SF Arabic", "Geeza Pro", Tahoma, sans-serif',
  serif: 'ui-serif, "New York", Georgia, "Times New Roman", "SF Arabic", "Geeza Pro", serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Cascadia Mono", "SF Arabic", "Geeza Pro", monospace',
};
const ICON_RADIUS = { squircle: '24%', rounded: '16%', circle: '50%', square: '9%' };
// Durations and easing of every animation, per motion preset
export const MOTION = {
  none: { fast: '0.01s', med: '0.01s', slow: '0.01s', ease: 'linear' },
  calm: { fast: '0.2s', med: '0.34s', slow: '0.5s', ease: 'cubic-bezier(0.22, 1, 0.36, 1)' },
  smooth: { fast: '0.15s', med: '0.22s', slow: '0.36s', ease: 'cubic-bezier(0.2, 0.8, 0.2, 1)' },
  snappy: { fast: '0.09s', med: '0.13s', slow: '0.2s', ease: 'cubic-bezier(0.3, 0.9, 0.4, 1)' },
  playful: { fast: '0.16s', med: '0.3s', slow: '0.45s', ease: 'cubic-bezier(0.34, 1.56, 0.64, 1)' },
};
const WIN_ANIM = { zoom: 'win-in', fade: 'win-fade', slide: 'win-slide', pop: 'win-pop' };
const SHADOWS = {
  none: '0 0 0 0 transparent',
  soft: '0 12px 34px rgba(0, 0, 0, 0.28)',
  deep: '0 30px 80px rgba(0, 0, 0, 0.55), 0 8px 20px rgba(0, 0, 0, 0.3)',
  glow: '0 0 34px color-mix(in srgb, var(--accent) 55%, transparent), 0 18px 50px rgba(0, 0, 0, 0.45)',
};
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
  card: ['solid', 'outline', 'neon', 'clear'], // 'glass' is the default look
  mode: ['light', 'dark'],
};
const GLYPH_STYLES = ['tile', 'plate', 'neon', 'mono', 'glass'];
const ROLE_KEYS = ['phone', 'contacts', 'messages', 'camera', 'gallery', 'settings', 'files', 'browser', 'store', 'music',
  'video', 'clock', 'calculator', 'calendar', 'mail', 'maps', 'notes', 'weather', 'downloads', 'security'];
const COLOR_RE = /^(#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(?:,\s*(?:0|1|0?\.\d{1,3}|1\.0{1,3}))?\s*\))$/i;
// ddicon://skin/... (installed) or ddicon://trial/... (live preview) in the app; a same-origin
// relative path in the browser demo
const URL_RE = /^(ddicon:\/\/(skin|trial)\/[A-Za-z0-9%._\-/]+(\?v=[A-Za-z0-9%._-]*)?|(\.\.\/)*skins\/[A-Za-z0-9._\-/]+)$/;
const FONT_URL_RE = /\/fonts\/[A-Za-z0-9%._-]+\.woff2(\?|$)/;

let applied = { vars: [], classes: [] };
let current = null;
let fontFaces = [];

const okColor = (v) => typeof v === 'string' && COLOR_RE.test(v.trim());
const okUrl = (v) => typeof v === 'string' && URL_RE.test(v);
const num = (v, min, max) => (Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : null);
const abs = (u) => new URL(u, document.baseURI).href;
const media = (q) => (typeof matchMedia === 'function' ? matchMedia(q) : null);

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
  for (const f of fontFaces) document.fonts.delete(f);
  fontFaces = [];
  current = null;
}

// ------------------------------------------------------------------------------- look settings
// The computer asks for less transparency (Windows: Transparency effects off; macOS: Reduce transparency)
export function reducedTransparency() {
  const m = media('(prefers-reduced-transparency: reduce)');
  return !!(m && m.matches);
}

// 0 = clearest, 50 = as designed, 100 = solid. Returns the two factors app.css uses:
// alpha' = (alpha + (1 - alpha) * up) * down. Clear glass never goes below 35% of its design
// opacity, so text stays readable.
export function glassFactors(level, reduce = false) {
  if (reduce) return { up: 1, down: 1 };
  const l = Number.isFinite(level) ? Math.min(100, Math.max(0, level)) : 50;
  return { up: Math.max(0, l - 50) / 50, down: 0.35 + (0.65 * Math.min(l, 50)) / 50 };
}

function applyGlass() {
  const reduce = reducedTransparency();
  const { up, down } = glassFactors(Number(state.settings && state.settings.glassLevel), reduce);
  setVar('--g-up', String(Number(up.toFixed(3))));
  setVar('--g-down', String(Number(down.toFixed(3))));
  if (reduce) addClass('reduce-transparency');
}

// 'light' or 'dark' for a skin that has both looks: the user's choice, else the computer's
export function effectiveMode(settings = state.settings) {
  const m = settings && settings.skinMode;
  if (ENUMS.mode.includes(m)) return m;
  const dark = media('(prefers-color-scheme: dark)');
  return dark && dark.matches ? 'dark' : 'light';
}

function variantOf(skin) {
  const v = skin && skin.appearance && skin.appearance.variants;
  if (!v || typeof v !== 'object') return null;
  const mode = effectiveMode();
  return v[mode] && typeof v[mode] === 'object' ? { mode, ...v[mode] } : { mode };
}

function loadFont(family, url) {
  if (typeof FontFace !== 'function' || !okUrl(url) || !FONT_URL_RE.test(url)) return false;
  try {
    // One variable WOFF2 file covers every weight the interface uses (see SKINS.md)
    const face = new FontFace(family, `url("${abs(url)}") format("woff2")`, { display: 'swap', weight: '100 900' });
    document.fonts.add(face);
    face.load().catch(() => {}); // a broken font simply falls back to the next one in the stack
    fontFaces.push(face);
    return true;
  } catch {
    return false;
  }
}

// Relative luminance of a hex or rgb()/rgba() colour below 0.35 (other colour forms count as light)
export function isDark(color) {
  const c = String(color).trim().toLowerCase();
  let rgb = null;
  const hex = /^#([0-9a-f]{3,8})$/.exec(c);
  if (hex) {
    const h = hex[1];
    if (h.length === 3 || h.length === 4) rgb = [0, 1, 2].map((i) => parseInt(h[i] + h[i], 16));
    else if (h.length === 6 || h.length === 8) rgb = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
  } else {
    const m = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/.exec(c);
    if (m) rgb = [m[1], m[2], m[3]].map(Number);
  }
  if (!rgb || rgb.some((v) => !Number.isFinite(v))) return false;
  const [r, g, b] = rgb.map((v) => {
    const x = Math.min(255, v) / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 0.35;
}

// ------------------------------------------------------------------------------- apply
export function applyTheme(skin) {
  resetTheme();
  applyGlass();
  if (!skin || !skin.appearance) return;
  const a = skin.appearance;
  current = skin;
  addClass('skin-active');
  const variant = variantOf(skin);
  const colors = { ...(a.colors || {}), ...((variant && variant.colors) || {}) };
  for (const [key, cssVar] of Object.entries(COLOR_VARS)) {
    if (okColor(colors[key])) setVar(cssVar, colors[key].trim());
  }
  if (variant) addClass(`skin-mode-${variant.mode}`);
  // Start menu text: its search box and section titles follow it
  if (okColor(colors.launcherText)) {
    const c = colors.launcherText.trim();
    setVar('--skin-launcher-soft', `color-mix(in srgb, ${c} 62%, transparent)`);
    setVar('--skin-dsearch-text', c);
    setVar('--skin-dsearch-bg', `color-mix(in srgb, ${c} 9%, transparent)`);
    // dark names on a light full-screen launcher get a light halo instead of a dark shadow
    if (isDark(c)) setVar('--skin-fs-shadow', '0 1px 2px rgba(255, 255, 255, 0.45)');
  }
  // pictures on dark icon plates are not multiplied into the plate (it would turn them black)
  if (okColor(colors.iconPlate) && isDark(colors.iconPlate)) addClass('skin-plate-dark');
  const r = a.radius ? num(a.radius.window, 0, 28) : null;
  if (r !== null) setVar('--radius', `${r}px`);
  const blur = num(a.blur, 0, 40);
  if (blur !== null) setVar('--skin-blur', `${blur}px`);

  // Fonts: the skin's own WOFF2 fonts first, then its font style, then the system font
  const stack = FONT_STACKS[a.font] || BASE_STACK;
  const fonts = a.fonts || {};
  if (loadFont('TTSkinUI', fonts.ui)) setVar('--skin-font', `"TTSkinUI", ${stack}`);
  else if (FONT_STACKS[a.font]) setVar('--skin-font', stack);
  if (loadFont('TTSkinDisplay', fonts.display)) setVar('--skin-font-display', `"TTSkinDisplay", ${fontFaces.length > 1 ? '"TTSkinUI", ' : ''}${stack}`);

  // Motion: one preset for every animation, and how windows open
  const motion = a.motion || {};
  const m = MOTION[motion.preset];
  if (m) {
    setVar('--motion-fast', m.fast);
    setVar('--motion-med', m.med);
    setVar('--motion-slow', m.slow);
    setVar('--ease-out', m.ease);
  }
  if (WIN_ANIM[motion.windows]) setVar('--win-anim', WIN_ANIM[motion.windows]);

  const tb = a.taskbar || {};
  if (ENUMS.style.includes(tb.style)) addClass(`skin-tb-${tb.style}`);
  if (ENUMS.layout.includes(tb.layout) && tb.layout !== 'dock') addClass(`skin-tb-${tb.layout}`);
  if (tb.maximized === 'solid') addClass('skin-tb-maxsolid');
  const h = num(tb.height, 48, 76);
  if (h !== null) setVar('--tb-h', `${h}px`);
  const ic = a.icons || {};
  if (ENUMS.shape.includes(ic.shape)) setVar('--icon-radius', ICON_RADIUS[ic.shape]);
  if (okUrl(ic.start)) {
    // url() inside a CSS variable resolves against the stylesheet, so pass an absolute address
    setVar('--skin-start-icon', `url("${abs(ic.start)}")`);
    addClass('skin-has-start');
  }
  if (ENUMS.iconStyle.includes(ic.style)) addClass(`skin-ic-${ic.style}`);
  // Every app icon is redrawn from its symbol in these styles (ui/glyphs.js), in the skin's color or
  // in each app's own color (the default for neon and plate)
  if (GLYPH_STYLES.includes(ic.style)) {
    addClass('skin-glyphs');
    if (ic.color === 'app' || (ic.color === undefined && (ic.style === 'neon' || ic.style === 'plate'))) addClass('skin-iccolor-app');
  }
  const overrides = {};
  for (const [pkg, url] of Object.entries(ic.apps || {})) if (okUrl(url)) overrides[pkg] = url;
  const roles = {};
  for (const [role, url] of Object.entries(ic.roles || {})) if (ROLE_KEYS.includes(role) && okUrl(url)) roles[role] = url;
  // Symbols are only drawn in the styles that redraw icons; otherwise they are shown as pictures
  setIconOverrides(overrides, roles, ic.symbols === true && GLYPH_STYLES.includes(ic.style));
  const ln = a.launcher || {};
  if (ENUMS.launcher.includes(ln.style) && ln.style !== 'panel') addClass(`skin-launcher-${ln.style}`);
  const wn = a.windows || {};
  if (ENUMS.buttons.includes(wn.buttons)) addClass(`skin-win-${wn.buttons}`);
  if (wn.title === 'center') addClass('skin-wtitle-center');
  if (wn.border) {
    const bw = num(wn.border.width, 0, 3);
    if (bw !== null) setVar('--win-border-w', `${bw}px`);
    if (okColor(wn.border.color)) setVar('--win-border-c', wn.border.color.trim());
  }
  if (SHADOWS[wn.shadow]) setVar('--win-shadow', SHADOWS[wn.shadow]);
  const wg = a.widgets || {};
  if (ENUMS.card.includes(wg.card)) addClass(`skin-wcard-${wg.card}`);
  const wr = num(wg.radius, 0, 32);
  if (wr !== null) {
    setVar('--widget-radius', `${wr}px`);
    addClass('skin-wradius');
  }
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

// Does the skin have a light and a dark look? (the settings show the light/dark choice then)
export function skinHasVariants(skin = current) {
  const v = skin && skin.appearance && skin.appearance.variants;
  return !!(v && typeof v === 'object' && Object.keys(v).length);
}

// The wallpaper of the skin's light or dark look, when the skin's own wallpaper is in use
function variantWallpaper(skin) {
  const v = variantOf(skin);
  return v && okUrl(v.wallpaper) ? { url: v.wallpaper, dark: v.mode === 'dark' } : null;
}

// Wallpaper chosen from a skin or a wallpaper pack: { url, dark } or null.
// While a skin is being previewed, its own wallpaper is shown.
export function skinWallpaper(active) {
  if (state.skinTrial) {
    const t = state.skinTrial;
    const tw = variantWallpaper(t) || (t.wallpaper && okUrl(t.wallpaper.url) ? { url: t.wallpaper.url, dark: !!t.wallpaper.dark } : null);
    if (tw) return tw;
  }
  const w = active && active.wallpaper;
  if (!(w && okUrl(w.url))) return null;
  // The skin's main wallpaper follows its light/dark look; other wallpapers stay as chosen
  const s = state.settings || {};
  const skin = active.skin;
  // (the main process says which file it resolved; it may have replaced one an update removed)
  const chosen = w.file ? { id: w.id, file: w.file } : s.skinWallpaper;
  if (skin && skin.wallpaper && chosen && chosen.id === skin.id && chosen.file === skin.wallpaper.file) {
    const vw = variantWallpaper(skin);
    if (vw) return vw;
  }
  return { url: w.url, dark: !!w.dark };
}

// Localised text from a catalog or theme: { en, ar } or a string
export function loc(v, lang) {
  if (!v) return '';
  if (typeof v === 'string') return v;
  return v[lang] || v.en || '';
}

// Re-applies the look when something it depends on changes: the light/dark or glass setting, the
// computer's dark mode or transparency setting. Also marks a maximized window (for skins whose
// taskbar turns solid then).
let lookKey = '';
export function initLook() {
  const reapply = () => {
    applyTheme(state.skinTrial || (state.skinActive && state.skinActive.skin) || null);
    emit('skin-changed', state.skinActive);
  };
  lookKey = `${state.settings.skinMode}|${state.settings.glassLevel}`;
  on('settings', (s) => {
    const k = `${s.skinMode}|${s.glassLevel}`;
    if (k !== lookKey) {
      lookKey = k;
      reapply();
    }
  });
  for (const q of ['(prefers-color-scheme: dark)', '(prefers-reduced-transparency: reduce)']) {
    const m = media(q);
    if (m && m.addEventListener) m.addEventListener('change', reapply);
  }
  on('windows-changed', () => {
    document.body.classList.toggle('has-maximized', !!document.querySelector('.dwin.maximized:not(.minimized):not(.closing)'));
  });
}
