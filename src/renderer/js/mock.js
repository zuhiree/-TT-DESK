// Demo device used when TT Desk runs without a phone (demo mode / browser preview).

// Picture icons for the demo's third-party apps, drawn here (like the square images a phone sends),
// so skins' icon styles can be seen on real pictures. Most are a symbol on a coloured square; the
// two games are busy artwork, like real game icons. System apps keep TT Desk's drawn icons.
import { GLYPHS } from './icons.js';

const DEMO_ICONS = {
  'com.spotify.music': ['#1ed760', '#169c46', 'music'], 'com.whatsapp': ['#25d366', '#128c7e', 'messages'],
  'com.netflix.mediaclient': ['#1a1a1a', '#000', 'video', '#e50914'], 'com.instagram.android': ['#f58529', '#dd2a7b', 'camera'],
  'com.pubg.imobile': ['#f2a900', '#5a3b00', 'art'], 'com.activision.callofduty.shooter': ['#5b6b4a', '#101210', 'art'],
  'org.xbmc.kodi': ['#17b2e7', '#0b6fa4', 'tv'], 'com.openai.chatgpt': ['#10a37f', '#0b6e56', 'generic'],
  'com.lemon.lvoverseas': ['#1b1b1b', '#3a3a3a', 'video'], 'com.google.android.youtube': ['#ffffff', '#f3f3f3', 'video', '#ff0000'],
};

// Draws one of TT Desk's 24-unit line drawings (path, rect, circle) on a canvas
function drawGlyph(g, markup, color, x, y, size, width) {
  const s = size / 24;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const attr = (el, k) => Number((new RegExp(`\\b${k}="([^"]*)"`).exec(el) || [])[1] || 0);
  for (const el of markup.match(/<(path|rect|circle)[^>]*>/g) || []) {
    let p;
    if (el.startsWith('<path')) p = new Path2D(/\bd="([^"]*)"/.exec(el)[1]);
    else if (el.startsWith('<rect')) {
      p = new Path2D();
      p.roundRect(attr(el, 'x'), attr(el, 'y'), attr(el, 'width'), attr(el, 'height'), attr(el, 'rx'));
    } else {
      p = new Path2D();
      p.arc(attr(el, 'cx'), attr(el, 'cy'), attr(el, 'r'), 0, Math.PI * 2);
    }
    g.stroke(p);
  }
  g.restore();
}

function demoIcon(pkg) {
  const d = DEMO_ICONS[pkg];
  if (!d || typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 96, 96);
  grad.addColorStop(0, d[0]);
  grad.addColorStop(1, d[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, 96, 96);
  if (d[2] === 'art') {
    // busy artwork: overlapping light and shapes, like a game's key art
    let seed = pkg.length * 97;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 26; i++) {
      const rg = g.createRadialGradient(rnd() * 96, rnd() * 96, 0, rnd() * 96, rnd() * 96, 18 + rnd() * 40);
      rg.addColorStop(0, `hsla(${Math.floor(rnd() * 360)}, 70%, ${30 + rnd() * 50}%, 0.9)`);
      rg.addColorStop(1, 'transparent');
      g.fillStyle = rg;
      g.fillRect(0, 0, 96, 96);
    }
  } else {
    drawGlyph(g, GLYPHS[d[2]] || GLYPHS.generic, d[3] || '#fff', 20, 20, 56, 2.1);
  }
  return c.toDataURL('image/png');
}

