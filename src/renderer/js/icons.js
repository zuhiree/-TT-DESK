// Stroke icons (24x24, drawn for TT Desk) and fallback app icons.
const P = {
  grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  home: '<circle cx="12" cy="12" r="7"/>',
  recents: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  power: '<path d="M12 3v8"/><path d="M6.3 7.3a8 8 0 1 0 11.4 0"/>',
  volUp: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/><path d="M19 6a8.5 8.5 0 0 1 0 12"/>',
  volDown: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 9.5a3.5 3.5 0 0 1 0 5"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7"/>',
  speakerOff: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9l5 6M22 9l-5 6"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20a2 2 0 0 0 4 0"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M4.2 6.5l2.6 1.5M17.2 16l2.6 1.5M4.2 17.5l2.6-1.5M17.2 8l2.6-1.5"/><circle cx="12" cy="12" r="7"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
  shrink: '<path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/>',
  minimize: '<path d="M6 12h12"/>',
  maximize: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
  restore: '<rect x="5" y="8" width="11" height="11" rx="2"/><path d="M8 8V5h11v11h-3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4l.5 4a2.5 2.5 0 0 1-4.5 1.6L15 16H9l-2 1.6A2.5 2.5 0 0 1 2.5 16L3 12a4 4 0 0 1 4-4z"/><path d="M8 11v3M6.5 12.5h3"/><circle cx="15.5" cy="11.5" r=".6"/><circle cx="17.5" cy="13.5" r=".6"/>',
  pencil: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  rotate: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0"/><path d="M5.5 12.5a9.5 9.5 0 0 1 13 0"/><path d="M8.5 16a5 5 0 0 1 7 0"/><circle cx="12" cy="19" r="1"/>',
  usb: '<path d="M12 3v14"/><circle cx="12" cy="19" r="2"/><path d="M12 13l-5-3V7"/><path d="M12 11l5-3V6"/><rect x="5.5" y="5" width="3" height="2"/><circle cx="17" cy="5" r="1.2"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/>',
  download: '<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  note: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<rect x="6.5" y="5" width="3.5" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="3.5" height="14" rx="1" fill="currentColor"/>',
  prev: '<path d="M18 6v12l-8.5-6z" fill="currentColor"/><path d="M6.5 6v12"/>',
  next: '<path d="M6 6v12l8.5-6z" fill="currentColor"/><path d="M17.5 6v12"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  pin: '<path d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/>',
  monitor: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h1M9 10h1M12 10h1M15 10h1M18 10h0M7 14h10"/>',
  joystick: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M12 4v2M12 18v2M4 12h2M18 12h2"/>',
  crosshair: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>',
  swipe: '<path d="M4 12h14"/><path d="M14 7l5 5-5 5"/><circle cx="5" cy="12" r="1.5" fill="currentColor"/>',
  macro: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1" fill="currentColor"/><circle cx="4" cy="12" r="1" fill="currentColor"/><circle cx="4" cy="18" r="1" fill="currentColor"/>',
  tap: '<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="7"/>',
  dpad: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  unplug: '<path d="M7 7l10 10"/><path d="M9 4v4M15 4v4"/><path d="M7 8h10v3a5 5 0 0 1-10 0z"/><path d="M12 16v5"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
  battery: '<rect x="2.5" y="7" width="17" height="10" rx="2"/><path d="M21.5 10.5v3"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z" fill="currentColor" stroke="none"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
  screen: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M3 9h18"/>',
  coffee: '<path d="M4.5 9.5h11v4a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M15.5 11h1.3a2.5 2.5 0 0 1 0 5h-1.6"/><path d="M8.2 3c-.8.9-.8 2 0 3M11.8 3c-.8.9-.8 2 0 3"/><path d="M4 21.2h13"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  external: '<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.3 0 1.9-.9 1.6-1.9l-.4-1.1c-.4-1.1.4-2 1.5-2h2.2c2.1 0 3.6-1.6 3.6-3.6C20.5 7 16.7 3.5 12 3.5z"/><circle cx="7.6" cy="11" r="1.2"/><circle cx="10" cy="7.4" r="1.2"/><circle cx="14.4" cy="7.4" r="1.2"/><circle cx="17" cy="10.6" r="1.2"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
  link: '<path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/>',
  star: '<path d="M12 3.8l2.5 5.2 5.7.8-4.1 4 1 5.6L12 16.7l-5.1 2.7 1-5.6-4.1-4 5.7-.8z"/>',
  file: '<path d="M14 3.5H7a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8.5z"/><path d="M14 3.5v5h5"/>',
};

// Icons replaced by the active skin: pkg -> image address (set by theme.js)
let OVERRIDES = {};
export function setIconOverrides(map) {
  OVERRIDES = map && typeof map === 'object' ? map : {};
}
function overrideHtml(pkg) {
  const url = pkg && OVERRIDES[pkg];
  return url ? `<img class="app-img skin-icon" src="${escapeAttr(url)}" alt="" draggable="false">` : null;
}

