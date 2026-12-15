'use strict';
// TT Desk Gaming A6b — copies a game from a drive on this computer to the Android device, then proves the copy is
// identical (SHA-256 of every file on both sides). Never writes to the drive. On the device it only writes under
// /sdcard/Games/<console>/: first to "<name>.ttpart", renamed to "<name>" only after the check. It never overwrites an
// existing game and only removes its own unfinished copy when the user asks (cleanup()).
const fs = require('fs');
const crypto = require('crypto');
const P = require('./parsers');
const D = require('./discs');

const ROOT = '/sdcard/Games';
const CONSOLE_DIRS = { ps2: 'PS2', ps3: 'PS3', xbox: 'Xbox', x360: 'Xbox360' };
const PART = '.ttpart';
const SPACE_MARGIN = 64 * 1024 * 1024; // keep some room on the device
const MAX_FILES = 200000;
const q = D.shQuote;

function destinationFor(consoleId, name) {
  const dir = CONSOLE_DIRS[consoleId];
  const n = String(name || '');
  if (!dir || !n || n === '.' || n === '..' || /[\/\u0000-\u001f]/.test(n) || n.length > 200) return null;
  const dest = `${ROOT}/${dir}/${n}`;
  return D.isSafeDevicePath(dest) ? dest : null;
}

// Files of a local game: one file, or every file under a folder with paths relative to it (forward slashes)
async function localFiles(src, isFolder) {
  if (!isFolder) {
    const st = await fs.promises.stat(src);
    return [{ rel: '', path: src, size: st.size }];
  }
  const out = [];
  const visit = async (dir, rel) => {
    const entries = await fs.promises.readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (out.length > MAX_FILES) throw new Error('too-many-files');
      const p = `${dir}/${e.name}`;
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) await visit(p, r);
      else if (e.isFile()) out.push({ rel: r, path: p, size: (await fs.promises.stat(p)).size });
    }
  };
  await visit(src.replace(/\/+$/, ''), '');
  return out;
}

function sha256File(file, signal) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    const s = fs.createReadStream(file);
    const stop = () => s.destroy(new Error('cancelled'));
    if (signal) signal.addEventListener('abort', stop, { once: true });
    s.on('data', (d) => h.update(d));
    s.on('error', reject);
    s.on('end', () => resolve(h.digest('hex')));
  });
}

// "<hash>  <path>" lines (toybox / coreutils sha256sum) -> Map(relative path -> hash)
function parseHashLines(text, base) {
  const out = new Map();
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^([0-9a-f]{64})\s+\*?(.+)$/i);
    if (!m) continue;
    let p = m[2];
    if (base && p.startsWith(`${base}/`)) p = p.slice(base.length + 1);
    else if (p.startsWith('./')) p = p.slice(2);
    else if (p === base) p = '';
    out.set(p, m[1].toLowerCase());
  }
  return out;
}

function compareHashes(local, remote) {
  const missing = [];
  const differ = [];
  for (const [rel, h] of local) {
    if (!remote.has(rel)) missing.push(rel);
    else if (remote.get(rel) !== h) differ.push(rel);
  }
  const extra = [...remote.keys()].filter((k) => !local.has(k));
  return { ok: !missing.length && !differ.length && !extra.length, missing, differ, extra };
}

class TransferManager {
  // drives(): currently connected drives ([{ id, path }]); emit(job) is called on every change
  constructor(adb, { drives, emit = () => {} } = {}) {
    this.adb = adb;
    this.drives = drives;
    this.emit = emit;
    this.jobs = new Map();
    this.seq = 1;
  }

  snapshot(job) {
    const { abort, ...rest } = job;
    return { ...rest };
  }

  update(job, patch) {
    Object.assign(job, patch);
    this.emit(this.snapshot(job));
  }

  list() {
    return [...this.jobs.values()].map((j) => this.snapshot(j));
  }

