'use strict';
// TT Desk Gaming — game discs on the Android device. Pure functions only (no I/O), so they can be unit-tested.
//  - ISO 9660 reading: a PS2 disc has SYSTEM.CNF with a "BOOT2" line naming its serial (e.g. SLUS_209.46).
//    PS1 discs say "BOOT", PS3 discs have PS3_DISC.SFB. 2048-byte images and raw 2352-byte CD images are supported.
//  - XDVDFS reading (A4): Xbox and Xbox 360 discs. The game partition starts at 0 (XISO), 0xFD90000 (XGD2),
//    0x2080000 (XGD3) or 0x18300000 (XGD1), checked in that order like XboxDev's extract-xiso; its sector 32 holds
//    "MICROSOFT*XBOX*MEDIA". default.xbe in the root = Xbox, default.xex = Xbox 360.
//  - PS3 (A5): PARAM.SFO (title, title ID, category) from a disc's PS3_GAME folder or a game folder on the
//    device, and the official system software file PS3UPDAT.PUP ("SCEUF" header, version text in entry 0x100).
//  - PS2 BIOS check: a real BIOS image starts with a ROMDIR table whose first entries are RESET and ROMDIR.
//  - Safe "am start" command for launching a game in an emulator (validated, single-quoted arguments).

const SECTOR = 2048;
const RAW_SECTOR = 2352;
// [sector size, offset of the 2048 user-data bytes inside a sector]
const LAYOUTS = [[SECTOR, 0], [RAW_SECTOR, 24], [RAW_SECTOR, 16]];

const DISC_EXT = new Set(['iso', 'bin', 'img', 'mdf', 'nrg', 'xiso']);
const COMPRESSED_EXT = new Set(['chd', 'cso', 'zso', 'ciso', 'gz', 'isz']);
const PS2_FOLDER_HINT = /(^|\/)(ps2|playstation ?2|pcsx2|aethersx2|nethersx2|armsx2)(\/|$)/i;
const BIOS_SIZES = new Set([4194304, 8388608]);

function extOf(p) {
  const m = String(p).match(/\.([A-Za-z0-9]+)$/);
  return m ? m[1].toLowerCase() : '';
}

function dirOf(p) {
  return String(p).replace(/\/[^/]*$/, '');
}

