'use strict';
// Safe extraction of a skin package (.ttskin = ZIP). Everything is checked before a single byte is
// written: path traversal, absolute paths, symbolic links, encrypted entries, unknown compression,
// file types, entry count and sizes. While writing, real sizes are counted again, so a ZIP that
// lies about its sizes (a "zip bomb") is stopped as soon as it goes over the limit.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const yauzl = require('yauzl');
const { SkinError, LIMITS, classifyPackagePath } = require('./schema');

const S_IFMT = 0o170000;
const S_IFLNK = 0o120000;
const S_IFDIR = 0o040000;
const S_IFREG = 0o100000;

function openZip(file) {
  return new Promise((resolve, reject) => {
    // Sizes and CRC are checked below while inflating: yauzl's own size check swallows its error on
    // current Node versions (its stream replaces destroy()), which would leave the install hanging.
    yauzl.open(file, { lazyEntries: true, autoClose: false, decodeStrings: false, validateEntrySizes: false }, (err, zip) => {
      if (err) reject(new SkinError('zip-invalid', 'the package is not a valid ZIP file'));
      else resolve(zip);
    });
  });
}

function readEntries(zip, maxEntries) {
  return new Promise((resolve, reject) => {
    const entries = [];
    zip.on('error', () => reject(new SkinError('zip-invalid', 'the package is damaged')));
    zip.on('end', () => resolve(entries));
    zip.on('entry', (e) => {
      entries.push(e);
      if (entries.length > maxEntries) {
        reject(new SkinError('too-large', `the package has more than ${maxEntries} files`));
        return;
      }
      zip.readEntry();
    });
    if (zip.entryCount > maxEntries) {
      reject(new SkinError('too-large', `the package has more than ${maxEntries} files`));
      return;
    }
    zip.readEntry();
  });
}

function entryName(e) {
  // decodeStrings is off so we see the raw bytes: names must be valid UTF-8 (bit 11) or plain ASCII
  const raw = e.fileName;
  const name = raw.toString('utf8');
  if (!(e.generalPurposeBitFlag & 0x800) && /[^\x20-\x7e]/.test(raw.toString('latin1'))) {
    throw new SkinError('zip-unsafe', 'file names must use UTF-8');
  }
  if (name.includes('�')) throw new SkinError('zip-unsafe', 'file names must use UTF-8');
  return name.normalize('NFC');
}

function unixMode(e) {
  const madeBy = e.versionMadeBy >> 8;
  // 3 = Unix, 19 = macOS (OS X): the high 16 bits of the external attributes are the file mode
  return madeBy === 3 || madeBy === 19 ? (e.externalFileAttributes >>> 16) & 0xffff : 0;
}

