'use strict';
// Downloads: HTTPS only, allowed hosts, size limits and SHA-256 verification.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { SkinDownloadManager } = require('../src/main/skins/download');
const f = require('./helpers/skin-fixtures');

const URL_PKG = 'https://raw.githubusercontent.com/o/r/main/p.ttskin';
const pkg = f.makePackage();

function manager(routes, log) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skd-'));
  return { dm: new SkinDownloadManager({ fetcher: f.fakeFetch(routes, log), tmpDir }), tmpDir };
}

const err = async (p) => {
  try {
    await p;
  } catch (e) {
    return e;
  }
  return null;
};

test('a package is streamed to a temporary file and its SHA-256 verified', async () => {
  const { dm, tmpDir } = manager({ [URL_PKG]: { body: pkg, chunk: 300 } });
  const progress = [];
  const r = await dm.downloadToFile(URL_PKG, { sha256: f.sha256(pkg), onProgress: (p) => progress.push(p.received) });
  assert.strictEqual(r.size, pkg.length);
  assert.ok(r.file.startsWith(tmpDir));
  assert.deepStrictEqual(fs.readFileSync(r.file), pkg);
  assert.ok(progress.length > 2 && progress[progress.length - 1] === pkg.length);
});

test('a checksum mismatch deletes the file', async () => {
  const { dm, tmpDir } = manager({ [URL_PKG]: pkg });
  const e = await err(dm.downloadToFile(URL_PKG, { sha256: 'a'.repeat(64) }));
  assert.strictEqual(e.code, 'checksum');
  assert.deepStrictEqual(fs.readdirSync(tmpDir), []);
  assert.strictEqual((await err(dm.downloadToFile(URL_PKG, {}))).code, 'checksum');
});

test('only https, also after redirects', async () => {
  const log = [];
  const { dm } = manager({ [URL_PKG]: { body: pkg, url: 'http://evil.example.com/p.ttskin' } }, log);
  assert.strictEqual((await err(dm.downloadToFile('http://raw.githubusercontent.com/o/r/main/p.ttskin', { sha256: f.sha256(pkg) }))).code, 'not-https');
  assert.strictEqual((await err(dm.fetchBuffer('file:///etc/passwd'))).code, 'not-https');
  assert.deepStrictEqual(log, [], 'nothing is requested for a non-https address');
  assert.strictEqual((await err(dm.downloadToFile(URL_PKG, { sha256: f.sha256(pkg) }))).code, 'not-https');
});

test('allowed hosts are checked before and after redirects', async () => {
  const github = (h) => h === 'raw.githubusercontent.com';
  const { dm } = manager({ [URL_PKG]: { body: pkg, url: 'https://evil.example.com/p.ttskin' }, 'https://evil.example.com/x': pkg });
  assert.strictEqual((await err(dm.fetchBuffer('https://evil.example.com/x', { allowHost: github }))).code, 'host-not-allowed');
  assert.strictEqual((await err(dm.downloadToFile(URL_PKG, { sha256: f.sha256(pkg), allowHost: github }))).code, 'host-not-allowed');
});

test('size limits: from the header and while streaming', async () => {
  const big = Buffer.alloc(50000, 1);
  const { dm, tmpDir } = manager({
    'https://x.example/declared': big,
    'https://x.example/hidden': { body: big, noLength: true, chunk: 4000 },
    'https://x.example/lying': { body: big, headers: { 'content-length': '10' }, chunk: 4000 },
  });
  for (const u of ['declared', 'hidden', 'lying']) {
    const e = await err(dm.downloadToFile(`https://x.example/${u}`, { sha256: f.sha256(big), maxBytes: 20000 }));
    assert.strictEqual(e && e.code, 'too-large', u);
  }
  assert.deepStrictEqual(fs.readdirSync(tmpDir), []);
});

test('server errors, network errors and timeouts', async () => {
  const { dm } = manager({ 'https://x.example/500': { status: 500, body: 'x' }, 'https://x.example/down': { throw: 'ECONNRESET' }, 'https://x.example/slow': { body: Buffer.alloc(10000), chunk: 100, delay: 50 } });
  assert.strictEqual((await err(dm.fetchBuffer('https://x.example/missing'))).code, 'not-found');
  assert.strictEqual((await err(dm.fetchBuffer('https://x.example/500'))).code, 'network');
  assert.strictEqual((await err(dm.fetchBuffer('https://x.example/down'))).code, 'network');
  const slow = await err(dm.fetchBuffer('https://x.example/slow', { timeoutMs: 200 }));
  assert.strictEqual(slow.code, 'network');
  assert.match(slow.message, /timed out/);
});

test('previews must be real images', async () => {
  const { dm } = manager({ 'https://x.example/a.png': f.png(), 'https://x.example/b.png': '<svg onload=alert(1)>' });
  assert.strictEqual((await dm.fetchImage('https://x.example/a.png')).type, 'image/png');
  assert.strictEqual((await err(dm.fetchImage('https://x.example/b.png'))).code, 'type-not-allowed');
});