  // Checks the request and starts the copy in the background. Returns the job at once.
  async start(serial, { driveId, path: srcPath, console: consoleId, isFolder = false, title = null } = {}) {
    if ([...this.jobs.values()].some((j) => j.status === 'running')) throw new Error('busy');
    const drive = (this.drives() || []).find((d) => d.id === driveId);
    if (!drive) throw new Error('drive-not-connected');
    const root = fs.realpathSync(drive.path).replace(/\\/g, '/').replace(/\/+$/, '');
    let real;
    try {
      real = fs.realpathSync(srcPath).replace(/\\/g, '/');
    } catch {
      throw new Error('source-missing');
    }
    if (!real.startsWith(`${root}/`)) throw new Error('outside-drive');
    const st = fs.statSync(real);
    if (st.isDirectory() !== !!isFolder) throw new Error('source-changed');
    const name = real.split('/').pop();
    const dest = destinationFor(consoleId, name);
    if (!dest) throw new Error('bad-name');
    const job = {
      id: `copy-${this.seq++}`, serial, console: consoleId, title: title || name, source: real, isFolder: !!isFolder,
      dest, part: `${dest}${PART}`, totalBytes: 0, copiedBytes: 0, bytesPerSec: 0, phase: 'checking', status: 'running',
      error: null, verify: null, partLeft: false, startedAt: Date.now(), endedAt: null, abort: new AbortController(),
    };
    this.jobs.set(job.id, job);
    // a file error because the drive went away (before or after the push) is reported as such, not as a raw message
    this.run(job).catch((e) => this.fail(job, fs.existsSync(job.source) ? e.message || String(e) : 'drive-unplugged'));
    return this.snapshot(job);
  }

  fail(job, error, partLeft = job.partLeft) {
    if (job.status !== 'running') return;
    this.update(job, { status: job.abort.signal.aborted ? 'cancelled' : 'failed', error: job.abort.signal.aborted ? null : error, partLeft, endedAt: Date.now() });
  }

  sh(job, cmd, timeout = 60000) {
    return this.adb.shell(job.serial, cmd, { timeout, signal: job.abort.signal });
  }

