'use strict';
// SkinCatalogService: merges every source into one list for the store and adds what the
// interface needs to know about each skin (installed? update available? compatible? locked?).
// The official catalog comes first, so a community catalog can never replace an official skin
// by reusing its id.
const crypto = require('crypto');
const { compareVersions } = require('./schema');

function previewKey(url) {
  return crypto.createHash('sha256').update(url).digest('hex').slice(0, 32);
}

class SkinCatalogService {
  constructor({ providers, links, entitlements, registry, appVersion }) {
    this.providers = providers; // () => [official, ...community]
    this.links = links;
    this.entitlements = entitlements;
    this.registry = registry;
    this.appVersion = appVersion;
    this.index = new Map(); // id -> { entry, provider }
    this.previews = new Map(); // key -> { url, provider }
    this.loaded = false;
  }

  async load({ force = false } = {}) {
    const providers = this.providers();
    const results = await Promise.all(providers.map(async (p) => ({ p, r: await p.load({ force }) })));
    const index = new Map();
    const previews = new Map();
    for (const { p, r } of results) {
      for (const entry of r.skins) {
        if (index.has(entry.id)) continue;
        index.set(entry.id, { entry, provider: p });
        previews.set(previewKey(entry.preview), { url: entry.preview, provider: p });
      }
    }
    this.index = index;
    this.previews = previews;
    this.loaded = true;
    // Only the official catalog may add links to the external sources section
    const official = results.filter(({ p }) => p.official).flatMap(({ r }) => r.externalSources || []);
    return {
      skins: [...index.values()].map(({ entry, provider }) => this.decorate(entry, provider)),
      external: this.links.merge(official),
      sources: results.map(({ r }) => r.status),
      entitlement: await this.entitlements.status(),
      appVersion: this.appVersion,
    };
  }

  decorate(entry, provider) {
    const rec = this.registry.get(entry.id);
    return {
      ...entry,
      previewUrl: `ddicon://skinpreview/${previewKey(entry.preview)}`,
      provider: { id: provider.id, name: provider.name, official: !!provider.official },
      compatible: compareVersions(this.appVersion, entry.minAppVersion) >= 0,
      locked: !this.entitlements.isEntitled(entry),
      installed: rec ? { version: rec.version } : null,
      updateAvailable: !!rec && rec.source && rec.source.provider === provider.id && compareVersions(entry.version, rec.version) > 0,
    };
  }

  async find(id) {
    if (!this.loaded) await this.load();
    return this.index.get(id) || null;
  }

  preview(key) {
    return this.previews.get(key) || null;
  }
}

module.exports = { SkinCatalogService, previewKey };
