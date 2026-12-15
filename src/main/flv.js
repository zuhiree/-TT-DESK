'use strict';
// TT Desk Gaming T08a — a minimal FLV writer for H.264 video. scrcpy sends Annex-B access units with their own
// timestamps; wrapping them in FLV (AVCC NAL units + an AVCDecoderConfigurationRecord) lets ffmpeg relay them to an
// RTMP/RTMPS server unchanged (-c:v copy) with the phone's real timing.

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

function tag(type, timestampMs, data) {
  const ts = Math.max(0, Math.round(timestampMs)) >>> 0;
  const h = Buffer.alloc(11);
  h[0] = type;
  h.writeUIntBE(data.length, 1, 3);
  h.writeUIntBE(ts & 0xffffff, 4, 3);
  h[7] = (ts >>> 24) & 0xff;
  const prev = Buffer.alloc(4);
  prev.writeUInt32BE(11 + data.length, 0);
  return Buffer.concat([h, data, prev]);
}

class FlvH264Writer {
  constructor() {
    this.config = null; // { sps, pps, record }
  }

  // 'FLV', version 1, video only, header size 9, then PreviousTagSize0
  header() {
    return Buffer.from([0x46, 0x4c, 0x56, 0x01, 0x01, 0, 0, 0, 9, 0, 0, 0, 0]);
  }

  // From scrcpy's codec-config packet (SPS + PPS in Annex-B). Returns the sequence-header tag, or null if incomplete.
  setConfig(annexB, timestampMs = 0) {
    const nals = splitNals(annexB);
    const sps = nals.find((n) => nalType(n) === 7);
    const pps = nals.find((n) => nalType(n) === 8);
    if (!sps || !pps || sps.length < 4) return null;
    const record = avcConfigRecord(sps, pps);
    const changed = !this.config || !this.config.record.equals(record);
    this.config = { sps, pps, record, changed };
    return tag(9, timestampMs, Buffer.concat([Buffer.from([0x17, 0, 0, 0, 0]), record]));
  }

  // One access unit. Access-unit delimiters, SPS and PPS are left out (they travel in the sequence header).
  frame(annexB, timestampMs, key) {
    const nals = splitNals(annexB).filter((n) => ![7, 8, 9].includes(nalType(n)));
    if (!nals.length) return null;
    const parts = [Buffer.from([key ? 0x17 : 0x27, 1, 0, 0, 0])];
    for (const n of nals) {
      const len = Buffer.alloc(4);
      len.writeUInt32BE(n.length, 0);
      parts.push(len, n);
    }
    return tag(9, timestampMs, Buffer.concat(parts));
  }
}

module.exports = { FlvH264Writer, splitNals, avcConfigRecord, nalType };