// Reads the central directory and decides what to extract. Returns a plan, throws SkinError.
function planEntries(entries, limits) {
  const names = entries.map(entryName);
  // A package zipped from its folder ("myskin/theme.json") is accepted: the folder is dropped
  let prefix = '';
  if (!names.includes('theme.json')) {
    const tops = new Set(names.filter((n) => !/^__MACOSX\//i.test(n)).map((n) => n.split('/')[0]));
    if (tops.size === 1) {
      const top = [...tops][0];
      if (names.includes(`${top}/theme.json`)) prefix = `${top}/`;
    }
  }
  const plan = [];
  const seen = new Set();
  let total = 0;
  entries.forEach((e, i) => {
    let name = names[i];
    if (prefix) {
      if (/^__MACOSX\//i.test(name)) return;
      if (name === prefix) return;
      name = name.slice(prefix.length);
    }
    const mode = unixMode(e);
    if (mode && (mode & S_IFMT) === S_IFLNK) throw new SkinError('zip-unsafe', `symbolic links are not allowed ("${name}")`);
    if (mode && (mode & S_IFMT) !== 0 && ![S_IFDIR, S_IFREG].includes(mode & S_IFMT)) throw new SkinError('zip-unsafe', `special files are not allowed ("${name}")`);
    if (e.generalPurposeBitFlag & 0x1) throw new SkinError('zip-unsafe', 'encrypted packages are not supported');
    const c = classifyPackagePath(name);
    if (c.action === 'skip') return;
    if (c.action === 'file' && e.compressionMethod !== 0 && e.compressionMethod !== 8) {
      throw new SkinError('zip-invalid', 'the package uses an unsupported compression method');
    }
    const key = c.parts.join('/').toLowerCase();
    // macOS and Windows file systems ignore case: "A.png" and "a.png" would overwrite each other
    if (seen.has(`${c.action}:${key}`) || (c.action === 'file' && seen.has(`dir:${key}`)) || (c.action === 'dir' && seen.has(`file:${key}`))) {
      if (c.action === 'dir') return;
      throw new SkinError('zip-unsafe', `the package contains "${name}" twice`);
    }
    seen.add(`${c.action}:${key}`);
    if (c.action === 'file') {
      if (e.uncompressedSize > limits.fileBytes) throw new SkinError('too-large', `"${name}" is larger than ${Math.round(limits.fileBytes / 1048576)} MB`);
      if (c.text && e.uncompressedSize > LIMITS.themeBytes) throw new SkinError('too-large', `"${name}" is too large`);
      total += e.uncompressedSize;
      if (total > limits.totalBytes) throw new SkinError('too-large', `the unpacked skin is larger than ${Math.round(limits.totalBytes / 1048576)} MB`);
    }
    plan.push({ entry: e, action: c.action, parts: c.parts });
  });
  if (!plan.some((p) => p.action === 'file' && p.parts.length === 1 && p.parts[0].toLowerCase() === 'theme.json')) {
    throw new SkinError('theme-invalid', 'the package has no theme.json');
  }
  return plan;
}

// The raw (still compressed) bytes of an entry
function openRaw(zip, entry) {
  return new Promise((resolve, reject) => {
    const done = (err, stream) => (err ? reject(new SkinError('zip-invalid', 'the package is damaged')) : resolve(stream));
    try {
      // yauzl only accepts the decompress option for compressed entries
      if (entry.compressionMethod === 8) zip.openReadStream(entry, { decompress: false }, done);
      else zip.openReadStream(entry, done);
    } catch {
      reject(new SkinError('zip-invalid', 'the package is damaged'));
    }
  });
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf, prev = 0) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf, prev);
  let c = (prev ^ 0xffffffff) >>> 0;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function insideDir(root, parts) {
  const target = path.resolve(root, ...parts);
  const rel = path.relative(root, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) throw new SkinError('zip-unsafe', 'path traversal is not allowed');
  return target;
}

async function writeEntry(zip, item, destDir, budget, limits) {
  const target = insideDir(destDir, item.parts);
  await fs.promises.mkdir(path.dirname(target), { recursive: true });
  const entry = item.entry;
  const raw = await openRaw(zip, entry);
  const stream = entry.compressionMethod === 8 ? raw.pipe(zlib.createInflateRaw()) : raw;
  await new Promise((resolve, reject) => {
    let written = 0;
    let crc = 0;
    let failed = false;
    // 'wx': never follow or overwrite something that already exists
    const out = fs.createWriteStream(target, { flags: 'wx', mode: 0o644 });
    const stop = (err) => {
      if (failed) return;
      failed = true;
      stream.unpipe(out);
      if (stream !== raw) raw.unpipe(stream);
      raw.destroy();
      if (stream !== raw) stream.destroy();
      out.destroy();
      reject(err);
    };
    stream.on('data', (chunk) => {
      written += chunk.length;
      budget.total += chunk.length;
      crc = crc32(chunk, crc);
      if (written > limits.fileBytes || budget.total > limits.totalBytes) stop(new SkinError('too-large', 'the unpacked skin is larger than allowed'));
      // More data than the ZIP declared: a "zip bomb" or a damaged file
      else if (written > entry.uncompressedSize) stop(new SkinError('zip-invalid', 'the package is damaged (a file is larger than it says)'));
    });
    stream.on('end', () => {
      if (written !== entry.uncompressedSize) stop(new SkinError('zip-invalid', 'the package is damaged (a file is shorter than it says)'));
      else if (crc !== entry.crc32) stop(new SkinError('zip-invalid', 'the package is damaged (checksum error inside the ZIP)'));
    });
    raw.on('error', () => stop(new SkinError('zip-invalid', 'the package is damaged')));
    if (stream !== raw) stream.on('error', () => stop(new SkinError('zip-invalid', 'the package is damaged')));
    out.on('error', (e) => stop(new SkinError('install-failed', `could not write the skin files (${e.code || e.message})`)));
    out.on('finish', () => !failed && resolve());
    stream.pipe(out);
  });
}

// Extracts `zipFile` into `destDir` (which must be empty or missing). Returns the list of files.
async function safeExtract(zipFile, destDir, limits = {}) {
  const lim = { maxEntries: LIMITS.zipEntries, fileBytes: LIMITS.fileBytes, totalBytes: LIMITS.totalBytes, ...limits };
  const zip = await openZip(zipFile);
  try {
    const entries = await readEntries(zip, lim.maxEntries);
    const plan = planEntries(entries, lim);
    await fs.promises.mkdir(destDir, { recursive: true });
    const budget = { total: 0 };
    const files = [];
    for (const item of plan) {
      if (item.action === 'dir') {
        await fs.promises.mkdir(insideDir(destDir, item.parts), { recursive: true });
      } else {
        await writeEntry(zip, item, destDir, budget, lim);
        files.push(item.parts.join('/'));
      }
    }
    return files;
  } finally {
    zip.close();
  }
}

module.exports = { safeExtract, planEntries };
