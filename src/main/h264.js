'use strict';
// TT Desk Gaming T08 — H.264 helpers shared by the live relay: scrcpy sends Annex-B (start codes); containers want
// AVCC (4-byte lengths) and an AVCDecoderConfigurationRecord built from SPS/PPS.

// Split an Annex-B buffer into NAL units (without start codes)
function splitNals(buf) {
  const out = [];
  let i = 0;
  let start = -1;
  while (i + 3 <= buf.length) {
    if (buf[i] === 0 && buf[i + 1] === 0 && (buf[i + 2] === 1 || (buf[i + 2] === 0 && i + 3 < buf.length && buf[i + 3] === 1))) {
      const sc = buf[i + 2] === 1 ? 3 : 4;
      if (start >= 0) out.push(trimZeros(buf.subarray(start, i)));
      i += sc;
      start = i;
    } else i++;
  }
  if (start >= 0 && start < buf.length) out.push(buf.subarray(start));
  return out.filter((n) => n.length > 0);
}

function trimZeros(n) {
  let e = n.length;
  while (e > 0 && n[e - 1] === 0) e--;
  return n.subarray(0, e);
}

const nalType = (n) => n[0] & 0x1f;

function avcConfigRecord(sps, pps) {
  const b = Buffer.alloc(11 + sps.length + pps.length);
  b[0] = 1;
  b[1] = sps[1];
  b[2] = sps[2];
  b[3] = sps[3];
  b[4] = 0xff; // 4-byte NAL lengths
  b[5] = 0xe1; // one SPS
  b.writeUInt16BE(sps.length, 6);
  sps.copy(b, 8);
  b[8 + sps.length] = 1; // one PPS
  b.writeUInt16BE(pps.length, 9 + sps.length);
  pps.copy(b, 11 + sps.length);
  return b;
}

// { sps, pps, record } from a codec-config packet, or null
function parseConfig(annexB) {
  const nals = splitNals(annexB);
  const sps = nals.find((n) => nalType(n) === 7);
  const pps = nals.find((n) => nalType(n) === 8);
  if (!sps || !pps || sps.length < 4) return null;
  return { sps, pps, record: avcConfigRecord(sps, pps) };
}

// Annex-B access unit -> AVCC. Access-unit delimiters are dropped; SPS/PPS are dropped unless keepParams.
function toAvcc(annexB, keepParams = false) {
  const nals = splitNals(annexB).filter((n) => nalType(n) !== 9 && (keepParams || ![7, 8].includes(nalType(n))));
  if (!nals.length) return null;
  const parts = [];
  for (const n of nals) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(n.length, 0);
    parts.push(len, n);
  }
  return Buffer.concat(parts);
}

module.exports = { splitNals, nalType, avcConfigRecord, parseConfig, toAvcc };
