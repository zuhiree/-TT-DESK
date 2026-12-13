'use strict';
// Installed skins: apply, wallpaper packs, back to the default look, restore the previous look,
// remove. Only the appearance keys of settings.json are ever changed (APPEARANCE_KEYS); everything
// else the user configured stays untouched. Before every change the current look is saved to
// appearance-backup.json, so "Restore previous look" can always undo the last change.
const fs = require('fs');
const path = require('path');
const { SkinError, ID_RE, IMAGE_EXT, FONT_EXT, imageType, fontType, typeMatchesExt } = require('./schema');
const { randomName } = require('./download');

const APPEARANCE_KEYS = ['skin', 'wallpaper', 'customWallpaper', 'skinWallpaper'];
const DEFAULT_WALLPAPER = 'petals';
const BUILTIN_WALLPAPERS = ['petals', 'aurora', 'dusk', 'ocean', 'custom'];

function pick(obj, keys) {
  const out = {};
  for (const k of keys) out[k] = obj[k] === undefined ? null : obj[k];
  return out;
}

// host "skin": an installed skin; host "trial": the skin being tried in a live preview
function skinUrl(id, file, version, host = 'skin') {
  return `ddicon://${host}/${encodeURIComponent(id)}/${file.split('/').map(encodeURIComponent).join('/')}?v=${encodeURIComponent(version || '')}`;
}

// Absolute path of a file inside a skin folder, or null: images, and WOFF2 fonts under fonts/ only
function fileInside(base, rel) {
  if (typeof rel !== 'string' || rel.length > 200 || !/^[A-Za-z0-9_\-./]+$/.test(rel)) return null;
  const parts = rel.split('/');
  if (parts.length < 2 || parts.some((p) => !p || p === '.' || p === '..')) return null;
  const ext = path.extname(rel).toLowerCase();
  if (!(IMAGE_EXT.includes(ext) || (parts[0] === 'fonts' && FONT_EXT.includes(ext)))) return null;
  const file = path.resolve(base, ...parts);
  const relCheck = path.relative(base, file);
  if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) return null;
  try {
    const st = fs.lstatSync(file);
    return st.isFile() ? file : null;
  } catch {
    return null;
  }
}

// Reads a file found by fileInside and checks its real type against its name
function readChecked(file, rel) {
  if (!file) return null;
  const buf = fs.readFileSync(file);
  const type = rel.startsWith('fonts/') ? fontType(buf) : imageType(buf);
  return type && typeMatchesExt(type, rel) ? { buf, type } : null;
}

class SkinManager {
  // settings: { get(): object, set(patch): object }
  constructor({ root, settings, installer, registry, validator, appVersion }) {
    this.root = root;
    this.settings = settings;
    this.installer = installer;
    this.registry = registry;
    this.validator = validator;
    this.appVersion = appVersion;
    this.backupFile = path.join(root, 'appearance-backup.json');
  }

  async init() {
    await this.installer.cleanup().catch(() => {});
    await this.reconcile().catch(() => {});
  }

  // Keeps installed.json and the installed/ folder in agreement after a crash or a manual edit
  async reconcile() {
    const dir = this.installer.installedDir;
    const names = fs.existsSync(dir) ? await fs.promises.readdir(dir) : [];
    for (const name of names) {
      if (!ID_RE.test(name) || this.registry.get(name)) continue;
      try {
        const { theme } = await this.validator.validateDir(path.join(dir, name), { expected: { id: name } });
        await this.registry.put({
          id: theme.id, type: theme.type, version: theme.version, name: theme.name, tier: 'free', category: null, sha256: null,
          source: { provider: 'local', name: 'Local file', url: null, official: false }, license: { name: theme.license, url: null }, installedAt: new Date().toISOString(),
        });
      } catch {
        /* not a valid skin: leave it, it will never be loaded */
      }
    }
    for (const rec of this.registry.all()) {
      if (!names.includes(rec.id)) await this.registry.delete(rec.id);
    }
  }

  appearance() {
    return pick(this.settings.get(), APPEARANCE_KEYS);
  }

  async saveBackup() {
    const data = { savedAt: new Date().toISOString(), appearance: this.appearance() };
    await fs.promises.mkdir(this.root, { recursive: true });
    const tmp = `${this.backupFile}.${randomName('.tmp')}`;
    await fs.promises.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.promises.rename(tmp, this.backupFile);
  }