export function createMock() {
  const listeners = new Map();
  const emit = (ch, p) => (listeners.get(ch) || []).forEach((cb) => cb(p));
  let settings = {
    lang: '', wallpaper: 'petals', uiScale: 1, startFullscreen: false, windowPreset: 'phone', flexDisplay: true,
    imePolicy: 'hide', keepAppsOnClose: false, videoCodec: 'h264', bitRateMbps: 8, maxFps: 60, mirrorMaxSize: 1600,
    audioOnConnect: false, audioDup: false, stayAwake: true, keepActive: true, screenOffOnConnect: false, fetchIcons: true,
    pinnedTaskbar: ['com.android.chrome', 'com.spotify.music', 'com.whatsapp'], pinnedDesktop: ['__mirror__', 'com.android.settings', 'com.google.android.youtube', 'com.pubg.imobile'],
    widgets: { search: true, clock: true, media: true }, gameHints: true, openMode: 'window', desktopLayout: {}, widgetLayout: {},
  };
  let profiles = {};
  const power = { saver: false, timeoutMs: 60000, stayOn: false };
  const now = Date.now();
  const apps = [
    ['Camera', 'com.sec.android.app.camera', true], ['Settings', 'com.android.settings', true], ['Clock', 'com.sec.android.app.clockpackage', true],
    ['Calculator', 'com.sec.android.app.popupcalculator', true], ['Calendar', 'com.samsung.android.calendar', true], ['Contacts', 'com.samsung.android.app.contacts', true],
    ['Phone', 'com.samsung.android.dialer', true], ['Messages', 'com.samsung.android.messaging', true], ['Gallery', 'com.sec.android.gallery3d', true],
    ['My Files', 'com.sec.android.app.myfiles', true], ['Play Store', 'com.android.vending', true], ['Chrome', 'com.android.chrome', true],
    ['YouTube', 'com.google.android.youtube', true], ['Gmail', 'com.google.android.gm', true], ['Maps', 'com.google.android.apps.maps', true],
    ['Spotify', 'com.spotify.music', false], ['WhatsApp', 'com.whatsapp', false], ['Netflix', 'com.netflix.mediaclient', false],
    ['Instagram', 'com.instagram.android', false], ['PUBG MOBILE', 'com.pubg.imobile', false], ['Call of Duty', 'com.activision.callofduty.shooter', false],
    ['Kodi', 'org.xbmc.kodi', false], ['ChatGPT', 'com.openai.chatgpt', false], ['CapCut', 'com.lemon.lvoverseas', false],
    ['Notes', 'com.samsung.android.app.notes', true], ['Weather', 'com.sec.android.daemonapp', true],
  ].map(([name, pkg, system]) => ({ name, pkg, system, icon: demoIcon(pkg) }));

  // Skin store demo: reads the repository's skins/ folder (browser preview served from the repo root)
  const SKIN_BASE = '../../skins';
  let skinCatalog = null;
  const skinInstalled = {};
  let skinBackup = null;
  let skinTrialId = null;
  const APPEARANCE = ['skin', 'wallpaper', 'customWallpaper', 'skinWallpaper'];
  const look = () => Object.fromEntries(APPEARANCE.map((k) => [k, settings[k] ?? null]));
  const skinFile = (id, f) => (f ? `${SKIN_BASE}/src/${id}/${f}` : null);
  const loadCatalog = async () => {
    if (!skinCatalog) {
      const r = await fetch(`${SKIN_BASE}/catalog.json`).catch(() => null);
      skinCatalog = r && r.ok ? await r.json() : { skins: [], externalSources: [] };
    }
    return skinCatalog;
  };
  const loadTheme = async (id) => (await fetch(`${SKIN_BASE}/src/${id}/theme.json`)).json();
  const resolveTheme = (th) => {
    const a = JSON.parse(JSON.stringify(th.appearance || {}));
    if (a.icons && a.icons.start) a.icons.start = skinFile(th.id, a.icons.start);
    if (a.icons && a.icons.apps) for (const k of Object.keys(a.icons.apps)) a.icons.apps[k] = skinFile(th.id, a.icons.apps[k]);
    if (a.icons && a.icons.roles) for (const k of Object.keys(a.icons.roles)) a.icons.roles[k] = skinFile(th.id, a.icons.roles[k]);
    if (a.fonts) for (const k of Object.keys(a.fonts)) a.fonts[k] = skinFile(th.id, a.fonts[k]);
    if (a.variants) for (const v of Object.values(a.variants)) if (v.wallpaper) v.wallpaper = skinFile(th.id, v.wallpaper);
    const w = (x) => ({ url: skinFile(th.id, x.file), file: x.file, dark: !!x.dark, name: x.name || {} });
    return { id: th.id, type: th.type || 'skin', name: th.name, version: th.version, appearance: a, wallpaper: th.wallpaper ? w(th.wallpaper) : null, wallpapers: (th.wallpapers || []).map(w), preview: skinFile(th.id, th.preview) };
  };
  const activeSkin = async () => {
    const out = { skin: null, wallpaper: null, errors: [] };
    // a skin named in ?settings= counts as installed, so screenshots can start with it
    if (settings.skin) {
      try {
        out.skin = resolveTheme(await loadTheme(settings.skin));
        if (!skinInstalled[settings.skin]) skinInstalled[settings.skin] = { id: out.skin.id, type: out.skin.type, version: out.skin.version, name: out.skin.name, tier: 'free', source: { name: 'TT Desk', official: true } };
      } catch {
        /* not in this repository */
      }
    }
    if (settings.wallpaper === 'skin' && settings.skinWallpaper) out.wallpaper = { url: skinFile(settings.skinWallpaper.id, settings.skinWallpaper.file), dark: !!settings.skinWallpaper.dark };
    return out;
  };
  const skinState = async () => ({ settings, active: await activeSkin(), hasBackup: !!skinBackup });
  const change = async (patch) => {
    skinBackup = look();
    settings = { ...settings, ...patch };
    return skinState();
  };

  const handlers = {
    'skins:catalog': async () => {
      const c = await loadCatalog();
      return {
        skins: c.skins.map((e) => ({
          ...e,
          type: e.type || 'skin',
          tier: e.tier || 'free',
          tags: e.tags || [],
          author: typeof e.author === 'object' ? e.author : { name: e.author },
          source: e.source || { name: 'TT Desk' },
          previewUrl: `${SKIN_BASE}/previews/${e.id}.jpg`,
          provider: { id: 'official', name: 'TT Desk', official: true },
          compatible: true,
          locked: e.tier === 'pro',
          installed: skinInstalled[e.id] ? { version: skinInstalled[e.id].version } : null,
          updateAvailable: false,
        })),
        external: c.externalSources || [],
        sources: [{ id: 'official', name: c.name, url: 'https://raw.githubusercontent.com/zuhiree/-TT-DESK/main/skins/catalog.json', official: true, state: 'online', count: c.skins.length, rejected: [], updated: c.updated }],
        entitlement: { provider: 'none', signedIn: false, plan: null, verified: false },
      };
    },
    'skins:installed': () => ({ skins: Object.values(skinInstalled), hasBackup: !!skinBackup }),
    'skins:install': async (id) => {
      const e = (await loadCatalog()).skins.find((x) => x.id === id);
      if (!e) throw new Error('[not-found] not in the catalog');
      if (e.tier === 'pro') throw new Error('[locked] this is a Pro skin, which is not available yet');
      for (let i = 0; i <= 10; i++) {
        emit('skins:progress', { id, phase: 'download', received: (e.size || 1) * (i / 10), total: e.size || 1 });
        await new Promise((r) => setTimeout(r, 60));
      }
      emit('skins:progress', { id, phase: 'install' });
      skinInstalled[id] = { id, type: e.type || 'skin', version: e.version, name: e.name, tier: e.tier || 'free', source: { name: 'TT Desk', official: true } };
      return { record: skinInstalled[id], ...(await skinState()), reapply: false };
    },
    'skins:install-file': () => null,
    'skins:apply': async (id) => {
      const th = await loadTheme(id);
      return change({ skin: id, ...(th.wallpaper ? { wallpaper: 'skin', skinWallpaper: { id, file: th.wallpaper.file, dark: !!th.wallpaper.dark } } : {}) });
    },
    'skins:apply-wallpaper': async (id, file) => {
      const th = resolveTheme(await loadTheme(id));
      const w = [th.wallpaper, ...th.wallpapers].find((x) => x && x.file === file);
      return change({ wallpaper: 'skin', skinWallpaper: { id, file, dark: !!(w && w.dark) } });
    },
    'skins:default': () => change({ skin: '', ...(settings.wallpaper === 'skin' ? { wallpaper: 'petals', skinWallpaper: null } : {}) }),
    'skins:restore': async () => {
      if (!skinBackup) throw new Error('[no-backup] there is no previous look to restore');
      const prev = skinBackup;
      skinBackup = look();
      settings = { ...settings, ...prev };
      return skinState();
    },
    'skins:remove': async (id) => {
      delete skinInstalled[id];
      const patch = {};
      if (settings.skin === id) patch.skin = '';
      if (settings.skinWallpaper && settings.skinWallpaper.id === id) Object.assign(patch, { wallpaper: 'petals', skinWallpaper: null });
      return Object.keys(patch).length ? change(patch) : skinState();
    },
    'skins:details': async (id) => resolveTheme(await loadTheme(id)),
    'apps:icon-data': (pkg) => (apps.find((a) => a.pkg === pkg) || {}).icon || null,
    // Live preview in the demo: the theme is read from the repository, nothing is installed until kept
    'skins:preview-start': async (id) => {
      const e = (await loadCatalog()).skins.find((x) => x.id === id);
      if (!skinInstalled[id] && e && e.tier === 'pro') throw new Error('[locked] this is a Pro skin, which is not available yet');
      skinTrialId = id;
      return { skin: resolveTheme(await loadTheme(id)), installed: !!skinInstalled[id] };
    },
    'skins:preview-end': async (keep) => {
      const id = skinTrialId;
      skinTrialId = null;
      if (!keep || !id) return skinState();
      const e = (await loadCatalog()).skins.find((x) => x.id === id) || {};
      const installedNow = !skinInstalled[id];
      if (installedNow) skinInstalled[id] = { id, type: 'skin', version: e.version, name: e.name, tier: e.tier || 'free', source: { name: 'TT Desk', official: true } };
      return { ...(await handlers['skins:apply'](id)), installedNow };
    },
    'skins:active': () => activeSkin(),
    'skins:sources': () => [],
    'skins:add-source': () => {
      throw new Error('[network] community catalogs cannot be added in demo mode');
    },
    'skins:remove-source': () => [],
    'tools:detect': () => ({ adb: '/demo/adb', adbVersion: '1.0.41', server: '/demo/scrcpy-server', serverStatus: 'ok', serverVersion: '5.0.1', scrcpy: null, scrcpyVersion: null, platform: 'demo' }),
    'tools:download': () => ({ errors: [] }),
    'tools:choose': () => handlers['tools:detect'](),
    'devices:list': () => ({ adb: true, devices: [
      { serial: 'DEMO-S24', state: 'device', model: 'Galaxy S24', product: 'demo', transport: 'usb' },
      { serial: '192.168.1.30:5555', state: 'device', model: 'HK1 X3', product: 'demo', transport: 'wifi' },
    ] }),
    'device:info': (serial) => (serial.includes('192.168')
      ? { manufacturer: 'Amlogic', model: 'HK1 X3', android: '9', sdk: 28, width: 1920, height: 1080, density: 240, isTv: true, canWindows: false, canAudio: false }
      : { manufacturer: 'samsung', model: 'Galaxy S24', android: '15', sdk: 35, width: 1080, height: 2340, density: 450, isTv: false, canWindows: true, canAudio: true }),
    'device:battery': () => ({ level: 72, charging: true, full: false, plugged: true, present: true }),
    'device:notifications': () => [
      { key: 'n1', pkg: 'com.whatsapp', title: 'Ahmed', text: 'Salam! Are you coming tonight? 🙂', when: now - 60000 },
      { key: 'n2', pkg: 'com.google.android.gm', title: 'YouTube Studio', text: 'Your video passed 10K views', when: now - 900000 },
      { key: 'n3', pkg: 'com.spotify.music', title: 'Blinding Lights', text: 'The Weeknd', when: now - 1800000, ongoing: true },
    ],
    'device:media': () => ({ current: { pkg: 'com.spotify.music', title: 'Blinding Lights', artist: 'The Weeknd', playing: true } }),
    'device:key': () => true,
    'device:power': () => ({ ...power }),
    'device:set-power': (serial, patch) => {
      for (const k of ['saver', 'timeoutMs', 'stayOn']) if (k in patch) power[k] = patch[k];
      let game = null;
      if (patch.game) {
        const ok = /pubg|callofduty/.test(patch.game.pkg);
        game = ok ? { ok, message: '', current: patch.game.mode, available: ['standard', 'performance', 'battery'] } : { ok: false, message: 'not a game' };
      }
      return { state: { ...power }, game };
    },
    'device:foreground': () => 'com.pubg.imobile',
    'device:tcpip': () => ({ serial: '192.168.1.44:5555', ip: '192.168.1.44' }),
    'device:connect': (hp) => ({ ok: true, output: `connected to ${hp}` }),
    'device:pair': () => ({ ok: true, output: 'Successfully paired', connected: null }),
    'device:disconnect': () => true,
    'device:open-url': () => true,
    'apps:list': () => apps,
    'apps:force-stop': () => true,
    'apps:uninstall': () => ({ ok: true }),
    'apps:launch-main': () => true,
    'apps:set-icon': () => null,
    'files:push': (s, paths) => paths.map((p) => ({ name: p, ok: true, kind: 'push' })),
    'session:start': (id, serial, opts) => {
      setTimeout(() => emit('session:event', { id, type: 'demo-start', opts }), 50);
      return { deviceName: 'Demo device', displayId: 9 };
    },
    'session:stop': (id) => {
      emit('session:event', { id, type: 'closed', reason: 'user' });
      return true;
    },
    'native:open': () => {
      throw new Error('scrcpy-not-found');
    },
    'settings:get': () => settings,
    'settings:set': (patch) => (settings = { ...settings, ...patch }),
    'profiles:get': () => profiles,
    'profiles:set': (k, p) => {
      if (p) profiles[k] = p;
      else delete profiles[k];
      return profiles;
    },
    'wallpaper:choose': () => null,
    'clipboard:read': () => '',
    'clipboard:write': () => true,
    'window:fullscreen': () => {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(() => {});
      return true;
    },
    'shell:external': (url) => window.open(url, '_blank'),
    'app:info': () => ({ version: '1.0.0', platform: 'demo', electron: '-', locale: navigator.language }),
  };

  return {
    async invoke(channel, ...args) {
      const h = handlers[channel];
      if (!h) throw new Error('demo: ' + channel);
      return h(...args);
    },
    control() {},
    on(channel, cb) {
      if (!listeners.has(channel)) listeners.set(channel, []);
      listeners.get(channel).push(cb);
      return () => listeners.set(channel, listeners.get(channel).filter((f) => f !== cb));
    },
  };
}
