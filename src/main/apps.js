'use strict';
// App list (names come from the device) and app icons (fetched from Google Play, cached on disk).
const fs = require('fs');
const path = require('path');
const { listAppsWithServer } = require('./session');
const { parsePlayStoreIcon } = require('./parsers');

const MISS_TTL = 7 * 24 * 3600 * 1000;

class AppService {
  constructor({ adb, tools, cacheDir, fetcher, getSettings, onIcon }) {
    this.adb = adb;
    this.tools = tools;
    this.cacheDir = cacheDir;
    this.iconDir = path.join(cacheDir, 'icons');
    this.fetcher = fetcher;
    this.getSettings = getSettings;
    this.onIcon = onIcon;
    this.queue = [];
    this.active = 0;
    this.pending = new Set();
    fs.mkdirSync(this.iconDir, { recursive: true });
  }

  listFile(serial) {
    return path.join(this.cacheDir, 'apps-' + serial.replace(/[^\w.-]/g, '_') + '.json');
  }

  iconFile(pkg) {
    return path.join(this.iconDir, pkg + '.img');
  }

  missFile(pkg) {
    return path.join(this.iconDir, pkg + '.miss');
  }

  iconUrl(pkg) {
    if (fs.existsSync(this.iconFile(pkg))) return `ddicon://app/${pkg}`;
    return null;
  }

  async list(serial, { refresh = false } = {}) {
    const file = this.listFile(serial);
    let apps = null;
    if (!refresh) {
      try {
        apps = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch {
        apps = null;
      }
    }
    if (!apps) {
      const t = await this.tools.detect();
      if (t.server) {
        try {
          apps = await listAppsWithServer(this.adb, serial, t.server);
        } catch {
          apps = null;
        }
      }
      if (!apps || !apps.length) apps = await this.adb.listPackagesFallback(serial);
      apps.sort((a, b) => a.name.localeCompare(b.name));
      fs.writeFileSync(file, JSON.stringify(apps));
    }
    const result = apps.map((a) => ({ ...a, icon: this.iconUrl(a.pkg) }));
    if (this.getSettings().fetchIcons) {
      for (const a of result) if (!a.icon) this.enqueue(a.pkg);
    }
    return result;
  }

  enqueue(pkg) {
    if (this.pending.has(pkg)) return;
    try {
      const st = fs.statSync(this.missFile(pkg));
      if (Date.now() - st.mtimeMs < MISS_TTL) return;
    } catch {
      /* no miss marker */
    }
    this.pending.add(pkg);
    this.queue.push(pkg);
    this.pump();
  }

  pump() {
    while (this.active < 4 && this.queue.length) {
      const pkg = this.queue.shift();
      this.active++;
      this.fetchIcon(pkg)
        .then((ok) => {
          if (ok) this.onIcon(pkg, `ddicon://app/${pkg}?v=${Date.now()}`);
        })
        .catch(() => {})
        .finally(() => {
          this.active--;
          this.pending.delete(pkg);
          this.pump();
        });
    }
  }

  async fetchIcon(pkg) {
    const timeout = (ms) => new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms));
    try {
      const page = await Promise.race([
        this.fetcher(`https://play.google.com/store/apps/details?id=${encodeURIComponent(pkg)}&hl=en&gl=US`),
        timeout(15000),
      ]);
      if (!page.ok) throw new Error('not on play');
      const url = parsePlayStoreIcon(await page.text());
      if (!url) throw new Error('no icon');
      const img = await Promise.race([this.fetcher(url), timeout(15000)]);
      if (!img.ok) throw new Error('img failed');
      const buf = Buffer.from(await img.arrayBuffer());
      if (buf.length < 100) throw new Error('img too small');
      fs.writeFileSync(this.iconFile(pkg), buf);
      return true;
    } catch {
      fs.writeFileSync(this.missFile(pkg), '');
      return false;
    }
  }

  // Lets the user set a custom icon for an app
  setCustomIcon(pkg, sourceFile) {
    fs.copyFileSync(sourceFile, this.iconFile(pkg));
    return `ddicon://app/${pkg}?v=${Date.now()}`;
  }

  iconPath(pkg) {
    if (!/^[A-Za-z][\w]*(\.[\w]+)+$/.test(pkg)) return null;
    const f = this.iconFile(pkg);
    return fs.existsSync(f) ? f : null;
  }
}

module.exports = { AppService };