  readBackup() {
    try {
      const d = JSON.parse(fs.readFileSync(this.backupFile, 'utf8'));
      return d && d.appearance && typeof d.appearance === 'object' ? d : null;
    } catch {
      return null;
    }
  }

  // Full validation every time a skin is used: a file damaged or edited on disk is caught here
  async readTheme(id) {
    if (!this.registry.get(id)) throw new SkinError('not-found', 'this skin is not installed');
    try {
      const { theme } = await this.validator.validateDir(this.installer.dirFor(id), { expected: { id }, appVersion: this.appVersion });
      return theme;
    } catch (e) {
      throw e instanceof SkinError ? new SkinError('skin-broken', `the installed skin is damaged: ${e.detail}`) : e;
    }
  }

  list() {
    const s = this.settings.get();
    return this.registry.all().map((r) => ({
      ...r,
      active: s.skin === r.id || (s.wallpaper === 'skin' && s.skinWallpaper && s.skinWallpaper.id === r.id && r.type === 'wallpapers'),
    }));
  }

  async apply(id) {
    const theme = await this.readTheme(id);
    if (theme.type !== 'skin') throw new SkinError('theme-invalid', 'this is a wallpaper pack: choose one of its wallpapers instead');
    await this.saveBackup();
    const patch = { skin: id };
    if (theme.wallpaper) {
      patch.wallpaper = 'skin';
      patch.skinWallpaper = { id, file: theme.wallpaper.file, dark: theme.wallpaper.dark };
    }
    this.settings.set(patch);
    return this.state();
  }

  async applyWallpaper(id, file) {
    const theme = await this.readTheme(id);
    const all = [...(theme.wallpaper ? [theme.wallpaper] : []), ...theme.wallpapers];
    const w = all.find((x) => x.file === file);
    if (!w) throw new SkinError('not-found', 'this wallpaper is not part of the skin');
    await this.saveBackup();
    this.settings.set({ wallpaper: 'skin', skinWallpaper: { id, file: w.file, dark: w.dark } });
    return this.state();
  }

  async useDefault() {
    await this.saveBackup();
    const s = this.settings.get();
    const patch = { skin: '' };
    if (s.wallpaper === 'skin') Object.assign(patch, { wallpaper: DEFAULT_WALLPAPER, skinWallpaper: null });
    this.settings.set(patch);
    return this.state();
  }

  // Puts back the look saved before the last change; the current look becomes the new backup
  async restore() {
    const b = this.readBackup();
    if (!b) throw new SkinError('no-backup', 'there is no previous look to restore');
    const current = this.appearance();
    const t = pick(b.appearance, APPEARANCE_KEYS);
    const next = {
      skin: typeof t.skin === 'string' && this.registry.get(t.skin) ? t.skin : '',
      wallpaper: BUILTIN_WALLPAPERS.includes(t.wallpaper) || t.wallpaper === 'skin' ? t.wallpaper : DEFAULT_WALLPAPER,
      customWallpaper: typeof t.customWallpaper === 'string' ? t.customWallpaper : '',
      skinWallpaper: t.skinWallpaper && typeof t.skinWallpaper === 'object' ? t.skinWallpaper : null,
    };
    // A skin removed since the backup was made cannot come back: fall back gracefully
    if (next.wallpaper === 'skin' && !(next.skinWallpaper && this.registry.get(next.skinWallpaper.id))) {
      next.wallpaper = DEFAULT_WALLPAPER;
      next.skinWallpaper = null;
    }
    if (next.wallpaper === 'custom' && !next.customWallpaper) next.wallpaper = DEFAULT_WALLPAPER;
    this.settings.set(next);
    const tmp = `${this.backupFile}.${randomName('.tmp')}`;
    await fs.promises.writeFile(tmp, JSON.stringify({ savedAt: new Date().toISOString(), appearance: current }, null, 2));
    await fs.promises.rename(tmp, this.backupFile);
    return this.state();
  }

