'use strict';
// TT Desk Gaming A6a — drives connected to this computer (external USB drives, SSDs, SD cards) and the console games
// on them. Read-only: nothing here writes, formats, partitions or deletes anything on a drive.
const fs = require('fs');
const os = require('os');
const path = require('path');
const D = require('./discs');

const MAX_DEPTH = 5;
const MAX_ENTRIES = 50000;
// Folders that never hold games (system and trash folders of Windows, macOS and Linux)
const SKIP_DIR = /^(\$recycle\.bin|system volume information|\.trashes|\.spotlight-v100|\.fseventsd|\.documentrevisions-v100|\.temporaryitems|lost\+found|recycler|windows|program files|program files \(x86\)|programdata)$/i;

const slash = (p) => String(p).replace(/\\/g, '/');

function space(p) {
  try {
    const s = fs.statfsSync(p);
    return { totalBytes: s.blocks * s.bsize, freeBytes: s.bavail * s.bsize };
  } catch {
    return { totalBytes: null, freeBytes: null };
  }
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

// Candidate mount points for this platform. The startup disk / system drive is never listed.
function mountPoints(platform = process.platform, env = process.env) {
  // test hook: the main-process tests point TT Desk at temporary folders instead of real drives
  if (env.TTDESK_TEST_DRIVES) return env.TTDESK_TEST_DRIVES.split(path.delimiter).filter(Boolean).map(slash);
  if (platform === 'darwin') {
    let names = [];
    try {
      names = fs.readdirSync('/Volumes');
    } catch {
      return [];
    }
    return names.filter((n) => !n.startsWith('.')).map((n) => `/Volumes/${n}`).filter((p) => {
      try {
        // the startup disk appears in /Volumes as a link to "/"
        return !fs.lstatSync(p).isSymbolicLink() && fs.realpathSync(p) !== '/';
      } catch {
        return false;
      }
    });
  }
  if (platform === 'win32') {
    const sys = String(env.SystemDrive || 'C:').toUpperCase();
    const out = [];
    for (let c = 65; c <= 90; c++) {
      const letter = `${String.fromCharCode(c)}:`;
      if (letter === sys) continue;
      if (isDir(`${letter}\\`)) out.push(`${letter}/`);
    }
    return out;
  }
  const user = env.USER || (() => {
    try {
      return os.userInfo().username;
    } catch {
      return '';
    }
  })();
  const bases = [`/media/${user}`, `/run/media/${user}`, '/media', '/mnt'];
  const out = [];
  for (const b of bases) {
    let names = [];
    try {
      names = fs.readdirSync(b);
    } catch {
      continue;
    }
    for (const n of names) {
      const p = `${b}/${n}`;
      if (n === user && (b === '/media')) continue;
      if (isDir(p) && !out.includes(p)) out.push(p);
    }
  }
  return out;
}

// [{ id, path, name, totalBytes, freeBytes }]. id is stable while the drive stays connected.
function listDrives(opts = {}) {
  return mountPoints(opts.platform, opts.env).map((p) => {
    const name = /^[A-Z]:\/?$/i.test(p) ? `${p.slice(0, 2).toUpperCase()}` : path.posix.basename(slash(p)) || p;
    return { id: slash(p).replace(/\/+$/, '') || p, path: slash(p), name, ...space(p) };
  });
}

// Files worth checking on a drive, as { size, path } with forward slashes (like the device search)
async function walk(root, { maxDepth = MAX_DEPTH, maxEntries = MAX_ENTRIES } = {}) {
  const files = [];
  let seen = 0;
  const visit = async (dir, depth) => {
    if (seen >= maxEntries) return;
    let entries;
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (++seen > maxEntries) return;
      const p = `${dir.replace(/\/+$/, '')}/${e.name}`;
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) {
        if (depth < maxDepth && !e.name.startsWith('.') && !SKIP_DIR.test(e.name)) await visit(p, depth + 1);
      } else if (e.isFile()) {
        let size;
        try {
          size = (await fs.promises.stat(p)).size;
        } catch {
          continue;
        }
        if (D.classifyFile({ size, path: p })) files.push({ size, path: p });
      }
    }
  };
  await visit(slash(root), 0);
  return { files, truncated: seen > maxEntries };
}

// Reads whole sectors from a local file (same interface as the device reader)
const localReader = {
  async read(file, sectorSize, skip, count) {
    const fh = await fs.promises.open(file, 'r');
    try {
      const buf = Buffer.alloc(sectorSize * count);
      const { bytesRead } = await fh.read(buf, 0, buf.length, sectorSize * skip);
      return buf.subarray(0, bytesRead);
    } finally {
      await fh.close();
    }
  },
};

// ------------------------------------------------------------------ remembered drives

// A drive is recognised again by its name and size (mount paths and letters can change between connections)
function driveKey(d) {
  return `${d.name}|${d.totalBytes || 0}`;
}

function readIndex(file) {
  try {
    const v = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch {
    return {};
  }
}

function writeIndex(file, index) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, JSON.stringify(index));
  fs.renameSync(`${file}.tmp`, file);
}

const MAX_REMEMBERED_GAMES = 500;

// What is kept about a scanned drive: when, how many games per console, and the games with paths relative to the
// drive (so they can be shown while it is unplugged)
function summarize(drive, scan, now = new Date()) {
  const root = drive.path.replace(/\/+$/, '');
  const games = [];
  const counts = {};
  for (const [consoleId, list] of Object.entries(scan.consoles || {})) {
    counts[consoleId] = list.length;
    for (const g of list) {
      if (games.length >= MAX_REMEMBERED_GAMES) break;
      games.push({ console: consoleId, title: g.title, serial: g.serial || null, size: g.size || null, isFolder: !!g.isFolder, rel: g.path.startsWith(`${root}/`) ? g.path.slice(root.length + 1) : g.path });
    }
  }
  return { key: driveKey(drive), name: drive.name, totalBytes: drive.totalBytes, scannedAt: now.toISOString(), counts, games };
}

// Connected drives (with what is remembered about each) and remembered drives that are not connected now
function withIndex(connected, index) {
  const keys = new Set();
  const list = connected.map((d) => {
    const key = driveKey(d);
    keys.add(key);
    return { ...d, key, connected: true, remembered: index[key] || null };
  });
  const missing = Object.values(index).filter((r) => r && !keys.has(r.key)).sort((a, b) => String(b.scannedAt).localeCompare(String(a.scannedAt)));
  return { connected: list, missing };
}

module.exports = { listDrives, mountPoints, walk, localReader, SKIP_DIR, driveKey, readIndex, writeIndex, summarize, withIndex };
