'use strict';
// TT Desk Gaming A6b: verified copy from a drive to the device (src/main/transfer.js) against an in-memory device
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const T = require('../src/main/transfer');

// ---------------------------------------------------------------- an in-memory device that speaks the few commands used
const unq = (s) => s.replace(/'\\''/g, "'");
const args = (cmd) => [...cmd.matchAll(/'((?:[^']|'\\'')*)'/g)].map((m) => unq(m[1]));
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

class FakeDevice {
  constructor({ freeBytes = 10 * 1024 ** 3, sha256 = true, corrupt = false, failPush = false, holdPush = false } = {}) {
    Object.assign(this, { freeBytes, sha256, corrupt, failPush, holdPush });
    this.files = new Map(); // remote path -> Buffer
    this.log = [];
  }
  has(p) {
    return this.files.has(p) || [...this.files.keys()].some((k) => k.startsWith(`${p}/`));
  }
  under(p) {
    return [...this.files.keys()].filter((k) => k === p || k.startsWith(`${p}/`));
  }
  async run(a, { signal } = {}) {
    if (a[0] !== 'push') return { code: 1, stdout: '', stderr: 'unsupported' };
    const [, local, remote] = a;
    this.log.push(`push ${local} -> ${remote}`);
    if (this.holdPush) {
      await new Promise((res) => signal.addEventListener('abort', res, { once: true }));
      return { code: -2, stdout: '', stderr: 'aborted', aborted: true };
    }
    if (this.failPush) {
      if (typeof this.failPush === 'function') this.failPush(local); // e.g. the drive is unplugged during the push
      return { code: 1, stdout: '', stderr: "adb: error: cannot stat 'x': No such file or directory" };
    }
    const put = (rp, buf) => this.files.set(rp, this.corrupt ? Buffer.concat([buf.subarray(0, buf.length - 1), Buffer.from([buf[buf.length - 1] ^ 1])]) : buf);
    if (fs.statSync(local).isDirectory()) {
      const walk = (d, rel) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => (e.isDirectory() ? walk(path.join(d, e.name), `${rel}/${e.name}`) : put(`${remote}${rel}/${e.name}`, fs.readFileSync(path.join(d, e.name)))));
      walk(local, '');
    } else put(remote, fs.readFileSync(local));
    return { code: 0, stdout: '1 file pushed', stderr: '' };
  }
  async shell(serial, cmd) {
    this.log.push(cmd);
    const a = args(cmd);
    if (cmd.startsWith('[ -e') && cmd.includes('TT_EXISTS')) return `${this.has(a[0]) ? 'TT_EXISTS\n' : ''}${this.has(a[1]) ? 'TT_PART\n' : ''}`;
    if (cmd.startsWith('[ -e') && cmd.includes('TT_OK')) return this.has(a[0]) ? 'TT_OK\n' : '';
    if (cmd.startsWith('[ -e') && cmd.includes('TT_PART')) return this.has(a[0]) ? 'TT_PART\n' : '';
    if (cmd === 'df -k /sdcard') return `Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/fuse 250000000 1 ${Math.floor(this.freeBytes / 1024)} 1% /storage/emulated\n`;
    if (cmd.startsWith('mkdir -p')) return '';
    if (cmd.startsWith('stat -c %s')) return this.files.has(a[0]) ? `${this.files.get(a[0]).length}\n` : '';
    if (cmd.startsWith('du -sk')) return `${Math.ceil(this.under(a[0]).reduce((n, k) => n + this.files.get(k).length, 0) / 1024)}\t${a[0]}\n`;
    if (cmd.startsWith('command -v sha256sum')) return this.sha256 ? 'TT_SHA256\n' : '';
    if (cmd.startsWith('sha256sum')) return `${sha(this.files.get(a[0]))}  ${a[0]}\n`;
    if (cmd.startsWith('cd ')) return this.under(a[0]).map((k) => `${sha(this.files.get(k))}  ./${k.slice(a[0].length + 1)}`).join('\n') + '\n';
    if (cmd.startsWith('mv ')) {
      for (const k of this.under(a[0])) {
        this.files.set(a[1] + k.slice(a[0].length), this.files.get(k));
        this.files.delete(k);
      }
      return '';
    }
    if (cmd.startsWith('rm -rf -- ')) {
      for (const k of this.under(a[0])) this.files.delete(k);
      return '';
    }
    return '';
  }
}

