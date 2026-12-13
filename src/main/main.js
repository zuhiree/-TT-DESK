'use strict';
const { app, BrowserWindow, ipcMain, protocol, net, dialog, shell, Menu, clipboard, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { createStores } = require('./config');
const { Tools } = require('./tools');
const { Adb } = require('./adb');
const { AppService } = require('./apps');
const { Session } = require('./session');
const { NativeScrcpy } = require('./native');
const { createSkinStore } = require('./skins');

protocol.registerSchemesAsPrivileged([
  // corsEnabled: the page may use skin pictures as CSS masks (skin symbols drawn in the icon style)
  { scheme: 'ddicon', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } },
]);

const ROOT = path.join(__dirname, '..', '..');
let win = null;
let stores;
let tools;
let adb;
let apps;
let nativeScrcpy;
let skins;
const sessions = new Map();

function settings() {
  return stores.settings.get();
}

function send(channel, payload) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload);
}

function sniffType(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp';
  if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif';
  if (buf.slice(0, 100).toString().includes('<svg')) return 'image/svg+xml';
  return 'application/octet-stream';
}

function wallpaperPath() {
  const s = settings();
  return s.customWallpaper && fs.existsSync(s.customWallpaper) ? s.customWallpaper : null;
}

function registerProtocol() {
  protocol.handle('ddicon', async (req) => {
    try {
      const u = new URL(req.url);
      // Skin images: ddicon://skin/<id>/<folder>/<file>, only real images inside an installed skin
      // Skin being tried in a live preview: ddicon://trial/<id>/<folder>/<file>
      if (u.host === 'skin' || u.host === 'skinpreview' || u.host === 'trial') {
        const parts = u.pathname.split('/').filter(Boolean).map(decodeURIComponent);
        const rel = parts.slice(1).join('/');
        const img = u.host === 'skin' ? skins.asset(parts[0], rel) : u.host === 'trial' ? skins.trialAsset(parts[0], rel) : await skins.preview(parts[0]).catch(() => null);
        if (!img) return new Response('not found', { status: 404 });
        return new Response(img.buf, { headers: { 'content-type': img.type, 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff', 'access-control-allow-origin': '*' } });
      }
      let file = null;
      if (u.host === 'app') file = apps.iconPath(decodeURIComponent(u.pathname.slice(1)));
      else if (u.host === 'wallpaper') file = wallpaperPath();
      if (!file) return new Response('not found', { status: 404 });
      const buf = fs.readFileSync(file);
      return new Response(buf, { headers: { 'content-type': sniffType(buf), 'cache-control': 'no-cache' } });
    } catch {
      return new Response('error', { status: 500 });
    }
  });
}

function pkgConfig() {
  try {
    return require(path.join(ROOT, 'package.json')).ttdesk || {};
  } catch {
    return {};
  }
}

const DEFAULT_SUPPORT_URL = 'https://www.paypal.com/paypalme/Topkodi';

function supportUrl() {
  const u = pkgConfig().supportUrl;
  return typeof u === 'string' && /^https:\/\//.test(u) ? u : DEFAULT_SUPPORT_URL;
}

function buildMenu() {
  const isMac = process.platform === 'darwin';
  const repo = pkgConfig().updateRepo;
  const template = [
    ...(isMac ? [{ role: 'appMenu' }] : [{ label: 'File', submenu: [{ role: 'quit' }] }]),
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Full Screen', accelerator: 'F11', click: () => win && win.setFullScreen(!win.isFullScreen()) },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
      ],
    },
    // No "Close Window" item on purpose: Ctrl/Cmd+W closes the focused Android window inside the desktop.
    { label: 'Window', submenu: [{ role: 'minimize' }, ...(isMac ? [{ role: 'zoom' }] : [])] },
    {
      role: 'help',
      submenu: [
        { label: 'Buy Me a Coffee (PayPal)…', click: () => shell.openExternal(supportUrl()) },
        ...(repo ? [{ label: 'TT Desk on GitHub', click: () => shell.openExternal(`https://github.com/${repo}`) }] : []),
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  const iconPath = path.join(ROOT, 'build', 'icon.png');
  win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 960,
    minHeight: 620,
    title: 'TT Desk',
    backgroundColor: '#0b1220',
    autoHideMenuBar: true,
    icon: fs.existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : undefined,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.once('ready-to-show', () => {
    win.show();
    if (settings().startFullscreen) win.setFullScreen(true);
  });
  win.on('enter-full-screen', () => send('window:fullscreen', true));
  win.on('leave-full-screen', () => send('window:fullscreen', false));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('did-start-loading', stopAllSessions);
  win.webContents.on('render-process-gone', stopAllSessions);
  win.on('closed', () => {
    stopAllSessions();
    win = null;
  });
  win.loadFile(path.join(ROOT, 'src', 'renderer', 'index.html'));
}

function stopAllSessions() {
  for (const s of sessions.values()) s.stop('window-closed');
  sessions.clear();
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (_e, ...args) => {
    try {
      return { ok: true, value: await fn(...args) };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  });
}

function sessionOptions(opts) {
  const s = settings();
  const mode = opts.mode;
  return {
    mode,
    width: opts.width,
    height: opts.height,
    dpi: opts.dpi,
    flex: mode === 'app' || mode === 'blank' ? s.flexDisplay !== false : false,
    videoCodec: s.videoCodec,
    bitRate: Math.max(1, Number(s.bitRateMbps) || 8) * 1000000,
    maxFps: Number(s.maxFps) || 60,
    maxSize: mode === 'mirror' ? Number(s.mirrorMaxSize) || 1600 : 0,
    imePolicy: s.imePolicy,
    keepAppsOnClose: !!s.keepAppsOnClose,
    keepActive: !!s.keepActive,
    stayAwake: !!s.stayAwake && mode === 'mirror',
    audioDup: !!s.audioDup,
  };
}

function registerIpc() {
  handle('tools:detect', (force) => tools.detect(!!force));
  handle('tools:download', () => tools.download((p) => send('tools:progress', p)));
  handle('tools:choose', async (kind) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: `Choose ${kind}` });
    if (r.canceled || !r.filePaths[0]) return tools.detect(true);
    const key = { adb: 'adbPath', server: 'serverPath', scrcpy: 'scrcpyPath' }[kind];
    if (key) stores.settings.set({ [key]: r.filePaths[0] });
    return tools.detect(true);
  });

  handle('devices:list', async () => {
    const t = await tools.detect();
    if (!t.adb) return { adb: false, devices: [] };
    return { adb: true, devices: await adb.devices() };
  });
  handle('device:info', (serial) => adb.info(serial));
  handle('device:battery', (serial) => adb.battery(serial));
  handle('device:power', (serial) => adb.powerState(serial));
  handle('device:set-power', (serial, patch) => adb.setPower(serial, patch));
  handle('device:notifications', (serial) => adb.notifications(serial));
  handle('device:media', (serial) => adb.media(serial));
  handle('device:key', (serial, code) => adb.keyevent(serial, code));
  handle('device:foreground', (serial) => adb.foreground(serial));
  handle('device:tcpip', (serial) => adb.enableTcpip(serial));
  handle('device:connect', (hostPort) => adb.connect(hostPort));
  handle('device:pair', (hostPort, code) => adb.pair(hostPort, code));
  handle('device:disconnect', (serial) => adb.disconnect(serial));
  handle('device:open-url', (serial, displayId, url) => {
    if (!/^https?:\/\//.test(url)) throw new Error('invalid url');
    return adb.openUrlOnDisplay(serial, displayId, url);
  });

  handle('apps:list', (serial, refresh) => apps.list(serial, { refresh: !!refresh }));
  handle('apps:force-stop', (serial, pkg) => adb.forceStop(serial, pkg));
  handle('apps:uninstall', (serial, pkg) => adb.uninstall(serial, pkg));
  handle('apps:launch-main', (serial, pkg) => adb.launchOnMain(serial, pkg));
  // A small copy of an app icon for the page to read (themed icons): the page cannot read
  // ddicon:// pictures itself. 96×96 PNG when the system can decode it, else the file as it is.
  handle('apps:icon-data', (pkg) => {
    const file = apps.iconPath(String(pkg || ''));
    if (!file) return null;
    const buf = fs.readFileSync(file);
    if (buf.length > 4 * 1024 * 1024) return null;
    const img = nativeImage.createFromBuffer(buf);
    if (!img.isEmpty()) return img.resize({ width: 96, height: 96, quality: 'best' }).toDataURL();
    const type = sniffType(buf);
    return /^image\/(png|jpeg|webp)$/.test(type) ? `data:${type};base64,${buf.toString('base64')}` : null;
  });
  handle('apps:set-icon', async (pkg) => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return apps.setCustomIcon(pkg, r.filePaths[0]);
  });

  handle('files:push', async (serial, paths) => {
    const results = [];
    for (const p of paths || []) {
      if (!p || !fs.existsSync(p)) continue;
      const name = path.basename(p);
      if (/\.apk$/i.test(name)) {
        const r = await adb.install(serial, p);
        results.push({ name, kind: 'install', ...r });
      } else {
        const remote = `/sdcard/Download/${name}`;
        const r = await adb.push(serial, p, remote);
        if (r.ok) adb.shell(serial, `am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d 'file://${remote.replace(/'/g, '')}'`).catch(() => {});
        results.push({ name, kind: 'push', remote, ...r });
      }
    }
    return results;
  });

  handle('session:start', async (id, serial, opts) => {
    const t = await tools.detect();
    if (!t.adb) throw new Error('adb-missing');
    if (!t.server) throw new Error('server-missing');
    const s = new Session({ id, adb, serial, serverPath: t.server, options: sessionOptions(opts || {}) });
    sessions.set(id, s);
    const fwd = (type) => (payload) => send('session:event', { id, type, ...payload });
    s.on('video-codec', fwd('video-codec'));
    s.on('video-session', fwd('video-session'));
    s.on('video-packet', (p) => send('session:event', { id, type: 'video-packet', config: p.config, key: p.key, pts: p.pts, data: p.data }));
    s.on('audio-packet', (p) => send('session:event', { id, type: 'audio-packet', config: p.config, pts: p.pts, data: p.data }));
    s.on('audio-disabled', fwd('audio-disabled'));
    s.on('control-data', (d) => send('session:event', { id, type: 'control-data', data: d }));
    s.on('display', fwd('display'));
    s.on('log', (line) => send('session:event', { id, type: 'log', line }));
    s.on('closed', (p) => {
      sessions.delete(id);
      send('session:event', { id, type: 'closed', ...p });
    });
    try {
      const r = await s.start();
      if (opts && opts.startApp) {
        // START_APP control message: type 16, u8 length, UTF-8 name ("+pkg" force-stops first)
        const name = Buffer.from(String(opts.startApp), 'utf8').subarray(0, 255);
        s.sendControl(Buffer.concat([Buffer.from([16, name.length]), name]));
      }
      return { ...r, displayId: s.displayId };
    } catch (e) {
      sessions.delete(id);
      throw e;
    }
  });
  ipcMain.on('session:control', (_e, id, bytes) => {
    const s = sessions.get(id);
    if (s) s.sendControl(bytes);
  });
  handle('session:stop', (id) => {
    const s = sessions.get(id);
    if (s) s.stop('user');
    return true;
  });

  handle('native:open', (serial, opts) => nativeScrcpy.open(serial, { ...opts, settings: settings() }));

  handle('settings:get', () => settings());
  handle('settings:set', (patch) => stores.settings.set(patch || {}));
  handle('profiles:get', () => stores.profiles.get());
  handle('profiles:set', (key, profile) => {
    const data = stores.profiles.get();
    if (profile) data[key] = profile;
    else delete data[key];
    stores.profiles.save();
    return data;
  });

  handle('wallpaper:choose', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    const dest = path.join(app.getPath('userData'), 'wallpaper' + path.extname(r.filePaths[0]).toLowerCase());
    fs.copyFileSync(r.filePaths[0], dest);
    stores.settings.set({ wallpaper: 'custom', customWallpaper: dest });
    return `ddicon://wallpaper/current?v=${Date.now()}`;
  });

  // Skin store (see src/main/skins and SKINS.md)
  const progress = (p) => send('skins:progress', p);
  handle('skins:catalog', (force) => skins.catalog(!!force));
  handle('skins:installed', () => skins.installed());
  handle('skins:install', (id) => skins.install(String(id), progress));
  handle('skins:install-file', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openFile'], title: 'Install a skin package', filters: [{ name: 'TT Desk skin', extensions: ['ttskin', 'zip'] }] });
    if (r.canceled || !r.filePaths[0]) return null;
    return skins.installFile(r.filePaths[0]);
  });
  handle('skins:apply', (id) => skins.apply(String(id)));
  handle('skins:apply-wallpaper', (id, file) => skins.applyWallpaper(String(id), String(file)));
  handle('skins:default', () => skins.useDefault());
  handle('skins:restore', () => skins.restore());
  handle('skins:remove', (id) => skins.remove(String(id)));
  handle('skins:details', (id) => skins.details(String(id)));
  handle('skins:preview-start', (id) => skins.previewStart(String(id), progress));
  handle('skins:preview-end', (keep) => skins.previewEnd(!!keep));
  handle('skins:active', () => skins.active());
  handle('skins:sources', () => skins.sources());
  handle('skins:add-source', (url) => skins.addSource(String(url || '')));
  handle('skins:remove-source', (url) => skins.removeSource(String(url || '')));

  handle('clipboard:read', () => clipboard.readText());
  handle('clipboard:write', (text) => clipboard.writeText(String(text || '')));
  handle('window:fullscreen', (value) => {
    if (!win) return false;
    win.setFullScreen(value === undefined ? !win.isFullScreen() : !!value);
    return win.isFullScreen();
  });
  handle('shell:external', (url) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return true;
  });
  handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    arch: process.arch,
    electron: process.versions.electron,
    locale: app.getLocale(),
    supportUrl: supportUrl(),
    userData: app.getPath('userData'),
  }));
}