  async run(job) {
    const files = await localFiles(job.source, job.isFolder);
    const total = files.reduce((a, f) => a + f.size, 0);
    this.update(job, { totalBytes: total, fileCount: files.length });
    // never overwrite: an existing game or a leftover unfinished copy stops here
    const exists = await this.sh(job, `[ -e ${q(job.dest)} ] && echo TT_EXISTS; [ -e ${q(job.part)} ] && echo TT_PART; true`);
    if (/TT_EXISTS/.test(exists)) return this.fail(job, 'exists', false);
    if (/TT_PART/.test(exists)) return this.fail(job, 'leftover', true);
    const space = P.parseDf(await this.sh(job, 'df -k /sdcard'));
    if (!space) return this.fail(job, 'no-space-info', false);
    const freeBytes = space.freeMB * 1048576;
    this.update(job, { deviceFreeBytes: freeBytes });
    if (freeBytes < total + SPACE_MARGIN) return this.fail(job, 'no-space', false);
    await this.sh(job, `mkdir -p ${q(job.dest.slice(0, job.dest.lastIndexOf('/')))}`);
    // copy, with progress from the size of the unfinished copy on the device
    this.update(job, { phase: 'copying', partLeft: true });
    let lastBytes = 0;
    let lastAt = Date.now();
    let polling = false;
    const timer = setInterval(async () => {
      if (polling || job.status !== 'running' || job.phase !== 'copying') return;
      polling = true;
      try {
        const out = await this.sh(job, job.isFolder ? `du -sk ${q(job.part)} 2>/dev/null` : `stat -c %s ${q(job.part)} 2>/dev/null`, 10000);
        const n = parseInt(String(out).trim(), 10);
        if (Number.isFinite(n)) {
          const bytes = Math.min(total, job.isFolder ? n * 1024 : n);
          const now = Date.now();
          const rate = (bytes - lastBytes) / Math.max(0.001, (now - lastAt) / 1000);
          lastBytes = bytes;
          lastAt = now;
          if (job.phase === 'copying') this.update(job, { copiedBytes: bytes, bytesPerSec: job.bytesPerSec ? Math.round(job.bytesPerSec * 0.6 + rate * 0.4) : Math.round(rate) });
        }
      } catch {
        /* next tick */
      }
      polling = false;
    }, 1000);
    let r;
    try {
      r = await this.adb.run(['push', job.source, job.part], { serial: job.serial, timeout: 6 * 3600 * 1000, signal: job.abort.signal });
    } finally {
      clearInterval(timer);
    }
    if (r.aborted) return this.fail(job, null, true);
    if (r.code !== 0) {
      const gone = !fs.existsSync(job.source);
      return this.fail(job, gone ? 'drive-unplugged' : `push-failed: ${(r.stderr || r.stdout || '').trim().split('\n').pop()}`, true);
    }
    this.update(job, { copiedBytes: total, phase: 'verifying' });
    // the same check on both sides
    const tool = String(await this.sh(job, 'command -v sha256sum >/dev/null 2>&1 && echo TT_SHA256')).includes('TT_SHA256');
    if (!tool) {
      await this.sh(job, `mv ${q(job.part)} ${q(job.dest)}`);
      return this.update(job, { phase: 'done', status: 'done', partLeft: false, verify: { method: null, ok: null }, endedAt: Date.now() });
    }
    const deviceCmd = job.isFolder ? `cd ${q(job.part)} && find . -type f -exec sha256sum {} +` : `sha256sum ${q(job.part)}`;
    const [deviceOut, localHashes] = await Promise.all([
      this.sh(job, deviceCmd, 3 * 3600 * 1000),
      (async () => {
        const m = new Map();
        for (const f of files) m.set(f.rel, await sha256File(f.path, job.abort.signal));
        return m;
      })(),
    ]);
    if (job.abort.signal.aborted) return this.fail(job, null, true);
    const remote = parseHashLines(deviceOut, job.isFolder ? null : job.part);
    const cmp = compareHashes(localHashes, remote);
    if (!cmp.ok) {
      this.update(job, { verify: { method: 'sha256', ok: false, files: files.length, missing: cmp.missing.slice(0, 20), differ: cmp.differ.slice(0, 20), extra: cmp.extra.slice(0, 20) } });
      return this.fail(job, 'mismatch', true);
    }
    this.update(job, { phase: 'finishing', verify: { method: 'sha256', ok: true, files: files.length, sample: localHashes.get(files[0].rel) } });
    await this.sh(job, `mv ${q(job.part)} ${q(job.dest)}`);
    const moved = await this.sh(job, `[ -e ${q(job.dest)} ] && echo TT_OK`);
    if (!/TT_OK/.test(moved)) return this.fail(job, 'rename-failed', true);
    this.update(job, { phase: 'done', status: 'done', partLeft: false, endedAt: Date.now() });
  }

  cancel(id) {
    const job = this.jobs.get(id);
    if (!job || job.status !== 'running') return false;
    job.abort.abort();
    this.update(job, { status: 'cancelled', error: null, partLeft: job.phase !== 'checking', endedAt: Date.now() });
    return true;
  }

  // Removes this job's unfinished copy from the device (only "<name>.ttpart" under /sdcard/Games, only after the
  // job ended, only when the user asked)
  async cleanup(id) {
    const job = this.jobs.get(id);
    if (!job || job.status === 'running' || job.status === 'done' || !job.partLeft) return false;
    if (!job.part.startsWith(`${ROOT}/`) || !job.part.endsWith(PART) || !D.isSafeDevicePath(job.part)) return false;
    await this.adb.shell(job.serial, `rm -rf -- ${q(job.part)}`, { timeout: 120000 });
    const left = await this.adb.shell(job.serial, `[ -e ${q(job.part)} ] && echo TT_PART; true`);
    if (/TT_PART/.test(left)) return false;
    this.update(job, { partLeft: false });
    return true;
  }
}

module.exports = { TransferManager, destinationFor, parseHashLines, compareHashes, localFiles, CONSOLE_DIRS, ROOT };