  async remove(id) {
    if (!this.registry.get(id)) throw new SkinError('not-found', 'this skin is not installed');
    const s = this.settings.get();
    const patch = {};
    if (s.skin === id) patch.skin = '';
    if (s.wallpaper === 'skin' && s.skinWallpaper && s.skinWallpaper.id === id) Object.assign(patch, { wallpaper: DEFAULT_WALLPAPER, skinWallpaper: null });
    if (Object.keys(patch).length) await this.saveBackup();
    await this.installer.uninstall(id);
    if (Object.keys(patch).length) this.settings.set(patch);
    return this.state();
  }

  // The active skin for the interface, with every file turned into a ddicon:// address.
  // A missing or damaged skin never breaks the app: the default look is used and an error reported.
  async activeTheme() {
    const s = this.settings.get();
    const out = { skin: null, wallpaper: null, errors: [] };
    if (s.skin) {
      try {
        out.skin = this.resolve(await this.readTheme(s.skin));
      } catch (e) {
        out.errors.push({ id: s.skin, message: e.detail || e.message });
      }
    }
    if (s.wallpaper === 'skin' && s.skinWallpaper) {
      const w = s.skinWallpaper;
      const rec = w && typeof w.id === 'string' ? this.registry.get(w.id) : null;
      const file = rec ? this.assetFile(w.id, w.file) : null;
      if (file) out.wallpaper = { id: w.id, file: w.file, url: skinUrl(w.id, w.file, rec.version), dark: !!w.dark };
      else {
        // An update renamed or removed the chosen file: show that skin's own main wallpaper instead of
        // TT Desk's default, and remember it
        const main = rec ? await this.mainWallpaper(w.id) : null;
        if (main) {
          out.wallpaper = { id: w.id, file: main.file, url: skinUrl(w.id, main.file, rec.version), dark: !!main.dark };
          this.settings.set({ skinWallpaper: { id: w.id, file: main.file, dark: !!main.dark } });
        } else out.errors.push({ id: w && w.id, message: 'the wallpaper file is missing' });
      }
    }
    return out;
  }

  // The main wallpaper of an installed skin or pack, if its file is there
  async mainWallpaper(id) {
    try {
      const theme = await this.readTheme(id);
      const w = theme.wallpaper || (theme.wallpapers && theme.wallpapers[0]);
      return w && this.assetFile(id, w.file) ? { file: w.file, dark: !!w.dark } : null;
    } catch {
      return null;
    }
  }

  resolve(theme, host = 'skin') {
    const u = (f) => (f ? skinUrl(theme.id, f, theme.version, host) : null);
    const a = JSON.parse(JSON.stringify(theme.appearance || {}));
    if (a.icons) {
      if (a.icons.start) a.icons.start = u(a.icons.start);
      if (a.icons.apps) for (const k of Object.keys(a.icons.apps)) a.icons.apps[k] = u(a.icons.apps[k]);
      if (a.icons.roles) for (const k of Object.keys(a.icons.roles)) a.icons.roles[k] = u(a.icons.roles[k]);
    }
    if (a.fonts) for (const k of Object.keys(a.fonts)) a.fonts[k] = u(a.fonts[k]);
    if (a.variants) for (const v of Object.values(a.variants)) if (v.wallpaper) v.wallpaper = u(v.wallpaper);
    return {
      id: theme.id,
      type: theme.type,
      name: theme.name,
      version: theme.version,
      appearance: a,
      wallpaper: theme.wallpaper ? { url: u(theme.wallpaper.file), file: theme.wallpaper.file, dark: theme.wallpaper.dark } : null,
      wallpapers: theme.wallpapers.map((w) => ({ url: u(w.file), file: w.file, dark: w.dark, name: w.name })),
      preview: u(theme.preview),
    };
  }

  // Details of one installed skin for the store (its wallpapers, preview)
  async details(id) {
    return this.resolve(await this.readTheme(id));
  }

  // Absolute path of an image or font inside an installed skin, or null. Used by the ddicon:// protocol.
  assetFile(id, rel) {
    if (typeof id !== 'string' || !ID_RE.test(id) || !this.registry.get(id)) return null;
    return fileInside(this.installer.dirFor(id), rel);
  }

  readAsset(id, rel) {
    return readChecked(this.assetFile(id, rel), rel);
  }

  async state() {
    return { settings: this.settings.get(), active: await this.activeTheme(), hasBackup: !!this.readBackup() };
  }
}

module.exports = { SkinManager, APPEARANCE_KEYS, DEFAULT_WALLPAPER, skinUrl, fileInside, readChecked };
