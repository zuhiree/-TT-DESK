'use strict';
// T07b: stream keys saved encrypted (Electron safeStorage stand-in), never returned to the window
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { StreamKeys, MAX_ENTRIES } = require('../src/main/secrets');

// Reversible stand-in for safeStorage: marks its output so a test can tell ciphertext from plain text
class FakeSafeStorage {
  constructor({ backend = 'gnome_libsecret', available = true, reEncrypt = false } = {}) {
    Object.assign(this, { backend, available, reEncrypt, encrypted: 0 });
  }
  getSelectedStorageBackend() {
    return this.backend;
  }
  async isAsyncEncryptionAvailable() {
    return this.available;
  }
  async encryptStringAsync(text) {
    this.encrypted++;
    return Buffer.concat([Buffer.from('ENC1'), Buffer.from(Buffer.from(text, 'utf8').map((b) => b ^ 0x5a))]);
  }
  async decryptStringAsync(buf) {
    assert.strictEqual(buf.subarray(0, 4).toString(), 'ENC1');
    return { result: Buffer.from(buf.subarray(4).map((b) => b ^ 0x5a)).toString('utf8'), shouldReEncrypt: this.reEncrypt };
  }
}

const KEY = 'live_123456789_AbCdEfSECRET';
const SERVER = 'rtmps://ingest.example-live.net:443/app/';
const tmpFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tt-keys-')), 'stream-keys.json');
const make = (opts, platform = 'linux') => {
  const file = tmpFile();
  const ss = new FakeSafeStorage(opts);
  return { file, ss, keys: new StreamKeys(file, ss, platform) };
};
const CODE = /^[a-z-]+(:[a-z-]+)?$/;

test('secure storage is detected per system; Linux without a keyring (basic_text) is not secure', async () => {
  assert.deepStrictEqual(await make({ backend: 'basic_text' }).keys.status(), { secure: false, reason: 'no-keyring', store: 'basic_text' });
  assert.deepStrictEqual(await make({ backend: 'unknown' }).keys.status(), { secure: false, reason: 'not-ready', store: 'unknown' });
  assert.deepStrictEqual(await make({ backend: 'gnome_libsecret' }).keys.status(), { secure: true, reason: null, store: 'gnome_libsecret' });
  assert.deepStrictEqual(await make({ backend: 'kwallet6' }).keys.status(), { secure: true, reason: null, store: 'kwallet6' });
  assert.deepStrictEqual(await make({}, 'darwin').keys.status(), { secure: true, reason: null, store: 'keychain' });
  assert.deepStrictEqual(await make({}, 'win32').keys.status(), { secure: true, reason: null, store: 'dpapi' });
  assert.deepStrictEqual(await make({ available: false }, 'darwin').keys.status(), { secure: false, reason: 'unavailable', store: 'keychain' });
});

test('a saved key: the window gets platform, name, host and dates only; the file holds no server URL or key', async () => {
  const { keys, file, ss } = make();
  const pub = await keys.save({ platform: 'twitch', label: 'Main channel', server: `  ${SERVER} `, key: ` ${KEY}\n` });
  assert.deepStrictEqual(Object.keys(pub).sort(), ['host', 'id', 'label', 'platform', 'savedAt', 'updatedAt']);
  assert.strictEqual(pub.host, 'ingest.example-live.net');
  assert.strictEqual(pub.label, 'Main channel');
  assert.strictEqual(ss.encrypted, 1);
  assert.deepStrictEqual(keys.list(), [pub]);
  const raw = fs.readFileSync(file, 'utf8');
  assert.ok(!raw.includes(KEY) && !raw.includes('SECRET') && !raw.includes(SERVER) && !raw.includes('/app/'), 'no secret in the file');
  assert.ok(raw.includes('ingest.example-live.net'), 'the host name is kept for display');
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(!fs.existsSync(`${file}.tmp`));
  // the main process (TT Live Studio, later) can read it back
  assert.deepStrictEqual(await keys.secret(pub.id), { platform: 'twitch', server: SERVER, key: KEY });
});

test('replace: an empty server or key keeps the saved one; first saved date kept', async () => {
  const { keys } = make();
  const a = await keys.save({ platform: 'youtube', server: 'rtmp://a.rtmp.example.com/live2', key: 'abcd-efgh-ijkl' });
  await new Promise((r) => setTimeout(r, 5));
  const b = await keys.save({ id: a.id, platform: 'youtube', label: 'Gaming', server: '', key: 'new-key-1234' });
  assert.strictEqual(b.id, a.id);
  assert.strictEqual(b.savedAt, a.savedAt);
  assert.notStrictEqual(b.updatedAt, a.updatedAt);
  assert.deepStrictEqual(await keys.secret(a.id), { platform: 'youtube', server: 'rtmp://a.rtmp.example.com/live2', key: 'new-key-1234' });
  await keys.save({ id: a.id, platform: 'youtube', server: 'rtmps://b.rtmps.example.com/live2', key: '' });
  assert.deepStrictEqual(await keys.secret(a.id), { platform: 'youtube', server: 'rtmps://b.rtmps.example.com/live2', key: 'new-key-1234' });
  assert.strictEqual(keys.list().length, 1);
  assert.strictEqual(keys.list()[0].host, 'b.rtmps.example.com');
});

test('nothing is saved without real secure storage', async () => {
  for (const opts of [{ backend: 'basic_text' }, { backend: 'unknown' }, { available: false }]) {
    const { keys, file, ss } = make(opts);
    await assert.rejects(keys.save({ platform: 'kick', server: SERVER, key: KEY }), (e) => /^not-secure:/.test(e.message) && !e.message.includes(KEY));
    assert.ok(!fs.existsSync(file));
    assert.strictEqual(ss.encrypted, 0);
  }
});

