'use strict';
// Finds (or downloads) the external components TT Desk needs:
//  - adb (Android platform-tools)
//  - scrcpy-server v5.0.1 (the small Java server pushed to the device; the protocol is pinned to this version)
//  - scrcpy (optional, only for "open in a separate scrcpy window")
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');
const { parseScrcpyVersion } = require('./parsers');

const SCRCPY_VERSION = '5.0.1';
const SERVER_SHA256 = '764eb6f79811d5211fe9df341120882ba9994c7a61b897d7bf3fb662e53bc536';
const SERVER_URL = `https://github.com/Genymobile/scrcpy/releases/download/v${SCRCPY_VERSION}/scrcpy-server-v${SCRCPY_VERSION}`;
const PLATFORM_TOOLS_URL = {
  darwin: 'https://dl.google.com/android/repository/platform-tools-latest-darwin.zip',
  win32: 'https://dl.google.com/android/repository/platform-tools-latest-windows.zip',
  linux: 'https://dl.google.com/android/repository/platform-tools-latest-linux.zip',
};

const isWin = process.platform === 'win32';
const exe = (name) => (isWin ? `${name}.exe` : name);

function exists(p) {
  try {
    return !!p && fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function sha256File(file) {
  const h = crypto.createHash('sha256');
  h.update(fs.readFileSync(file));
  return h.digest('hex');
}

function run(cmd, args, timeout = 8000) {
  return new Promise((resolve) => {
    execFile(cmd, args, { timeout, windowsHide: true }, (err, stdout, stderr) => {
      resolve({ ok: !err, stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
  });
}

async function which(name) {
  const r = await run(isWin ? 'where' : 'which', [name], 4000);
  if (!r.ok) return null;
  const first = r.stdout.split(/\r?\n/).map((s) => s.trim()).find(Boolean);
  return first && exists(first) ? first : null;
}

class Tools {
  constructor({ userDataDir, resourcesDir, devResourcesDir, getSettings, fetcher }) {
    this.userToolsDir = path.join(userDataDir, 'tools');
    this.resourcesDir = resourcesDir; // packaged: <app>/Contents/Resources/tools
    this.devResourcesDir = devResourcesDir; // dev: <repo>/resources/tools
    this.getSettings = getSettings;
    this.fetcher = fetcher;
    this.cache = null;
  }

  candidatesAdb() {
    const home = os.homedir();
    const s = this.getSettings();
    const list = [
      s.adbPath,
      path.join(this.resourcesDir || '', 'platform-tools', exe('adb')),
      path.join(this.devResourcesDir || '', process.platform, 'platform-tools', exe('adb')),
      path.join(this.userToolsDir, 'platform-tools', exe('adb')),
    ];
    if (process.platform === 'darwin') {
      list.push('/opt/homebrew/bin/adb', '/usr/local/bin/adb', '/opt/local/bin/adb',
        path.join(home, 'Library/Android/sdk/platform-tools/adb'),
        path.join(home, 'Downloads/platform-tools/adb'),
        path.join(home, 'platform-tools/adb'));
    } else if (isWin) {
      const local = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
      list.push(path.join(local, 'Android', 'Sdk', 'platform-tools', 'adb.exe'),
        'C:\\platform-tools\\adb.exe',
        path.join(home, 'Downloads', 'platform-tools', 'adb.exe'));
    } else {
      list.push('/usr/bin/adb', path.join(home, 'Android/Sdk/platform-tools/adb'), path.join(home, 'platform-tools/adb'));
    }
    return list.filter(Boolean);
  }

  candidatesServer() {
    const s = this.getSettings();
    return [
      s.serverPath,
      path.join(this.resourcesDir || '', 'scrcpy-server'),
      path.join(this.devResourcesDir || '', 'common', 'scrcpy-server'),
      path.join(this.userToolsDir, `scrcpy-server-v${SCRCPY_VERSION}`),
    ].filter(Boolean);
  }

  candidatesScrcpy() {
    const s = this.getSettings();
    const list = [s.scrcpyPath];
    if (process.platform === 'darwin') list.push('/opt/homebrew/bin/scrcpy', '/usr/local/bin/scrcpy', '/opt/local/bin/scrcpy');
    if (isWin) list.push('C:\\scrcpy\\scrcpy.exe', path.join(os.homedir(), 'scoop', 'shims', 'scrcpy.exe'));
    if (process.platform === 'linux') list.push('/usr/bin/scrcpy', '/usr/local/bin/scrcpy', '/snap/bin/scrcpy');
    return list.filter(Boolean);
  }

  async detect(force = false) {
    if (this.cache && !force) return this.cache;
    let adb = this.candidatesAdb().find(exists) || (await which('adb'));
    let adbVersion = null;
    if (adb) {
      const r = await run(adb, ['version']);
      const m = r.stdout.match(/Android Debug Bridge version ([\d.]+)/);
      adbVersion = m ? m[1] : null;
      if (!r.ok && !adbVersion) adb = null; // binary exists but cannot run (e.g. too new for this OS)
    }

    let server = null;
    let serverStatus = 'missing';
    for (const c of this.candidatesServer()) {
      if (!exists(c)) continue;
      if (sha256File(c) === SERVER_SHA256) {
        server = c;
        serverStatus = 'ok';
        break;
      }
      serverStatus = 'wrong-version';
    }

    let scrcpy = this.candidatesScrcpy().find(exists) || (await which('scrcpy'));
    let scrcpyVersion = null;
    if (scrcpy) {
      const r = await run(scrcpy, ['--version']);
      scrcpyVersion = parseScrcpyVersion(r.stdout + r.stderr);
      if (!scrcpyVersion) scrcpy = null;
    }

    this.cache = {
      adb, adbVersion, server, serverStatus, serverVersion: SCRCPY_VERSION,
      scrcpy, scrcpyVersion, platform: process.platform, arch: process.arch,
    };
    return this.cache;
  }

  async download(onProgress = () => {}) {
    fs.mkdirSync(this.userToolsDir, { recursive: true });
    const status = await this.detect(true);
    const result = { server: null, adb: null, errors: [] };

    if (!status.server) {
      try {
        onProgress({ step: 'server', percent: 0 });
        const buf = await this.fetchBuffer(SERVER_URL, (p) => onProgress({ step: 'server', percent: p }));
        const hash = crypto.createHash('sha256').update(buf).digest('hex');
        if (hash !== SERVER_SHA256) throw new Error('scrcpy-server checksum mismatch');
        const dest = path.join(this.userToolsDir, `scrcpy-server-v${SCRCPY_VERSION}`);
        fs.writeFileSync(dest, buf);
        result.server = dest;
      } catch (e) {
        result.errors.push(`scrcpy-server: ${e.message}`);
      }
    }

    if (!status.adb) {
      try {
        const url = PLATFORM_TOOLS_URL[process.platform];
        if (!url) throw new Error('unsupported platform');
        onProgress({ step: 'adb', percent: 0 });
        const buf = await this.fetchBuffer(url, (p) => onProgress({ step: 'adb', percent: p }));
        const zipPath = path.join(this.userToolsDir, 'platform-tools.zip');
        fs.writeFileSync(zipPath, buf);
        const extract = require('extract-zip');
        await extract(zipPath, { dir: this.userToolsDir });
        fs.unlinkSync(zipPath);
        const adb = path.join(this.userToolsDir, 'platform-tools', exe('adb'));
        if (!isWin) fs.chmodSync(adb, 0o755);
        result.adb = adb;
      } catch (e) {
        result.errors.push(`adb: ${e.message}`);
      }
    }
    onProgress({ step: 'done', percent: 100 });
    await this.detect(true);
    return result;
  }

  async fetchBuffer(url, onPercent) {
    const res = await this.fetcher(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = parseInt(res.headers.get('content-length') || '0', 10);
    if (!res.body || !total) return Buffer.from(await res.arrayBuffer());
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(Buffer.from(value));
      got += value.length;
      onPercent(Math.round((got * 100) / total));
    }
    return Buffer.concat(chunks);
  }
}

module.exports = { Tools, SCRCPY_VERSION, SERVER_SHA256, SERVER_URL, PLATFORM_TOOLS_URL };
