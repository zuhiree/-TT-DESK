'use strict';
// The skin store, wired together. main.js only talks to the object returned by createSkinStore().
//
// Files (all inside the user's data folder, never next to the app itself):
//   skins/installed/<id>/        unpacked, validated skins
//   skins/installed.json         what is installed, from where, which version
//   skins/appearance-backup.json the look before the last change
//   skins/staging/, skins/tmp/   private working folders, emptied on every start
//   skins/trial/                 the skin being tried in a live preview (never registered, emptied on start)
//   skins/cache/                 catalogs (last good copy) and preview images
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SkinError, imageType, LIMITS } = require('./schema');
const { SkinDownloadManager } = require('./download');
const { SkinPackageValidator } = require('./validator');
const { SkinInstaller, SkinRegistry, expectedOf, catalogRecord, fullRecord, rm } = require('./installer');
const { SkinManager, fileInside, readChecked } = require('./manager');
const { randomName } = require('./download');
const { SkinCatalogService } = require('./catalog');
const { GitHubCatalogProvider, ExternalLinkProvider, normalizeCatalogUrl, providerIdForUrl } = require('./providers');
const { LockedProEntitlements } = require('./entitlements');

const MAX_COMMUNITY_SOURCES = 10;

function createSkinStore({ userData, appVersion, fetcher, settings, officialCatalogUrl, bundledCatalogFile = null, entitlements = new LockedProEntitlements() }) {
  const root = path.join(userData, 'skins');
  const cacheDir = path.join(root, 'cache');
  const downloads = new SkinDownloadManager({ fetcher, tmpDir: path.join(root, 'tmp'), userAgent: `TT-Desk/${appVersion}` });
  const validator = new SkinPackageValidator();
  const registry = new SkinRegistry(path.join(root, 'installed.json'));
  const installer = new SkinInstaller({ root, downloads, validator, appVersion, registry });
  const manager = new SkinManager({ root, settings, installer, registry, validator, appVersion });

  const official = new GitHubCatalogProvider({
    id: 'official',
    name: 'TT Desk',
    url: officialCatalogUrl,
    official: true,
    downloads,
    cacheFile: path.join(cacheDir, 'catalog-official.json'),
    bundledFile: bundledCatalogFile,
  });
  const community = new Map();
  function communityProviders() {
    const list = Array.isArray(settings.get().skinSources) ? settings.get().skinSources : [];
    const out = [];
    for (const src of list.slice(0, MAX_COMMUNITY_SOURCES)) {
      if (!src || typeof src.url !== 'string') continue;
      let p = community.get(src.url);
      if (!p) {
        const id = providerIdForUrl(src.url);
        p = new GitHubCatalogProvider({ id, name: new URL(src.url).pathname.split('/').filter(Boolean).slice(0, 2).join('/') || 'Community', url: src.url, downloads, cacheFile: path.join(cacheDir, `catalog-${crypto.createHash('sha256').update(src.url).digest('hex').slice(0, 16)}.json`) });
        community.set(src.url, p);
      }
      out.push(p);
    }
    return out;
  }
  const links = new ExternalLinkProvider();
  const catalog = new SkinCatalogService({ providers: () => [official, ...communityProviders()], links, entitlements, registry, appVersion });

  // One change at a time: installs, removals and applies never overlap
  let queue = Promise.resolve();
  const serial = (fn) => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };

  // A catalog entry the user may download now: { entry, provider, dl } or a SkinError
  async function downloadable(id) {
    const found = await catalog.find(id);
    if (!found) throw new SkinError('not-found', 'this skin is no longer in the catalog');
    const { entry, provider } = found;
    const decorated = catalog.decorate(entry, provider);
    if (!decorated.compatible) throw new SkinError('incompatible', `this skin needs TT Desk ${entry.minAppVersion} or newer`);
    const dl = await entitlements.resolveDownload(entry);
    if (!dl) throw new SkinError('locked', 'this is a Pro skin, which is not available yet');
    return { entry, provider, dl };
  }

  // ---- live preview: try a skin before installing it -------------------------------------------
  // The package goes through every install check (HTTPS, SHA-256, safe unpack, validation) into
  // skins/trial/, and its files are served as ddicon://trial/... Nothing in settings changes until
  // the user keeps it; "keep" moves the already-checked folder into place like a normal install.
  const trialRoot = path.join(root, 'trial');
  let trial = null; // { id, dir|null, theme, record|null }

  async function clearTrial() {
    const t = trial;
    trial = null;
    if (t && t.dir) await rm(t.dir).catch(() => {});
  }

  async function previewStart(id, onProgress) {
    await clearTrial();
    if (registry.get(id)) {
      // Installed already: preview straight from its folder
      const theme = await manager.readTheme(id);
      if (theme.type !== 'skin') throw new SkinError('theme-invalid', 'only skins can be previewed');
      trial = { id, dir: null, theme, record: null };
      return { skin: manager.resolve(theme), installed: true };
    }
    const { entry, provider, dl } = await downloadable(id);
    if (entry.type !== 'skin') throw new SkinError('theme-invalid', 'only skins can be previewed');
    const { file, sha256 } = await installer.downloadEntry(entry, dl, { onProgress: (p) => onProgress && onProgress({ id, ...p }), provider });
    const dir = path.join(trialRoot, randomName());
    try {
      await fs.promises.mkdir(trialRoot, { recursive: true });
      const theme = await installer.stage(file, dir, { expected: expectedOf(entry), onProgress: (p) => onProgress && onProgress({ id, ...p }) });
      trial = { id, dir, theme, record: catalogRecord(entry, provider, sha256) };
      return { skin: manager.resolve(theme, 'trial'), installed: false };
    } catch (e) {
      await rm(dir).catch(() => {});
      throw e;
    } finally {
      await fs.promises.rm(file, { force: true }).catch(() => {});
    }
  }

  // keep: install (if needed) and apply the previewed skin; otherwise forget it
  async function previewEnd(keep) {
    const t = trial;
    if (!t) return manager.state();
    if (!keep) {
      await clearTrial();
      return manager.state();
    }
    trial = null;
    if (t.dir) {
      const record = fullRecord(t.theme, t.record);
      await installer.commit(t.id, t.dir, record);
    }
    return { ...(await manager.apply(t.id)), installedNow: !!t.dir };
  }

  async function install(id, onProgress) {
    const { entry, provider, dl } = await downloadable(id);
    const result = await installer.installFromCatalog(entry, dl, { onProgress: (p) => onProgress && onProgress({ id, ...p }), provider });
    const s = settings.get();
    const active = s.skin === id || (s.skinWallpaper && s.skinWallpaper.id === id);
    return { record: result.record, ...(await manager.state()), reapply: active };
  }

  return {
    async init() {
      await rm(trialRoot).catch(() => {});
      await manager.init();
    },
    catalog: (force) => catalog.load({ force: !!force }),
    async installed() {
      return { skins: manager.list(), hasBackup: !!manager.readBackup(), entitlement: await entitlements.status() };
    },
    install: (id, onProgress) => serial(() => install(id, onProgress)),
    installFile: (file) => serial(async () => {
      const st = await fs.promises.stat(file);
      if (st.size > LIMITS.packageBytes) throw new SkinError('too-large', 'the package is larger than allowed');
      const r = await installer.installFile(file, {});
      return { record: r.record, ...(await manager.state()) };
    }),
    apply: (id) => serial(() => manager.apply(id)),
    applyWallpaper: (id, file) => serial(() => manager.applyWallpaper(id, file)),
    useDefault: () => serial(() => manager.useDefault()),
    restore: () => serial(() => manager.restore()),
    remove: (id) => serial(() => manager.remove(id)),
    details: (id) => manager.details(id),
    previewStart: (id, onProgress) => serial(() => previewStart(id, onProgress)),
    previewEnd: (keep) => serial(() => previewEnd(!!keep)),
    // Files of the skin being previewed: images and fonts only, real types checked
    trialAsset(id, rel) {
      if (!trial || !trial.dir || trial.id !== id) return null;
      return readChecked(fileInside(trial.dir, rel), rel);
    },
    active: () => manager.activeTheme(),
    asset: (id, rel) => manager.readAsset(id, rel),

    sources() {
      return (settings.get().skinSources || []).map((s) => ({ url: s.url, addedAt: s.addedAt || null }));
    },
    addSource: (input) => serial(async () => {
      const url = normalizeCatalogUrl(input);
      if (url === official.url) throw new SkinError('catalog-invalid', 'this is already the official catalog');
      const list = Array.isArray(settings.get().skinSources) ? settings.get().skinSources : [];
      if (list.some((s) => s.url === url)) return list;
      if (list.length >= MAX_COMMUNITY_SOURCES) throw new SkinError('too-large', `you can add up to ${MAX_COMMUNITY_SOURCES} catalogs`);
      // Check it really is a catalog before keeping it
      const probe = new GitHubCatalogProvider({ id: providerIdForUrl(url), name: 'probe', url, downloads, cacheFile: path.join(cacheDir, 'probe.json') });
      const r = await probe.load({ force: true });
      await fs.promises.rm(path.join(cacheDir, 'probe.json'), { force: true });
      if (r.status.state !== 'online') throw new SkinError('catalog-invalid', r.status.error || 'the catalog could not be read');
      const next = [...list, { url, addedAt: new Date().toISOString() }];
      settings.set({ skinSources: next });
      return next;
    }),
    removeSource: (url) => serial(async () => {
      const next = (settings.get().skinSources || []).filter((s) => s.url !== url);
      community.delete(url);
      settings.set({ skinSources: next });
      return next;
    }),

    // Preview images are downloaded once, checked to be real images, and served from the cache
    async preview(key) {
      if (!/^[a-f0-9]{32}$/.test(key)) return null;
      const file = path.join(cacheDir, 'previews', `${key}.img`);
      try {
        const buf = await fs.promises.readFile(file);
        const type = imageType(buf);
        if (type) return { buf, type };
      } catch {
        /* not cached yet */
      }
      const p = catalog.preview(key);
      if (!p) return null;
      const { buf, type } = await downloads.fetchImage(p.url, { allowHost: (h) => p.provider.allowHost(h) });
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, buf);
      return { buf, type };
    },
    entitlementStatus: () => entitlements.status(),
    _internals: { root, manager, installer, registry, catalog, official, downloads, trial: () => trial },
  };
}

module.exports = { createSkinStore };
