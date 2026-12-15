'use strict';
// TT Desk Gaming T07b — stream keys saved encrypted with the operating system's key store (Electron safeStorage:
// Keychain on macOS, DPAPI on Windows, GNOME keyring / KWallet on Linux).
// - The server URL and the key are encrypted together; only the platform, the name, the server's host name and dates
//   are kept in clear, and only those ever leave the main process (list/save return no secret).
// - Nothing is saved when the system has no real secure storage (Linux "basic_text" = a hardcoded password).
// - Secrets never appear in logs, settings.json or error messages; errors are short codes.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PLATFORMS = ['youtube', 'twitch', 'kick', 'facebook', 'custom'];
const MAX_ENTRIES = 20;
const MAX_KEY = 1024;
const MAX_SERVER = 512;
const MAX_LABEL = 60;
const PRINTABLE = /^[\x21-\x7e]+$/; // stream keys: printable ASCII, no spaces

function checkServer(server) {
  const s = String(server || '').trim();
  if (!s || s.length > MAX_SERVER || !PRINTABLE.test(s)) return null;
  let u;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (!['rtmp:', 'rtmps:'].includes(u.protocol) || !u.hostname || u.username || u.password) return null;
  return { url: s, host: u.hostname.toLowerCase() };
}

function checkKey(key) {
  const k = String(key || '').trim();
  return k && k.length <= MAX_KEY && PRINTABLE.test(k) ? k : null;
}

function checkLabel(label) {
  const l = String(label == null ? '' : label).trim();
  if (l.length > MAX_LABEL || /[\u0000-\u001f\u007f]/.test(l)) return null;
  return l;
}

function publicView(e) {
  return { id: e.id, platform: e.platform, label: e.label, host: e.host, savedAt: e.savedAt, updatedAt: e.updatedAt };
}

class StreamKeys {
  /**
   * @param {string} file  where the encrypted entries live (TT Desk's user-data folder)
   * @param {object} safeStorage  Electron's safeStorage (async API)
   * @param {string} platform  process.platform
   */
  constructor(file, safeStorage, platform = process.platform) {
    this.file = file;
    this.ss = safeStorage;
    this.platform = platform;
    this.queue = Promise.resolve();
  }

  // Is there real secure storage? { secure, reason: null | 'no-keyring' | 'not-ready' | 'unavailable', store }
  async status() {
    let store = this.platform === 'darwin' ? 'keychain' : this.platform === 'win32' ? 'dpapi' : null;
    if (this.platform === 'linux') {
      try {
        store = this.ss.getSelectedStorageBackend();
      } catch {
        store = 'unknown';
      }
      if (store === 'basic_text') return { secure: false, reason: 'no-keyring', store };
      if (store === 'unknown') return { secure: false, reason: 'not-ready', store };
    }
    let ok = false;
    try {
      ok = await this.ss.isAsyncEncryptionAvailable();
    } catch {
      ok = false;
    }
    return ok ? { secure: true, reason: null, store } : { secure: false, reason: 'unavailable', store };
  }

  read() {
    let data;
    try {
      data = JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch (e) {
      if (e.code !== 'ENOENT' && fs.existsSync(this.file)) {
        // unreadable file: keep it aside (never delete it) and start empty
        try {
          fs.renameSync(this.file, `${this.file}.unreadable-${Date.now()}`);
        } catch {
          /* ignore */
        }
      }
      return { version: 1, entries: [] };
    }
    const entries = Array.isArray(data && data.entries) ? data.entries.filter((e) => e && typeof e.id === 'string' && typeof e.enc === 'string') : [];
    return { version: 1, entries };
  }

  write(data) {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    try {
      fs.chmodSync(this.file, 0o600);
    } catch {
      /* Windows */
    }
  }

  // one change at a time, so two quick saves cannot overwrite each other
  serial(fn) {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => {});
    return run;
  }

  list() {
    return this.read().entries.map(publicView);
  }

  // A key the system can no longer decrypt (key store reset, other user or computer) -> 'unreadable', never a raw error
  async decrypt(entry) {
    try {
      const r = await this.ss.decryptStringAsync(Buffer.from(entry.enc, 'base64'));
      const text = r && typeof r === 'object' ? r.result : r;
      const value = JSON.parse(text);
      if (!value || typeof value.server !== 'string' || typeof value.key !== 'string') throw new Error('shape');
      return { value, reEncrypt: !!(r && r.shouldReEncrypt) };
    } catch {
      throw new Error('unreadable');
    }
  }

  /**
   * Add (no id) or replace (id) a stream key. For a replace, an empty server or key keeps the saved one.
   * Returns the public view of the entry (never the server URL or the key).
   */
  save(input = {}) {
    return this.serial(async () => {
      const st = await this.status();
      if (!st.secure) throw new Error(`not-secure:${st.reason}`);
      const platform = String(input.platform || '');
      if (!PLATFORMS.includes(platform)) throw new Error('bad-platform');
      const label = checkLabel(input.label);
      if (label === null) throw new Error('bad-label');
      const data = this.read();
      const old = input.id ? data.entries.find((e) => e.id === input.id) : null;
      if (input.id && !old) throw new Error('not-found');
      if (!old && data.entries.length >= MAX_ENTRIES) throw new Error('too-many');
      const serverIn = String(input.server || '').trim();
      const keyIn = String(input.key || '').trim();
      let server = serverIn ? checkServer(serverIn) : null;
      if (serverIn && !server) throw new Error('bad-server');
      let key = keyIn ? checkKey(keyIn) : null;
      if (keyIn && !key) throw new Error('bad-key');
      if (old && (!server || !key)) {
        const prev = (await this.decrypt(old)).value;
        if (!server) server = checkServer(prev.server);
        if (!key) key = checkKey(prev.key);
      }
      if (!server) throw new Error('bad-server');
      if (!key) throw new Error('bad-key');
      const enc = await this.ss.encryptStringAsync(JSON.stringify({ server: server.url, key }));
      const now = new Date().toISOString();
      const entry = {
        id: old ? old.id : crypto.randomUUID(),
        platform,
        label: label || null,
        host: server.host,
        savedAt: old ? old.savedAt : now,
        updatedAt: now,
        enc: Buffer.from(enc).toString('base64'),
      };
      data.entries = old ? data.entries.map((e) => (e.id === old.id ? entry : e)) : [...data.entries, entry];
      this.write(data);
      return publicView(entry);
    });
  }

  remove(id) {
    return this.serial(async () => {
      const data = this.read();
      const n = data.entries.length;
      data.entries = data.entries.filter((e) => e.id !== id);
      if (data.entries.length === n) return false;
      this.write(data);
      return true;
    });
  }

  // Main process only (TT Live Studio, T08+): never exposed over IPC.
  secret(id) {
    return this.serial(async () => {
      const data = this.read();
      const e = data.entries.find((x) => x.id === id);
      if (!e) throw new Error('not-found');
      const { value, reEncrypt } = await this.decrypt(e);
      if (reEncrypt) {
        e.enc = Buffer.from(await this.ss.encryptStringAsync(JSON.stringify(value))).toString('base64');
        this.write(data);
      }
      return { platform: e.platform, server: value.server, key: value.key };
    });
  }
}

module.exports = { StreamKeys, PLATFORMS, MAX_ENTRIES, checkServer, checkKey, checkLabel };