test('checks: platform, server address, key, name, limits; errors are short codes without the key', async () => {
  const { keys } = make();
  const bad = [
    [{ platform: 'myspace', server: SERVER, key: KEY }, 'bad-platform'],
    [{ platform: 'custom', server: `https://example.com/${KEY}`, key: KEY }, 'bad-server'],
    [{ platform: 'custom', server: `rtmp://user:${KEY}@example.com/app`, key: KEY }, 'bad-server'],
    [{ platform: 'custom', server: 'rtmp:///app', key: KEY }, 'bad-server'],
    [{ platform: 'custom', server: 'rtmp://exa mple.com/app', key: KEY }, 'bad-server'],
    [{ platform: 'custom', server: '', key: KEY }, 'bad-server'],
    [{ platform: 'custom', server: SERVER, key: `has space ${KEY}` }, 'bad-key'],
    [{ platform: 'custom', server: SERVER, key: '' }, 'bad-key'],
    [{ platform: 'custom', server: SERVER, key: 'x'.repeat(1025) }, 'bad-key'],
    [{ platform: 'custom', server: SERVER, key: KEY, label: 'x'.repeat(61) }, 'bad-label'],
    [{ platform: 'custom', server: SERVER, key: KEY, label: 'a\u0007b' }, 'bad-label'],
    [{ id: 'nope', platform: 'custom', server: SERVER, key: KEY }, 'not-found'],
  ];
  for (const [input, code] of bad) {
    await assert.rejects(keys.save(input), (e) => e.message === code && CODE.test(e.message), `${code}: ${JSON.stringify(input).slice(0, 60)}`);
  }
  assert.deepStrictEqual(keys.list(), []);
  for (let i = 0; i < MAX_ENTRIES; i++) await keys.save({ platform: 'custom', server: SERVER, key: `${KEY}${i}` });
  await assert.rejects(keys.save({ platform: 'custom', server: SERVER, key: KEY }), /too-many/);
  assert.strictEqual(keys.list().length, MAX_ENTRIES);
});

test('several quick saves are all kept (one change at a time)', async () => {
  const { keys } = make();
  await Promise.all(['youtube', 'twitch', 'kick', 'facebook', 'custom'].map((p, i) => keys.save({ platform: p, server: SERVER, key: `${KEY}${i}` })));
  assert.deepStrictEqual(keys.list().map((e) => e.platform).sort(), ['custom', 'facebook', 'kick', 'twitch', 'youtube']);
});

test('delete removes only that key', async () => {
  const { keys, file } = make();
  const a = await keys.save({ platform: 'kick', server: SERVER, key: `${KEY}a` });
  const b = await keys.save({ platform: 'kick', server: SERVER, key: `${KEY}b` });
  assert.strictEqual(await keys.remove(a.id), true);
  assert.strictEqual(await keys.remove(a.id), false);
  assert.deepStrictEqual(keys.list().map((e) => e.id), [b.id]);
  await assert.rejects(keys.secret(a.id), /not-found/);
  assert.ok(!fs.readFileSync(file, 'utf8').includes(a.id));
});

test('an unreadable file is set aside, never deleted, and the list starts empty', async () => {
  const { keys, file } = make();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, '{ not json');
  assert.deepStrictEqual(keys.list(), []);
  const aside = fs.readdirSync(path.dirname(file)).filter((n) => n.startsWith('stream-keys.json.unreadable-'));
  assert.strictEqual(aside.length, 1);
  assert.strictEqual(fs.readFileSync(path.join(path.dirname(file), aside[0]), 'utf8'), '{ not json');
});

test('when the system asks for it, a key is encrypted again on read', async () => {
  const { keys, ss, file } = make();
  const a = await keys.save({ platform: 'facebook', server: SERVER, key: KEY });
  ss.reEncrypt = true;
  assert.strictEqual((await keys.secret(a.id)).key, KEY);
  assert.strictEqual(ss.encrypted, 2, 'encrypted again and written back');
  ss.reEncrypt = false;
  assert.deepStrictEqual(await keys.secret(a.id), { platform: 'facebook', server: SERVER, key: KEY });
  assert.ok(!fs.readFileSync(file, 'utf8').includes(KEY));
});

test('a key the system can no longer decrypt gives a clear code, can still be deleted', async () => {
  const { keys, ss } = make();
  const a = await keys.save({ platform: 'kick', server: SERVER, key: KEY });
  ss.decryptStringAsync = async () => {
    throw new Error('Error while decrypting the ciphertext provided to safeStorage.decryptString.');
  };
  await assert.rejects(keys.secret(a.id), (e) => e.message === 'unreadable');
  await assert.rejects(keys.save({ id: a.id, platform: 'kick', label: 'x' }), (e) => e.message === 'unreadable');
  assert.strictEqual(await keys.remove(a.id), true);
});

test('the window can never read a key back: no channel for it, and the main process never sends one', () => {
  const preload = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'preload.js'), 'utf8');
  const main = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'main.js'), 'utf8');
  const keyChannels = [...preload.matchAll(/'(keys:[a-z-]+)'/g)].map((m) => m[1]).sort();
  assert.deepStrictEqual(keyChannels, ['keys:list', 'keys:remove', 'keys:save', 'keys:status']);
  assert.ok(!/streamKeys\.secret\(/.test(main), 'main.js must not hand secrets to the window');
  assert.ok(!/handle\('keys:(get|secret|read|reveal)/.test(main));
});