// Only one TT Desk at a time: a second launch focuses the existing window
const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
}

// Keeps settings, game controls and downloaded components from the app's previous name (DroidDesk)
function migrateOldData(userData) {
  try {
    if (fs.existsSync(path.join(userData, 'settings.json'))) return;
    const old = path.join(app.getPath('appData'), 'DroidDesk');
    if (!fs.existsSync(old)) return;
    fs.mkdirSync(userData, { recursive: true });
    for (const name of ['settings.json', 'game-profiles.json', 'tools', 'cache']) {
      const from = path.join(old, name);
      if (fs.existsSync(from)) fs.cpSync(from, path.join(userData, name), { recursive: true });
    }
  } catch {
    /* best effort */
  }
}

function newerVersion(latest, current) {
  const a = String(latest).replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const b = String(current).split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  }
  return false;
}

// Tells the user when a newer version is published on GitHub Releases
async function checkForUpdate() {
  try {
    const repo = pkgConfig().updateRepo;
    if (!repo) return;
    const res = await net.fetch(`https://api.github.com/repos/${repo}/releases/latest`, { headers: { 'user-agent': 'TT-Desk', accept: 'application/vnd.github+json' } });
    if (!res.ok) return;
    const rel = await res.json();
    if (rel && rel.tag_name && newerVersion(rel.tag_name, app.getVersion())) {
      send('app:update', { version: String(rel.tag_name).replace(/^v/, ''), url: rel.html_url || `https://github.com/${repo}/releases/latest` });
    }
  } catch {
    /* offline: ignore */
  }
}