// "size|/path" lines from `stat -c '%s|%n'`
function parseFindStat(text) {
  const out = [];
  const seen = new Set();
  for (const line of String(text).split(/\r?\n/)) {
    const m = line.match(/^(\d+)\|(\/.+)$/);
    if (!m) continue;
    const path = m[2].replace(/\/{2,}/g, '/');
    const key = path.replace(/^\/storage\/emulated\/0\//, '/sdcard/');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ size: parseInt(m[1], 10), path });
  }
  return out;
}

// What to do with a found file: 'bios' (check its header), 'disc' (read the ISO), 'folder' (compressed, only
// trusted when it sits in a PS2-named folder) or null (ignore).
function classifyFile({ size, path }) {
  const ext = extOf(path);
  if (ext === 'bin' && BIOS_SIZES.has(size)) return 'bios';
  if (/(^|\/)default\.xex$/i.test(path)) return 'xex'; // Xbox 360 game extracted to a folder
  if (/(^|\/)param\.sfo$/i.test(path)) return 'sfo'; // PS3 game folder (or another Sony console's)
  if (ext === 'pup') return size >= 50 * 1024 * 1024 ? 'pup' : null; // PS3 system software
  if (DISC_EXT.has(ext)) return size >= 30 * 1024 * 1024 ? 'disc' : null;
  if (COMPRESSED_EXT.has(ext)) return PS2_FOLDER_HINT.test(dirOf(path)) ? 'folder' : null;
  return null;
}

// Finds the ISO 9660 primary volume descriptor in sector 16 read with each layout. Returns the layout or null.
function detectLayout(sector16Raw, onlySize = null) {
  for (const [size, off] of LAYOUTS) {
    if (onlySize && size !== onlySize) continue;
    const b = sector16Raw.subarray(off, off + SECTOR);
    if (b.length >= 7 && b[0] === 1 && b.toString('latin1', 1, 6) === 'CD001') return { sectorSize: size, dataOffset: off };
  }
  return null;
}

// 2048 user-data bytes of each raw sector in a buffer read with the given layout
function userData(raw, layout) {
  if (layout.sectorSize === SECTOR && layout.dataOffset === 0) return raw;
  const parts = [];
  for (let i = 0; i + layout.sectorSize <= raw.length; i += layout.sectorSize) parts.push(raw.subarray(i + layout.dataOffset, i + layout.dataOffset + SECTOR));
  return Buffer.concat(parts);
}

function parsePvd(pvd) {
  if (!pvd || pvd.length < 190 || pvd[0] !== 1 || pvd.toString('latin1', 1, 6) !== 'CD001') return null;
  const blockSize = pvd.readUInt16LE(128) || SECTOR;
  const root = pvd.subarray(156, 156 + 34);
  return { blockSize, rootLba: root.readUInt32LE(2), rootSize: root.readUInt32LE(10), volumeId: pvd.toString('latin1', 40, 72).trim() };
}

// Directory records of one directory extent → [{ name, lba, size, dir }]
function parseDirectory(data) {
  const out = [];
  let i = 0;
  while (i < data.length) {
    const len = data[i];
    if (!len) {
      i = (Math.floor(i / SECTOR) + 1) * SECTOR; // records never cross a sector: skip padding
      continue;
    }
    if (i + len > data.length || len < 34) break;
    const nameLen = data[i + 32];
    const raw = data.toString('latin1', i + 33, i + 33 + nameLen);
    if (nameLen === 1 && (raw === '\u0000' || raw === '\u0001')) {
      i += len;
      continue; // "." and ".."
    }
    out.push({ name: raw.replace(/;\d+$/, '').toUpperCase(), lba: data.readUInt32LE(i + 2), size: data.readUInt32LE(i + 10), dir: (data[i + 25] & 2) !== 0 });
    i += len;
  }
  return out;
}

// "BOOT2 = cdrom0:\SLUS_209.46;1" → { kind: 'ps2', serial: 'SLUS-20946' }; "BOOT = cdrom:\..." → PS1
function parseSystemCnf(text) {
  const s = String(text);
  const m2 = s.match(/^\s*BOOT2\s*=\s*cdrom0?:\\?\\?([A-Z]{4})[_-](\d{3})\.(\d{2})/im);
  if (m2) return { kind: 'ps2', serial: `${m2[1].toUpperCase()}-${m2[2]}${m2[3]}` };
  if (/^\s*BOOT2\s*=/im.test(s)) return { kind: 'ps2', serial: null };
  const m1 = s.match(/^\s*BOOT\s*=\s*cdrom:\\?\\?([A-Z]{4})[_-](\d{3})\.(\d{2})/im);
  if (m1 || /^\s*BOOT\s*=/im.test(s)) return { kind: 'ps1', serial: m1 ? `${m1[1].toUpperCase()}-${m1[2]}${m1[3]}` : null };
  return { kind: 'unknown', serial: null };
}

function classifyRoot(entries) {
  const names = new Set(entries.map((e) => e.name));
  if (names.has('PS3_DISC.SFB')) return 'ps3';
  if (names.has('SYSTEM.CNF')) return 'system-cnf';
  return 'other';
}

// Readable title from a file name: "God of War II (USA).iso" → "God of War II (USA)"
function titleFromPath(p) {
  return String(p).split('/').pop().replace(/\.[A-Za-z0-9]+$/, '').replace(/[_]+/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

// A PS2 BIOS image: ROMDIR with RESET first, then ROMDIR, within the first 16 KB
function looksLikePs2Bios(head) {
  if (!head || head.length < 64) return false;
  const s = head.toString('latin1');
  const reset = s.indexOf('RESET\u0000');
  return reset >= 0 && s.indexOf('ROMDIR\u0000', reset) > reset && s.indexOf('ROMDIR\u0000', reset) - reset <= 32;
}

// ---------------------------------------------------------------- shell helpers

function shQuote(s) {
  return `'${String(s).replace(/'/g, `'\\''`)}'`;
}

// Paths that may be passed to the device shell: shared storage only, no control characters or "..".
function isSafeDevicePath(p) {
  const s = String(p || '');
  return /^\/(sdcard|storage)\//.test(s) && !/[\u0000-\u001f]/.test(s) && !/(^|\/)\.\.(\/|$)/.test(s) && s.length < 1024;
}

function fileUri(p) {
  return 'file://' + String(p).split('/').map((seg) => encodeURIComponent(seg)).join('/');
}

// The device-side scan: game discs (and compressed images) on shared storage and SD cards, plus BIOS candidates,
// including the two PS2 emulators' own folders. One line per file: "size|/path".
function scanCommand() {
  const exts = ['iso', 'xiso', 'pup', 'bin', 'img', 'mdf', 'nrg', 'chd', 'cso', 'zso', 'ciso', 'gz', 'isz'].map((e) => `-iname '*.${e}'`).join(' -o ');
  const shared = `for d in /sdcard/ /storage/????-????/; do [ -d "$d" ] && find "$d" -maxdepth 5 -type f \\( \\( \\( ${exts} \\) -size +4000 \\) -o -iname default.xex -o -iname PARAM.SFO \\) -exec stat -c '%s|%n' {} + 2>/dev/null; done`;
  const appDirs = `for d in /sdcard/Android/data/xyz.aethersx2.android/files /sdcard/Android/data/come.nanodata.armsx2/files; do [ -d "$d" ] && find "$d" -maxdepth 3 -type f -iname '*.bin' -exec stat -c '%s|%n' {} + 2>/dev/null; done`;
  return `${shared}; ${appDirs}; true`;
}

// Raw bytes of whole sectors: dd with the image's sector size
function ddCommand(path, sectorSize, skip, count) {
  return `dd if=${shQuote(path)} bs=${sectorSize} skip=${skip} count=${count} 2>/dev/null`;
}

// ------------------------------------------------------------------ XDVDFS (Xbox / Xbox 360)

const XDVDFS_MAGIC = 'MICROSOFT*XBOX*MEDIA';
// extract-xiso's order: XISO, XGD2, XGD3, XGD1
const XDVDFS_OFFSETS = [0, 0x0fd90000, 0x02080000, 0x18300000];

// Sector 32 of a game partition -> { rootSector, rootSize } or null
function parseXdvdfsVolume(sector) {
  if (!sector || sector.length < 0x800) return null;
  if (sector.toString('latin1', 0, 20) !== XDVDFS_MAGIC || sector.toString('latin1', 0x7ec, 0x800) !== XDVDFS_MAGIC) return null;
  return { rootSector: sector.readUInt32LE(0x14), rootSize: sector.readUInt32LE(0x18) };
}

// Directory table (a binary tree; offsets in 4-byte units) -> [{ name, sector, size, dir }]
function parseXdvdfsDirectory(data) {
  const out = [];
  const seen = new Set();
  const stack = [0];
  while (stack.length && out.length < 4096) {
    const off = stack.pop();
    if (seen.has(off) || off + 14 > data.length) continue;
    seen.add(off);
    const left = data.readUInt16LE(off);
    if (left === 0xffff) continue; // padding / empty directory
    const right = data.readUInt16LE(off + 2);
    const nameLen = data[off + 13];
    if (off + 14 + nameLen > data.length) continue;
    out.push({ name: data.toString('latin1', off + 14, off + 14 + nameLen), sector: data.readUInt32LE(off + 4), size: data.readUInt32LE(off + 8), dir: (data[off + 12] & 0x10) !== 0 });
    if (left) stack.push(left * 4);
    if (right) stack.push(right * 4);
  }
  return out;
}

function classifyXdvdfsRoot(entries) {
  const names = new Map(entries.map((e) => [e.name.toLowerCase(), e]));
  if (names.has('default.xex')) return { kind: 'x360', exe: names.get('default.xex') };
  if (names.has('default.xbe')) return { kind: 'xbox', exe: names.get('default.xbe') };
  return { kind: 'other', exe: null };
}

// Xbox title ID 0x4D530004 -> "MS-004"
function xboxTitleId(id) {
  const a = (id >>> 24) & 0xff;
  const b = (id >>> 16) & 0xff;
  if (a < 0x20 || a > 0x7e || b < 0x20 || b > 0x7e) return id.toString(16).toUpperCase().padStart(8, '0');
  return `${String.fromCharCode(a, b)}-${String(id & 0xffff).padStart(3, '0')}`;
}

// default.xbe header -> { titleId, title } (certificate: title ID at +8, UTF-16LE name at +12)
function parseXbe(buf) {
  if (!buf || buf.length < 0x120 || buf.toString('latin1', 0, 4) !== 'XBEH') return null;
  const base = buf.readUInt32LE(0x104);
  const certAddr = buf.readUInt32LE(0x118);
  const off = certAddr - base;
  if (off < 0 || off + 0x5c > buf.length) return { titleId: null, title: null, certOffset: off };
  const id = buf.readUInt32LE(off + 8);
  const title = buf.toString('utf16le', off + 12, off + 12 + 80).replace(/\u0000[\s\S]*$/, '').trim();
  return { titleId: xboxTitleId(id), title: title || null, certOffset: off };
}

// default.xex header (big-endian) -> { titleId } from the execution info optional header (key 0x00040006)
function parseXex(buf) {
  if (!buf || buf.length < 0x18 || buf.toString('latin1', 0, 4) !== 'XEX2') return null;
  const count = Math.min(buf.readUInt32BE(0x14), 64);
  for (let i = 0; i < count; i++) {
    const at = 0x18 + i * 8;
    if (at + 8 > buf.length) break;
    if (buf.readUInt32BE(at) === 0x00040006) {
      const off = buf.readUInt32BE(at + 4);
      if (off + 24 > buf.length) return { titleId: null, execOffset: off };
      return { titleId: buf.readUInt32BE(off + 12).toString(16).toUpperCase().padStart(8, '0') };
    }
  }
  return { titleId: null };
}

// ------------------------------------------------------------------ PS3: PARAM.SFO and PS3UPDAT.PUP

// PARAM.SFO -> { TITLE, TITLE_ID, CATEGORY, ... } (strings and integers), or null
function parseSfo(buf) {
  if (!buf || buf.length < 20 || buf.readUInt32LE(0) !== 0x46535000) return null; // "\0PSF"
  const keyTable = buf.readUInt32LE(8);
  const dataTable = buf.readUInt32LE(12);
  const count = Math.min(buf.readUInt32LE(16), 256);
  if (keyTable < 20 || keyTable > dataTable || dataTable > buf.length) return null;
  const out = {};
  for (let i = 0; i < count; i++) {
    const at = 20 + i * 16;
    if (at + 16 > keyTable) break;
    const keyOff = keyTable + buf.readUInt16LE(at);
    const fmt = buf.readUInt16LE(at + 2);
    const len = buf.readUInt32LE(at + 4);
    const dataOff = dataTable + buf.readUInt32LE(at + 12);
    const keyEnd = buf.indexOf(0, keyOff);
    if (keyOff >= dataTable || keyEnd < 0 || dataOff + len > buf.length) continue;
    const key = buf.toString('latin1', keyOff, keyEnd);
    if (fmt === 0x0404 && len >= 4) out[key] = buf.readUInt32LE(dataOff);
    else out[key] = buf.toString('utf8', dataOff, dataOff + len).replace(/\u0000[\s\S]*$/, '').trim();
  }
  return out;
}

// PS3 games: disc game (DG) or hard-disk game (HG); PS3_SYSTEM_VER is only in PS3 PARAM.SFO files
function isPs3Sfo(sfo) {
  return !!sfo && (sfo.CATEGORY === 'DG' || sfo.CATEGORY === 'HG') && typeof sfo.PS3_SYSTEM_VER === 'string' && !!sfo.TITLE_ID;
}

// Folder to hand to the emulator: the one that holds PS3_GAME (disc layout), or the SFO's own folder (HDD layout)
function ps3GameFolder(sfoPath) {
  const parts = String(sfoPath).split('/');
  parts.pop();
  if (parts.length && parts[parts.length - 1].toUpperCase() === 'PS3_GAME') parts.pop();
  return parts.join('/');
}

// PS3UPDAT.PUP header -> { entries: [{ id, offset, length }] } or null. Header: "SCEUF\0\0\0", then big-endian
// package version, image version, file count, header length, data length; 32-byte file entries from 0x30.
function parsePupHeader(buf) {
  if (!buf || buf.length < 0x30 || buf.toString('latin1', 0, 8) !== 'SCEUF\u0000\u0000\u0000') return null;
  const count = Math.min(Number(buf.readBigUInt64BE(0x18)), 64);
  const entries = [];
  for (let i = 0; i < count; i++) {
    const at = 0x30 + i * 0x20;
    if (at + 0x18 > buf.length) break;
    entries.push({ id: Number(buf.readBigUInt64BE(at)), offset: Number(buf.readBigUInt64BE(at + 8)), length: Number(buf.readBigUInt64BE(at + 16)) });
  }
  return { entries };
}

// Entry 0x100 is the version text ("4.93\n")
function pupVersionText(text) {
  const v = String(text || '').split('\n')[0].trim();
  return /^\d+\.\d+/.test(v) ? v : null;
}

const ALLOWED_ACTIONS = new Set(['android.intent.action.VIEW', 'android.intent.action.MAIN', 'aenu.intent.action.AX360E', 'aenu.intent.action.APS3E']);
// Only emulator apps TT Desk knows how to hand a game to can be started this way (kept in step with the launch
// recipes in src/renderer/js/gaming/consoles.js; a test checks that).
const EMULATOR_PACKAGES = new Set([
  'come.nanodata.armsx2', 'com.armsx2', 'com.armsx2.nightly', 'come.nanodata.armsx2.debug',
  'xyz.aethersx2.android', 'xyz.aethersx2.tturnip', 'xyz.aethersx2.cturnip',
  'aenu.ax360e', 'aenu.ax360e.free', 'xendroid.compose', 'com.rfandango.haku_x', 'com.izzy2lost.x1box',
  'com.armsx3', 'com.armsx3.play', 'aenu.aps3e', 'aenu.aps3e.premium',
]);

// "am start" for launching a game in an emulator. Throws on anything that does not validate.
// action: one of ALLOWED_ACTIONS, or null for none (XenDroid). mode: 'data' (file:// URI as the intent data),
// 'extra:<name>' (plain path in a string extra) or 'extrauri:<name>' (file:// URI in a string extra).
function buildLaunchCommand({ component, action, mode, path, displayId, clearTask }) {
  if (!/^[A-Za-z][\w]*(\.[\w]+)+\/[\w.$]+$/.test(String(component))) throw new Error('invalid component');
  if (!EMULATOR_PACKAGES.has(String(component).split('/')[0])) throw new Error('unknown emulator');
  if (action != null && !ALLOWED_ACTIONS.has(action)) throw new Error('invalid action');
  if (!isSafeDevicePath(path)) throw new Error('invalid path');
  const parts = ['am start'];
  if (clearTask) parts.push('--activity-clear-task --activity-clear-top');
  if (Number.isInteger(displayId) && displayId >= 0) parts.push(`--display ${displayId}`);
  parts.push(`-n ${shQuote(component)}`);
  if (action != null) parts.push(`-a ${action}`);
  const m = String(mode || '').match(/^(data|extra|extrauri)(?::([A-Za-z_]\w{0,40}))?$/);
  if (!m || (m[1] === 'data') !== !m[2]) throw new Error('invalid mode');
  if (m[1] === 'data') parts.push(`-d ${shQuote(fileUri(path))}`);
  else if (m[1] === 'extra') parts.push(`--es ${m[2]} ${shQuote(path)}`);
  else parts.push(`--es ${m[2]} ${shQuote(fileUri(path))}`);
  return parts.join(' ');
}

function launchFailed(output) {
  return /Error:|Exception|does not exist|Unable to resolve/i.test(String(output));
}

module.exports = {
  SECTOR, RAW_SECTOR, LAYOUTS, BIOS_SIZES, EMULATOR_PACKAGES, XDVDFS_OFFSETS, ALLOWED_ACTIONS,
  parseXdvdfsVolume, parseXdvdfsDirectory, classifyXdvdfsRoot, parseXbe, parseXex, xboxTitleId,
  parseSfo, isPs3Sfo, ps3GameFolder, parsePupHeader, pupVersionText,
  extOf, parseFindStat, classifyFile, detectLayout, userData, parsePvd, parseDirectory, parseSystemCnf, classifyRoot,
  titleFromPath, looksLikePs2Bios, shQuote, isSafeDevicePath, fileUri, scanCommand, ddCommand, buildLaunchCommand, launchFailed,
};