export function icon(name, size = 20, extra = '') {
  return `<svg class="ico ${extra}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ''}</svg>`;
}

// ---------------------------------------------------------------------------
// Fallback app icons
const GLYPH = {
  settings: P.gear, camera: '<rect x="3" y="7" width="18" height="12" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M9 7l1.5-2.5h3L15 7"/>',
  gallery: '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.8"/><path d="M4 17l5-4 4 3 3-2 4 3"/>',
  phone: '<path d="M6 3.5l3 .5 1.5 4-2 1.5a11 11 0 0 0 6 6l1.5-2 4 1.5.5 3-2 2C10 20.5 3.5 14 4 5.5z"/>',
  contacts: '<circle cx="12" cy="9" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  messages: '<path d="M4 6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H9l-5 4z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3.5 2"/>',
  calculator: '<rect x="5" y="3" width="14" height="18" rx="2.5"/><path d="M8 7.5h8M8.5 12h1M14.5 12h1M8.5 16h1M14.5 16h1"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2.5"/><path d="M4 10h16M8 3v4M16 3v4"/>',
  files: P.folder, browser: P.globe,
  store: '<path d="M5 8h14l-1 12H6z"/><path d="M9 8a3 3 0 0 1 6 0"/>',
  music: P.note, video: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9v6l5-3z" fill="currentColor"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7l8 6 8-6"/>',
  maps: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
  notes: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 15h7"/>',
  weather: '<circle cx="9" cy="9" r="3"/><path d="M9 3v1.5M3 9h1.5M4.8 4.8l1 1"/><path d="M8 19h9a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.5 1.5A2.8 2.8 0 0 0 8 19z"/>',
  game: P.gamepad, tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
  mirror: P.phone, generic: '<rect x="6" y="6" width="12" height="12" rx="3"/>',
};

const RULES = [
  [/settings|setting/, 'settings', '#5f6b7a', '#8a97a8'],
  [/camera/, 'camera', '#38404d', '#6b7686'],
  [/gallery|photo|album/, 'gallery', '#ff7a59', '#ffb14a'],
  [/dialer|\.phone$|incallui|contacts\.dialer/, 'phone', '#1fae5b', '#56d68b'],
  [/contact|people/, 'contacts', '#2f7cf6', '#5aa6ff'],
  [/messag|mms|sms/, 'messages', '#2f7cf6', '#5ac8fa'],
  [/clock|alarm/, 'clock', '#202733', '#4a5568'],
  [/calc/, 'calculator', '#f08a24', '#ffb547'],
  [/calendar/, 'calendar', '#e8453c', '#ff7b6b'],
  [/file|documentsui|explorer/, 'files', '#f0b429', '#ffd166'],
  [/chrome|browser|firefox|opera|brave|edge/, 'browser', '#2f7cf6', '#3ddc97'],
  [/vending|store|market/, 'store', '#00a173', '#3ddc97'],
  [/music|spotify|deezer|anghami|soundcloud/, 'music', '#1db954', '#57e389'],
  [/youtube|video|netflix|player|kodi|tv|stream/, 'video', '#e62117', '#ff6b5b'],
  [/mail|gm$|outlook/, 'mail', '#d93025', '#ff7b6b'],
  [/maps|navigation|waze/, 'maps', '#1a73e8', '#34a853'],
  [/note|keep|memo/, 'notes', '#f5c518', '#ffe066'],
  [/weather|daemonapp/, 'weather', '#3a8dde', '#7cc4ff'],
  [/game|pubg|callofduty|tencent|supercell|freefire|roblox|minecraft|mojang/, 'game', '#7b3fe4', '#c062ff'],
];

function hashColor(s) {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const hue = h % 360;
  return [`hsl(${hue} 62% 48%)`, `hsl(${(hue + 35) % 360} 75% 62%)`];
}

export function fallbackIcon(pkg, name = '') {
  const o = overrideHtml(pkg);
  if (o) return o;
  if (pkg === '__mirror__') return iconTile('mirror', '#0f9bd7', '#5b6cff');
  const key = (pkg + ' ' + name).toLowerCase();
  for (const [re, glyph, c1, c2] of RULES) if (re.test(key)) return iconTile(glyph, c1, c2);
  const [c1, c2] = hashColor(pkg);
  const letter = (name || pkg.split('.').pop() || '?').trim().charAt(0).toUpperCase();
  return `<div class="app-tile" style="background:linear-gradient(140deg,${c1},${c2})"><span class="app-letter">${escapeHtml(letter)}</span></div>`;
}

function iconTile(glyph, c1, c2) {
  return `<div class="app-tile" style="background:linear-gradient(140deg,${c1},${c2})"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${GLYPH[glyph]}</svg></div>`;
}

export function appIconHtml(app) {
  const o = app ? overrideHtml(app.pkg) : null;
  if (o) return o;
  if (app && app.icon) return `<img class="app-img" src="${escapeAttr(app.icon)}" alt="" draggable="false">`;
  return fallbackIcon(app ? app.pkg : '', app ? app.name : '');
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function escapeAttr(s) {
  return escapeHtml(s);
}