app.whenReady().then(async () => {
  if (!gotLock) return;
  const userData = app.getPath('userData');
  migrateOldData(userData);
  stores = createStores(userData);
  tools = new Tools({
    userDataDir: userData,
    resourcesDir: app.isPackaged ? path.join(process.resourcesPath, 'tools') : null,
    devResourcesDir: path.join(ROOT, 'resources', 'tools'),
    getSettings: settings,
    fetcher: (url) => net.fetch(url),
  });
  adb = new Adb(() => (tools.cache ? tools.cache.adb : null));
  apps = new AppService({
    adb,
    tools,
    cacheDir: path.join(userData, 'cache'),
    fetcher: (url) => net.fetch(url, { headers: { 'accept-language': 'en-US,en;q=0.9' } }),
    getSettings: settings,
    onIcon: (pkg, url) => send('apps:icon', { pkg, url }),
  });
  nativeScrcpy = new NativeScrcpy(() => tools.detect(), () => (tools.cache ? tools.cache.adb : null));
  const bundledCatalog = path.join(ROOT, 'skins', 'catalog.json');
  skins = createSkinStore({
    userData,
    appVersion: app.getVersion(),
    fetcher: (url, init) => net.fetch(url, init),
    settings: { get: settings, set: (patch) => stores.settings.set(patch) },
    officialCatalogUrl: pkgConfig().skinCatalog || 'https://raw.githubusercontent.com/zuhiree/-TT-DESK/main/skins/catalog.json',
    bundledCatalogFile: fs.existsSync(bundledCatalog) ? bundledCatalog : null,
  });
  await skins.init().catch(() => {});
  registerProtocol();
  registerIpc();
  buildMenu();
  const t = await tools.detect();
  if (t.adb) adb.startServer().catch(() => {});
  createWindow();
  win.webContents.once('did-finish-load', () => setTimeout(checkForUpdate, 4000));
  app.on('activate', () => {
    if (!win) createWindow();
  });
});

app.on('window-all-closed', () => app.quit());
app.on('before-quit', () => {
  stopAllSessions();
  if (nativeScrcpy) nativeScrcpy.killAll();
});
