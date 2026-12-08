'use strict';
// Downloads for the skin store: catalogs, preview images and packages.
// HTTPS only (also after redirects), size limits checked from the headers and again while
// streaming, a timeout, and the SHA-256 computed while the file is written.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { SkinError, LIMITS, httpsUrl, imageType } = require('./schema');

function randomName(ext = '') {
  return `${Date.now().toString(36)}-${crypto.randomBytes(6).toString('hex')}${ext}`;
}

class SkinDownloadManager {
  // fetcher(url, init) -> Response (Electron's net.fetch in the app, a fake in tests)
  constructor({ fetcher, tmpDir, userAgent = 'TT-Desk' }) {
    this.fetcher = fetcher;
    this.tmpDir = tmpDir;
    this.userAgent = userAgent;
  }

  async request(url, { maxBytes, timeoutMs, accept, allowHost }) {
    const href = httpsUrl(url, 'the address');
    if (allowHost && !allowHost(new URL(href).hostname)) throw new SkinError('host-not-allowed', `downloads from ${new URL(href).hostname} are not allowed`);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    let res;
    try {
      res = await this.fetcher(href, {
        signal: ctrl.signal,
        redirect: 'follow',
        headers: { 'user-agent': this.userAgent, accept: accept || '*/*' },
      });
    } catch (e) {
      clearTimeout(timer);
      if (e instanceof SkinError) throw e;
      throw new SkinError('network', ctrl.signal.aborted ? 'the download timed out' : 'no connection to the server');
    }
    // A redirect may only lead to another https address
    if (res.url && !String(res.url).startsWith('https://')) {
      clearTimeout(timer);
      throw new SkinError('not-https', 'the server redirected to an insecure (http) address');
    }
    if (res.url && allowHost && !allowHost(new URL(res.url).hostname)) {
      clearTimeout(timer);
      throw new SkinError('host-not-allowed', `the server redirected to ${new URL(res.url).hostname}, which is not allowed`);
    }
    if (!res.ok) {
      clearTimeout(timer);
      throw new SkinError(res.status === 404 ? 'not-found' : 'network', `the server answered HTTP ${res.status}`);
    }
    const declared = Number(res.headers && res.headers.get ? res.headers.get('content-length') : NaN);
    if (Number.isFinite(declared) && declared > maxBytes) {
      clearTimeout(timer);
      throw new SkinError('too-large', `the file is larger than ${Math.max(1, Math.round(maxBytes / 1048576))} MB`);
    }
    return { res, ctrl, timer };
  }

  // Reads the body chunk by chunk; `sink(chunk)` receives every chunk after the size check
  async consume({ res, ctrl, timer }, maxBytes, sink) {
    let received = 0;
    try {
      if (!res.body || !res.body.getReader) {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > maxBytes) throw new SkinError('too-large', 'the file is larger than allowed');
        await sink(buf);
        return buf.length;
      }
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        received += value.length;
        if (received > maxBytes) {
          ctrl.abort();
          reader.cancel().catch(() => {});
          throw new SkinError('too-large', `the file is larger than ${Math.max(1, Math.round(maxBytes / 1048576))} MB`);
        }
        await sink(Buffer.from(value.buffer, value.byteOffset, value.length), received);
      }
      return received;
    } catch (e) {
      if (e instanceof SkinError) throw e;
      throw new SkinError('network', ctrl.signal.aborted ? 'the download timed out' : 'the download was interrupted');
    } finally {
      clearTimeout(timer);
    }
  }

  // Small files kept in memory: catalogs and previews
  async fetchBuffer(url, { maxBytes = LIMITS.catalogBytes, timeoutMs = 20000, accept, allowHost } = {}) {
    const r = await this.request(url, { maxBytes, timeoutMs, accept, allowHost });
    const chunks = [];
    await this.consume(r, maxBytes, (c) => chunks.push(Buffer.from(c)));
    return Buffer.concat(chunks);
  }

  // A preview picture: only real PNG, JPEG or WebP images are accepted
  async fetchImage(url, { maxBytes = LIMITS.previewBytes, timeoutMs = 20000, allowHost } = {}) {
    const buf = await this.fetchBuffer(url, { maxBytes, timeoutMs, allowHost, accept: 'image/png,image/jpeg,image/webp' });
    const type = imageType(buf);
    if (!type) throw new SkinError('type-not-allowed', 'the preview is not a PNG, JPEG or WebP image');
    return { buf, type };
  }

  // A package, streamed to a temporary file. Verifies the SHA-256 before returning.
  async downloadToFile(url, { sha256, maxBytes = LIMITS.packageBytes, timeoutMs = 180000, onProgress, allowHost } = {}) {
    if (!sha256 || !/^[a-f0-9]{64}$/.test(sha256)) throw new SkinError('checksum', 'the catalog has no SHA-256 for this package');
    await fs.promises.mkdir(this.tmpDir, { recursive: true });
    const file = path.join(this.tmpDir, randomName('.ttskin'));
    const r = await this.request(url, { maxBytes, timeoutMs, allowHost, accept: 'application/zip,application/octet-stream' });
    const total = Number(r.res.headers && r.res.headers.get ? r.res.headers.get('content-length') : 0) || 0;
    const hash = crypto.createHash('sha256');
    const fh = await fs.promises.open(file, 'wx');
    let size = 0;
    try {
      size = await this.consume(r, maxBytes, async (chunk, received) => {
        hash.update(chunk);
        await fh.write(chunk);
        if (onProgress) onProgress({ received: received || chunk.length, total });
      });
    } catch (e) {
      await fh.close().catch(() => {});
      await fs.promises.rm(file, { force: true });
      throw e;
    }
    await fh.close();
    const digest = hash.digest('hex');
    if (digest !== sha256) {
      await fs.promises.rm(file, { force: true });
      throw new SkinError('checksum', 'the downloaded package does not match its SHA-256 checksum, so it was not installed');
    }
    return { file, size, sha256: digest };
  }

  // Removes temporary files left by an interrupted download
  async cleanTmp() {
    await fs.promises.rm(this.tmpDir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  }
}

module.exports = { SkinDownloadManager, randomName };
