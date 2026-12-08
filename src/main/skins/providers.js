'use strict';
// Where skins come from.
//
// SkinSourceProvider (interface)
//   id, name, official, kind ('catalog' | 'links')
//   async load({ force }) -> { skins, externalSources, status }
//
// GitHubCatalogProvider  — a catalog.json published on GitHub (the official TT Desk catalog, or a
//                          community catalog the user adds). Catalog, previews and packages must be
//                          on GitHub's own hosts. Falls back to the last good copy, then to the copy
//                          bundled with the app, so the store also works offline.
// ExternalLinkProvider   — websites that do not offer installable TT Desk packages (for example
//                          wallpaper sites). They are only ever shown as links that open in the
//                          browser: nothing is scraped or downloaded from them.
const fs = require('fs');
const path = require('path');
const { SkinError, parseCatalog, httpsUrl, cleanText } = require('./schema');

const GITHUB_HOSTS = ['raw.githubusercontent.com', 'github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', 'codeload.github.com'];

function isGitHubHost(host) {
  const h = String(host || '').toLowerCase();
  return GITHUB_HOSTS.includes(h) || /^[a-z0-9](?:[a-z0-9-]{0,38})\.github\.io$/.test(h);
}

// Accepts raw.githubusercontent.com, *.github.io, or a github.com "blob" link (turned into its raw form)
function normalizeCatalogUrl(input) {
  const href = httpsUrl(String(input || '').trim(), 'the catalog address');
  const u = new URL(href);
  if (u.hostname === 'github.com') {
    const m = /^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/.exec(u.pathname);
    if (!m) throw new SkinError('host-not-allowed', 'use the address of the catalog.json file (raw.githubusercontent.com or a github.com/…/blob/… link)');
    return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`;
  }
  const host = u.hostname.toLowerCase();
  if (!(host === 'raw.githubusercontent.com' || (host.endsWith('.github.io') && isGitHubHost(host)))) {
    throw new SkinError('host-not-allowed', 'skin catalogs must be hosted on GitHub (raw.githubusercontent.com or github.io)');
  }
  if (!/\.json$/i.test(u.pathname)) throw new SkinError('catalog-invalid', 'the address must end in .json');
  return u.href;
}

class SkinSourceProvider {
  constructor({ id, name, official = false, kind = 'catalog' }) {
    this.id = id;
    this.name = name;
    this.official = official;
    this.kind = kind;
  }

  // eslint-disable-next-line no-unused-vars
  async load(options) {
    throw new Error(`${this.constructor.name}.load() not implemented`);
  }
}

class GitHubCatalogProvider extends SkinSourceProvider {
  constructor({ id, name, url, official = false, downloads, cacheFile, bundledFile = null }) {
    super({ id, name, official, kind: 'catalog' });
    this.url = url;
    this.downloads = downloads;
    this.cacheFile = cacheFile;
    this.bundledFile = bundledFile;
    this.last = null;
  }

  allowHost(host) {
    return isGitHubHost(host);
  }

  parse(buf) {
    // The cached and bundled copies are copies of this same address, so they resolve the same way
    const cat = parseCatalog(buf, { sourceName: this.name, sourceUrl: null, baseUrl: this.url });
    // Every address in the catalog must also be on GitHub
    const skins = [];
    for (const s of cat.skins) {
      const hosts = [s.preview, s.download].filter(Boolean).map((u) => new URL(u).hostname);
      if (hosts.every((h) => this.allowHost(h))) skins.push(s);
      else cat.rejected.push({ id: s.id, reason: 'preview and download must be hosted on GitHub' });
    }
    return { ...cat, skins };
  }

  async load({ force = false } = {}) {
    if (this.last && !force && Date.now() - this.last.loadedAt < 10 * 60 * 1000) return this.last;
    let result = null;
    let error = null;
    try {
      const buf = await this.downloads.fetchBuffer(this.url, { allowHost: (h) => this.allowHost(h), accept: 'application/json' });
      const cat = this.parse(buf);
      await fs.promises.mkdir(path.dirname(this.cacheFile), { recursive: true });
      await fs.promises.writeFile(this.cacheFile + '.tmp', buf);
      await fs.promises.rename(this.cacheFile + '.tmp', this.cacheFile);
      result = { cat, state: 'online' };
    } catch (e) {
      error = e;
    }
    if (!result) {
      for (const [file, state] of [[this.cacheFile, 'cached'], [this.bundledFile, 'bundled']]) {
        if (!file) continue;
        try {
          result = { cat: this.parse(await fs.promises.readFile(file)), state };
          break;
        } catch {
          /* try the next copy */
        }
      }
    }
    const cat = result ? result.cat : { skins: [], externalSources: [], rejected: [], updated: '', name: this.name };
    this.last = {
      loadedAt: Date.now(),
      skins: cat.skins,
      externalSources: cat.externalSources,
      status: {
        id: this.id,
        name: cat.name || this.name,
        url: this.url,
        official: this.official,
        state: result ? result.state : 'error',
        error: error ? error.detail || error.message : null,
        updated: cat.updated || '',
        count: cat.skins.length,
        rejected: cat.rejected.slice(0, 20),
      },
    };
    return this.last;
  }
}

// Links only. Defaults ship with the app; the official catalog can add or replace them by id.
const DEFAULT_LINKS = [
  {
    id: 'unsplash-wallpapers',
    type: 'wallpapers',
    name: { en: 'Unsplash wallpapers', ar: 'خلفيات Unsplash' },
    description: { en: 'Free high-resolution photos. Check each photo’s license on the site.', ar: 'صور مجانية عالية الدقة. تحقّق من ترخيص كل صورة على الموقع.' },
    url: 'https://unsplash.com/wallpapers',
  },
  {
    id: 'pexels-wallpapers',
    type: 'wallpapers',
    name: { en: 'Pexels wallpapers', ar: 'خلفيات Pexels' },
    description: { en: 'Free stock photos and wallpapers.', ar: 'صور وخلفيات مجانية.' },
    url: 'https://www.pexels.com/search/wallpaper/',
  },
  {
    id: 'wikimedia-featured',
    type: 'wallpapers',
    name: { en: 'Wikimedia Commons featured pictures', ar: 'الصور المختارة في ويكيميديا كومنز' },
    description: { en: 'Freely licensed photos chosen by the community.', ar: 'صور بتراخيص حرة يختارها المجتمع.' },
    url: 'https://commons.wikimedia.org/wiki/Commons:Featured_pictures',
  },
  {
    id: 'github-tt-desk-skins',
    type: 'skins',
    name: { en: 'Community skins on GitHub', ar: 'سكنات المجتمع على GitHub' },
    description: { en: 'Repositories tagged tt-desk-skin. Add a catalog in Sources to install from one.', ar: 'مستودعات بوسم tt-desk-skin. أضف الكتالوج من «المصادر» للتثبيت منه.' },
    url: 'https://github.com/topics/tt-desk-skin',
  },
];

class ExternalLinkProvider extends SkinSourceProvider {
  constructor({ links = DEFAULT_LINKS } = {}) {
    super({ id: 'external-links', name: 'External sources', official: true, kind: 'links' });
    this.links = links;
  }

  // Catalog-provided links override the built-in ones with the same id
  merge(fromCatalogs = []) {
    const byId = new Map();
    for (const l of [...this.links, ...fromCatalogs]) {
      try {
        byId.set(l.id, { ...l, url: httpsUrl(l.url, 'link'), name: l.name, type: l.type === 'skins' ? 'skins' : 'wallpapers' });
      } catch {
        /* invalid link: skip */
      }
    }
    return [...byId.values()];
  }

  async load() {
    return { skins: [], externalSources: this.merge(), status: { id: this.id, name: this.name, state: 'online', official: true, count: 0, rejected: [] } };
  }
}

function providerIdForUrl(url) {
  const u = new URL(url);
  return cleanText(`community-${u.hostname}${u.pathname}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'), 80).replace(/-+$/, '');
}

module.exports = { SkinSourceProvider, GitHubCatalogProvider, ExternalLinkProvider, isGitHubHost, normalizeCatalogUrl, providerIdForUrl, DEFAULT_LINKS };
