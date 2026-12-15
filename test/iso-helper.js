'use strict';
// Builds tiny ISO 9660 images and PS2 BIOS-like files for the TT Desk Gaming tests (synthetic data only).
function dirRecord(name, lba, size, isDir) {
  const nameBuf = Buffer.from(name, 'latin1');
  let len = 33 + nameBuf.length;
  if (len % 2) len++;
  const r = Buffer.alloc(len);
  r[0] = len;
  r.writeUInt32LE(lba, 2);
  r.writeUInt32BE(lba, 6);
  r.writeUInt32LE(size, 10);
  r.writeUInt32BE(size, 14);
  r[25] = isDir ? 2 : 0;
  r.writeUInt16LE(1, 28);
  r[32] = nameBuf.length;
  nameBuf.copy(r, 33);
  return r;
}

// files: [{ name, data }]; a name like 'PS3_GAME/PARAM.SFO' puts the file in a sub-directory (one level)
function buildIso(files, { volumeId = 'TEST_DISC', minSectors = 0 } = {}) {
  const S = 2048;
  const rootLba = 20;
  let next = 21;
  const subdirs = [...new Set(files.filter((f) => f.name.includes('/')).map((f) => f.name.split('/')[0]))];
  const dirLba = new Map(subdirs.map((d) => [d, next++]));
  const placed = files.map((f) => {
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(f.data, 'latin1');
    const e = { name: f.name, lba: next, data };
    next += Math.max(1, Math.ceil(data.length / S));
    return e;
  });
  const total = Math.max(next, minSectors);
  const img = Buffer.alloc(total * S);
  const pvd = img.subarray(16 * S, 17 * S);
  pvd[0] = 1;
  pvd.write('CD001', 1, 'latin1');
  pvd[6] = 1;
  pvd.write(volumeId.padEnd(32, ' '), 40, 'latin1');
  pvd.writeUInt16LE(S, 128);
  pvd.writeUInt16BE(S, 130);
  dirRecord('\u0000', rootLba, S, true).copy(pvd, 156);
  const term = img.subarray(17 * S, 18 * S);
  term[0] = 255;
  term.write('CD001', 1, 'latin1');
  const top = placed.filter((p) => !p.name.includes('/'));
  const recs = [dirRecord('\u0000', rootLba, S, true), dirRecord('\u0001', rootLba, S, true),
    ...subdirs.map((d) => dirRecord(d, dirLba.get(d), S, true)), ...top.map((p) => dirRecord(`${p.name};1`, p.lba, p.data.length, false))];
  Buffer.concat(recs).copy(img, rootLba * S);
  for (const d of subdirs) {
    const inner = placed.filter((p) => p.name.startsWith(`${d}/`));
    Buffer.concat([dirRecord('\u0000', dirLba.get(d), S, true), dirRecord('\u0001', rootLba, S, true),
      ...inner.map((p) => dirRecord(`${p.name.split('/')[1]};1`, p.lba, p.data.length, false))]).copy(img, dirLba.get(d) * S);
  }
  for (const p of placed) p.data.copy(img, p.lba * S);
  return img;
}

// 2048-byte sectors → raw 2352-byte CD sectors (Mode 2 Form 1: data at offset 24)
function toRaw(img) {
  const out = Buffer.alloc((img.length / 2048) * 2352);
  for (let i = 0; i < img.length / 2048; i++) img.copy(out, i * 2352 + 24, i * 2048, (i + 1) * 2048);
  return out;
}

function biosImage(valid = true) {
  const b = Buffer.alloc(4194304);
  if (valid) {
    b.write('RESET\u0000\u0000\u0000\u0000\u0000', 0x2700, 'latin1');
    b.write('ROMDIR\u0000\u0000\u0000\u0000', 0x2710, 'latin1');
    b.write('EXTINFO\u0000\u0000\u0000', 0x2720, 'latin1');
  }
  return b;
}

// ---------------------------------------------------------------- Xbox / Xbox 360 (XDVDFS), synthetic

// default.xbe with a certificate (title ID + UTF-16 name)
function xbeImage(titleId = 0x4d530004, title = 'Test Game') {
  const b = Buffer.alloc(0x1000);
  b.write('XBEH', 0, 'latin1');
  b.writeUInt32LE(0x10000, 0x104); // base address
  b.writeUInt32LE(0x1000, 0x108); // size of headers
  b.writeUInt32LE(0x10000 + 0x200, 0x118); // certificate address
  b.writeUInt32LE(0x1d0, 0x200); // certificate size
  b.writeUInt32LE(titleId, 0x208);
  b.write(title, 0x20c, 'utf16le');
  return b;
}

