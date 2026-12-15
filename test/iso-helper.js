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

function buildIso(files, { volumeId = 'TEST_DISC', minSectors = 0 } = {}) {
  const S = 2048;
  const rootLba = 20;
  let next = 21;
  const placed = files.map((f) => {
    const data = Buffer.from(f.data, 'latin1');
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
  const recs = [dirRecord('\u0000', rootLba, S, true), dirRecord('\u0001', rootLba, S, true), ...placed.map((p) => dirRecord(`${p.name};1`, p.lba, p.data.length, false))];
  Buffer.concat(recs).copy(img, rootLba * S);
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

module.exports = { buildIso, toRaw, biosImage, dirRecord };
