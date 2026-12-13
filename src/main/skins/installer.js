'use strict';
// Installs skin packages. Every install goes through the same steps:
//   download (HTTPS, size limit, SHA-256)  ->  unpack into a private staging folder (safe ZIP)
//   ->  validate the unpacked files  ->  swap the folder into place  ->  record it in installed.json
// The swap is atomic: the previous version is moved aside first and moved back if anything fails,
// so a failed update never leaves a half-installed skin.
const fs = require('fs');
const path = require('path');
const { SkinError, ID_RE } = require('./schema');
const { safeExtract } = require('./zip');
const { randomName } = require('./download');

const rm = (p) => fs.promises.rm(p, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

// Renames can fail for a moment on Windows while an antivirus scans new files: retry briefly
async function rename(from, to) {
  for (let i = 0; ; i++) {
    try {
      await fs.promises.rename(from, to);
      return;
    } catch (e) {
      if (i >= 6 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      await new Promise((r) => setTimeout(r, 120 * (i + 1)));
    }
  }
}

// installed.json: { version: 1, skins: { [id]: record } }, written atomically
class SkinRegistry {
  constructor(file) {
    this.file = file;
    this.data = null;
  }

  load() {
    if (this.data) return this.data;
    try {
      const d = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      this.data = d && typeof d.skins === 'object' && d.skins ? { version: 1, skins: d.skins } : { version: 1, skins: {} };
    } catch {
      this.data = { version: 1, skins: {} };
    }
    return this.data;
  }

  all() {
    return Object.values(this.load().skins);
  }

  get(id) {
    return this.load().skins[id] || null;
  }

  async write(next) {
    await fs.promises.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${randomName('.tmp')}`;
    await fs.promises.writeFile(tmp, JSON.stringify(next, null, 2));
    await rename(tmp, this.file);
    this.data = next;
  }

  async put(record) {
    const cur = this.load();
    await this.write({ version: 1, skins: { ...cur.skins, [record.id]: record } });
  }

  async delete(id) {
    const cur = this.load();
    const skins = { ...cur.skins };
    delete skins[id];
    await this.write({ version: 1, skins });
  }
}

const expectedOf = (entry) => ({ id: entry.id, version: entry.version, type: entry.type });

function catalogRecord(entry, provider, sha256) {
  return {
    sha256,
    tier: entry.tier,
    category: entry.category,
    name: entry.name,
    source: { provider: provider ? provider.id : null, name: entry.source.name, url: entry.source.url, official: !!(provider && provider.official) },
    license: entry.license,
  };
}

// The installed.json record of a validated theme
function fullRecord(theme, record = {}) {
  return {
    id: theme.id,
    type: theme.type,
    version: theme.version,
    name: record.name || theme.name,
    tier: record.tier || 'free',
    category: record.category || null,
    sha256: record.sha256 || null,
    source: record.source || { provider: 'local', name: 'Local file', url: null, official: false },
    license: record.license || { name: theme.license || '', url: null },
    installedAt: new Date().toISOString(),
  };
}

class SkinInstaller {
  constructor({ root, downloads, validator, appVersion, registry }) {
    this.root = root;
    this.installedDir = path.join(root, 'installed');
    this.stagingDir = path.join(root, 'staging');
    this.downloads = downloads;
    this.validator = validator;
    this.appVersion = appVersion;
    this.registry = registry;
  }

  dirFor(id) {
    if (!ID_RE.test(id)) throw new SkinError('not-found', 'invalid skin id');
    return path.join(this.installedDir, id);
  }

  // Removes leftovers of an interrupted install (staging folders, temporary downloads)
  async cleanup() {
    await rm(this.stagingDir);
    await this.downloads.cleanTmp();
  }

  // entry: parsed catalog entry; download: { url, sha256 } from the entitlement service
  async installFromCatalog(entry, download, { onProgress, provider } = {}) {
    const { file, sha256 } = await this.downloadEntry(entry, download, { onProgress, provider });
    try {
      return await this.installFile(file, { expected: expectedOf(entry), onProgress, record: catalogRecord(entry, provider, sha256) });
    } finally {
      await fs.promises.rm(file, { force: true }).catch(() => {});
    }
  }

  // Downloads a catalog package (HTTPS, size limit, SHA-256) into a temporary file
  async downloadEntry(entry, download, { onProgress, provider } = {}) {
    if (!download || !download.url) throw new SkinError('locked', 'this skin cannot be downloaded');
    if (onProgress) onProgress({ phase: 'download', received: 0, total: entry.size || 0 });
    return this.downloads.downloadToFile(download.url, {
      sha256: download.sha256,
      allowHost: provider && provider.allowHost ? (h) => provider.allowHost(h) : undefined,
      onProgress: (p) => onProgress && onProgress({ phase: 'download', ...p, total: p.total || entry.size || 0 }),
    });
  }

  // Unpacks and fully validates a package into `dir` (a private folder). Nothing is installed.
  async stage(zipFile, dir, { expected = null, onProgress } = {}) {
    if (onProgress) onProgress({ phase: 'extract' });
    await safeExtract(zipFile, dir);
    if (onProgress) onProgress({ phase: 'verify' });
    const { theme } = await this.validator.validateDir(dir, { expected, appVersion: this.appVersion });
    return theme;
  }

  // Installs a package file (from the catalog, or a local file chosen by a skin author)
  async installFile(zipFile, { expected = null, record = {}, onProgress } = {}) {
    await fs.promises.mkdir(this.stagingDir, { recursive: true });
    const staging = path.join(this.stagingDir, randomName());
    try {
      const theme = await this.stage(zipFile, staging, { expected, onProgress });
      if (onProgress) onProgress({ phase: 'install' });
      const full = fullRecord(theme, record);
      await this.commit(theme.id, staging, full);
      return { record: full, theme };
    } finally {
      await rm(staging).catch(() => {});
    }
  }

  // Moves `staging` to installed/<id>. On any failure the previous version is put back.
  async commit(id, staging, record) {
    await fs.promises.mkdir(this.installedDir, { recursive: true });
    const target = this.dirFor(id);
    const aside = path.join(this.stagingDir, `${id}.previous-${randomName()}`);
    const hadPrevious = fs.existsSync(target);
    if (hadPrevious) await rename(target, aside);
    try {
      await rename(staging, target);
      await this.registry.put(record);
    } catch (e) {
      await rm(target).catch(() => {});
      if (hadPrevious) await rename(aside, target).catch(() => {});
      throw e instanceof SkinError ? e : new SkinError('install-failed', `the skin could not be installed (${e.code || e.message})`);
    }
    if (hadPrevious) await rm(aside).catch(() => {});
  }

  async uninstall(id) {
    const target = this.dirFor(id);
    const aside = path.join(this.stagingDir, `${id}.removed-${randomName()}`);
    await fs.promises.mkdir(this.stagingDir, { recursive: true });
    if (fs.existsSync(target)) await rename(target, aside);
    try {
      await this.registry.delete(id);
    } catch (e) {
      if (fs.existsSync(aside)) await rename(aside, target).catch(() => {});
      throw new SkinError('install-failed', `the skin could not be removed (${e.code || e.message})`);
    }
    await rm(aside).catch(() => {});
  }
}

module.exports = { SkinInstaller, SkinRegistry, expectedOf, catalogRecord, fullRecord, rm };