function drive() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tt-copy-'));
  fs.mkdirSync(path.join(root, 'PS2'));
  fs.writeFileSync(path.join(root, 'PS2', "Tony's Game.iso"), crypto.randomBytes(300000));
  fs.mkdirSync(path.join(root, 'PS3', 'Moon Walker', 'PS3_GAME', 'USRDIR'), { recursive: true });
  fs.writeFileSync(path.join(root, 'PS3', 'Moon Walker', 'PS3_GAME', 'PARAM.SFO'), crypto.randomBytes(1000));
  fs.writeFileSync(path.join(root, 'PS3', 'Moon Walker', 'PS3_GAME', 'USRDIR', 'EBOOT.BIN'), crypto.randomBytes(5000));
  const id = root.replace(/\\/g, '/');
  return { root, drives: () => [{ id, path: id }], id };
}

async function finished(mgr, id) {
  for (let i = 0; i < 400; i++) {
    const j = mgr.list().find((x) => x.id === id);
    if (j.status !== 'running') return j;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('job did not finish');
}

test('a file is copied to /sdcard/Games/<console>/ under a temporary name, checked, then renamed', async () => {
  const d = drive();
  const dev = new FakeDevice();
  const events = [];
  const mgr = new T.TransferManager(dev, { drives: d.drives, emit: (j) => events.push(j.phase + ':' + j.status) });
  const src = `${d.id}/PS2/Tony's Game.iso`;
  const job = await mgr.start('S1', { driveId: d.id, path: src, console: 'ps2' });
  assert.strictEqual(job.dest, "/sdcard/Games/PS2/Tony's Game.iso");
  const end = await finished(mgr, job.id);
  assert.strictEqual(end.status, 'done');
  assert.deepStrictEqual(end.verify.method, 'sha256');
  assert.strictEqual(end.verify.ok, true);
  assert.strictEqual(end.copiedBytes, 300000);
  assert.ok(dev.files.has("/sdcard/Games/PS2/Tony's Game.iso") && !dev.files.has("/sdcard/Games/PS2/Tony's Game.iso.ttpart"));
  assert.ok(dev.log.some((l) => l.startsWith('push ') && l.endsWith('.ttpart')));
  assert.ok(events.includes('copying:running') && events.includes('verifying:running') && events.includes('done:done'));
  assert.strictEqual(fs.readFileSync(path.join(d.root, 'PS2', "Tony's Game.iso")).length, 300000); // drive untouched
});

test('a PS3 game folder is copied and every file checked', async () => {
  const d = drive();
  const dev = new FakeDevice();
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const job = await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS3/Moon Walker`, console: 'ps3', isFolder: true });
  const end = await finished(mgr, job.id);
  assert.strictEqual(end.status, 'done');
  assert.strictEqual(end.verify.files, 2);
  assert.deepStrictEqual([...dev.files.keys()].sort(), ['/sdcard/Games/PS3/Moon Walker/PS3_GAME/PARAM.SFO', '/sdcard/Games/PS3/Moon Walker/PS3_GAME/USRDIR/EBOOT.BIN']);
});

test('never overwrites: an existing game on the device stops the copy', async () => {
  const d = drive();
  const dev = new FakeDevice();
  dev.files.set("/sdcard/Games/PS2/Tony's Game.iso", Buffer.from('mine'));
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const end = await finished(mgr, (await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' })).id);
  assert.deepStrictEqual([end.status, end.error, end.partLeft], ['failed', 'exists', false]);
  assert.strictEqual(dev.files.get("/sdcard/Games/PS2/Tony's Game.iso").toString(), 'mine');
  assert.ok(!dev.log.some((l) => l.startsWith('push')));
});

test('not enough space on the device: nothing is copied', async () => {
  const d = drive();
  const dev = new FakeDevice({ freeBytes: 10 * 1024 * 1024 });
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const end = await finished(mgr, (await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' })).id);
  assert.deepStrictEqual([end.status, end.error], ['failed', 'no-space']);
  assert.ok(!dev.log.some((l) => l.startsWith('push')));
});

test('a copy that differs is reported, kept under its temporary name, and removed only on request', async () => {
  const d = drive();
  const dev = new FakeDevice({ corrupt: true });
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const end = await finished(mgr, (await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' })).id);
  assert.deepStrictEqual([end.status, end.error, end.partLeft, end.verify.ok], ['failed', 'mismatch', true, false]);
  assert.ok(dev.files.has("/sdcard/Games/PS2/Tony's Game.iso.ttpart") && !dev.files.has("/sdcard/Games/PS2/Tony's Game.iso"));
  assert.strictEqual(await mgr.cleanup(end.id), true);
  assert.strictEqual(dev.files.size, 0);
  assert.strictEqual(await mgr.cleanup(end.id), false); // nothing left to remove
});

test('a failed push (drive unplugged) leaves a removable unfinished copy', async () => {
  const d = drive();
  const src = `${d.id}/PS2/Tony's Game.iso`;
  const dev = new FakeDevice({ failPush: () => fs.unlinkSync(src) }); // the drive goes away while copying
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const job = await mgr.start('S1', { driveId: d.id, path: src, console: 'ps2' });
  const end = await finished(mgr, job.id);
  assert.deepStrictEqual([end.status, end.error, end.partLeft], ['failed', 'drive-unplugged', true]);
});

test('a drive unplugged right after Copy was pressed says so, whichever step it hits', async () => {
  const d = drive();
  const dev = new FakeDevice();
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const src = `${d.id}/PS2/Tony's Game.iso`;
  const job = await mgr.start('S1', { driveId: d.id, path: src, console: 'ps2' });
  fs.unlinkSync(src); // while the copy is listing its files, or just as the push starts (timing varies)
  const end = await finished(mgr, job.id);
  assert.deepStrictEqual([end.status, end.error], ['failed', 'drive-unplugged']);
  // an unfinished copy is offered for removal only if a push was started
  const pushed = dev.log.some((l) => l.startsWith('push'));
  assert.strictEqual(end.partLeft, pushed);
  assert.strictEqual(dev.files.size, 0);
});

test('cancel stops the copy; the unfinished copy can then be removed', async () => {
  const d = drive();
  const dev = new FakeDevice({ holdPush: true });
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const job = await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' });
  for (let i = 0; i < 100 && mgr.list()[0].phase !== 'copying'; i++) await new Promise((r) => setTimeout(r, 10));
  await assert.rejects(mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' }), /busy/);
  assert.strictEqual(mgr.cancel(job.id), true);
  const end = await finished(mgr, job.id);
  assert.deepStrictEqual([end.status, end.partLeft], ['cancelled', true]);
  assert.strictEqual(await mgr.cleanup(job.id), true);
});

test('without sha256sum on the device the copy is kept but marked not verified', async () => {
  const d = drive();
  const dev = new FakeDevice({ sha256: false });
  const mgr = new T.TransferManager(dev, { drives: d.drives });
  const end = await finished(mgr, (await mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/Tony's Game.iso`, console: 'ps2' })).id);
  assert.deepStrictEqual([end.status, end.verify], ['done', { method: null, ok: null }]);
});

test('only files on a listed drive, never outside it', async () => {
  const d = drive();
  const mgr = new T.TransferManager(new FakeDevice(), { drives: d.drives });
  const outside = path.join(os.tmpdir(), `tt-outside-${Date.now()}.iso`);
  fs.writeFileSync(outside, 'x');
  await assert.rejects(mgr.start('S1', { driveId: d.id, path: outside, console: 'ps2' }), /outside-drive/);
  await assert.rejects(mgr.start('S1', { driveId: 'nope', path: outside, console: 'ps2' }), /drive-not-connected/);
  await assert.rejects(mgr.start('S1', { driveId: d.id, path: `${d.id}/PS2/../PS2/Tony's Game.iso`, console: 'gamecube' }), /bad-name/);
  await assert.rejects(mgr.start('S1', { driveId: d.id, path: `${d.id}/PS3/Moon Walker`, console: 'ps3', isFolder: false }), /source-changed/);
});

test('destination names and hash listings', () => {
  assert.strictEqual(T.destinationFor('x360', 'Halo 3.iso'), '/sdcard/Games/Xbox360/Halo 3.iso');
  assert.strictEqual(T.destinationFor('ps2', '..'), null);
  assert.strictEqual(T.destinationFor('ps2', 'a\nb'), null);
  assert.strictEqual(T.destinationFor('n64', 'a.z64'), null);
  const m = T.parseHashLines(`${'a'.repeat(64)}  ./x/y.bin\n${'b'.repeat(64)}  ./z\n`, null);
  assert.deepStrictEqual([...m], [['x/y.bin', 'a'.repeat(64)], ['z', 'b'.repeat(64)]]);
  assert.deepStrictEqual(T.compareHashes(new Map([['a', '1']]), new Map([['a', '2'], ['b', '3']])), { ok: false, missing: [], differ: ['a'], extra: ['b'] });
});