// default.xex with an execution info header holding the title ID (big-endian)
function xexImage(titleId = 0x4d5307e6) {
  const b = Buffer.alloc(0x1000);
  b.write('XEX2', 0, 'latin1');
  b.writeUInt32BE(1, 0x14); // optional header count
  b.writeUInt32BE(0x00040006, 0x18); // execution info
  b.writeUInt32BE(0x100, 0x1c);
  b.writeUInt32BE(titleId, 0x100 + 12);
  return b;
}

// XDVDFS image: files in the root (a chain through the "right" pointers), game partition at partitionOffset
function buildXdvdfs(files, { partitionOffset = 0 } = {}) {
  const S = 2048;
  const rootSector = 0x108 >> 0; // where extract-xiso puts it
  let next = rootSector + 1;
  const placed = files.map((f) => {
    const data = Buffer.from(f.data);
    const e = { name: f.name, sector: next, data };
    next += Math.max(1, Math.ceil(data.length / S));
    return e;
  });
  const dir = Buffer.alloc(S, 0xff);
  let off = 0;
  placed.forEach((p, i) => {
    const len = 14 + p.name.length;
    const nextOff = off + Math.ceil(len / 4) * 4;
    dir.writeUInt16LE(0, off);
    dir.writeUInt16LE(i < placed.length - 1 ? nextOff / 4 : 0, off + 2);
    dir.writeUInt32LE(p.sector, off + 4);
    dir.writeUInt32LE(p.data.length, off + 8);
    dir[off + 12] = 0x20;
    dir[off + 13] = p.name.length;
    dir.write(p.name, off + 14, 'latin1');
    off = nextOff;
  });
  const img = Buffer.alloc(partitionOffset + next * S);
  const part = img.subarray(partitionOffset);
  const vol = part.subarray(32 * S, 33 * S);
  vol.write('MICROSOFT*XBOX*MEDIA', 0, 'latin1');
  vol.writeUInt32LE(rootSector, 0x14);
  vol.writeUInt32LE(S, 0x18);
  vol.write('MICROSOFT*XBOX*MEDIA', 0x7ec, 'latin1');
  dir.copy(part, rootSector * S);
  for (const p of placed) p.data.copy(part, p.sector * S);
  return img;
}

// ---------------------------------------------------------------- PS3, synthetic

// PARAM.SFO with string entries (and PS3_SYSTEM_VER, which PS3 files have)
function sfoImage(fields) {
  const entries = Object.entries(fields);
  const keys = Buffer.concat(entries.map(([k]) => Buffer.from(`${k}\u0000`, 'latin1')));
  const keyTablePadded = Buffer.concat([keys, Buffer.alloc((4 - (keys.length % 4)) % 4)]);
  const datas = entries.map(([, v]) => {
    const b = Buffer.from(`${v}\u0000`, 'utf8');
    const max = Math.ceil(b.length / 4) * 4;
    return Buffer.concat([b, Buffer.alloc(max - b.length)]);
  });
  const indexSize = entries.length * 16;
  const keyTable = 20 + indexSize;
  const dataTable = keyTable + keyTablePadded.length;
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46535000, 0);
  head.writeUInt32LE(0x101, 4);
  head.writeUInt32LE(keyTable, 8);
  head.writeUInt32LE(dataTable, 12);
  head.writeUInt32LE(entries.length, 16);
  const index = Buffer.alloc(indexSize);
  let keyOff = 0;
  let dataOff = 0;
  entries.forEach(([k, v], i) => {
    index.writeUInt16LE(keyOff, i * 16);
    index.writeUInt16LE(0x0204, i * 16 + 2);
    index.writeUInt32LE(Buffer.byteLength(`${v}\u0000`, 'utf8'), i * 16 + 4);
    index.writeUInt32LE(datas[i].length, i * 16 + 8);
    index.writeUInt32LE(dataOff, i * 16 + 12);
    keyOff += k.length + 1;
    dataOff += datas[i].length;
  });
  return Buffer.concat([head, index, keyTablePadded, ...datas]);
}

// PS3UPDAT.PUP-like file: SCEUF header, one entry 0x100 holding the version text
function pupImage(version = '4.93', size = 60 * 1024 * 1024) {
  const b = Buffer.alloc(size);
  b.write('SCEUF\u0000\u0000\u0000', 0, 'latin1');
  b.writeBigUInt64BE(1n, 0x08);
  b.writeBigUInt64BE(1n, 0x18); // file count
  b.writeBigUInt64BE(0x100n, 0x30); // entry id
  b.writeBigUInt64BE(0x1000n, 0x38); // data offset
  b.writeBigUInt64BE(BigInt(version.length + 1), 0x40);
  b.write(`${version}\n`, 0x1000, 'latin1');
  return b;
}

module.exports = { buildIso, toRaw, biosImage, dirRecord, xbeImage, xexImage, buildXdvdfs, sfoImage, pupImage };
