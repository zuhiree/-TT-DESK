'use strict';
// TT Desk Gaming T08b — a minimal live Matroska writer: one H.264 video track and one Opus audio track, written as a
// stream (unknown sizes) for ffmpeg's matroska demuxer. Blocks carry the phone's timestamps in milliseconds.
// Clusters start at each video keyframe (and at the latest every 20 s) so relative timestamps stay small.

function vintSize(n) {
  for (let len = 1; len <= 8; len++) {
    if (n < 2 ** (7 * len) - 1) {
      const b = Buffer.alloc(len);
      let v = n;
      for (let i = len - 1; i >= 0; i--) {
        b[i] = v % 256;
        v = Math.floor(v / 256);
      }
      b[0] |= 0x80 >> (len - 1);
      return b;
    }
  }
  throw new Error('size too large');
}

const UNKNOWN = Buffer.from([0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);

function idBytes(id) {
  const b = [];
  let v = id;
  while (v > 0) {
    b.unshift(v & 0xff);
    v = Math.floor(v / 256);
  }
  return Buffer.from(b);
}

function el(id, data) {
  const d = Buffer.isBuffer(data) ? data : Buffer.concat(data);
  return Buffer.concat([idBytes(id), vintSize(d.length), d]);
}

function uint(id, n) {
  const b = [];
  let v = n;
  do {
    b.unshift(v % 256);
    v = Math.floor(v / 256);
  } while (v > 0);
  return el(id, Buffer.from(b));
}

function float(id, x) {
  const b = Buffer.alloc(8);
  b.writeDoubleBE(x, 0);
  return el(id, b);
}

const str = (id, s) => el(id, Buffer.from(s, 'utf8'));

// The Opus identification header for 48 kHz stereo (used as the track's CodecPrivate)
function opusHead(channels = 2, preSkip = 312, rate = 48000) {
  const b = Buffer.alloc(19);
  b.write('OpusHead', 0, 'latin1');
  b[8] = 1;
  b[9] = channels;
  b.writeUInt16LE(preSkip, 10);
  b.writeUInt32LE(rate, 12);
  b.writeInt16LE(0, 16);
  b[18] = 0;
  return b;
}

// 20 ms of silence (CELT-only, fullband, one frame): fills gaps when the phone sends no sound
const OPUS_SILENCE = Buffer.from([0xf8, 0xff, 0xfe]);
const OPUS_FRAME_MS = 20;

class MkvWriter {
  /**
   * @param {object} o
   * @param {Buffer} o.avcRecord  AVCDecoderConfigurationRecord
   * @param {number} o.width
   * @param {number} o.height
   * @param {Buffer} [o.opusHead]
   */
  constructor({ avcRecord, width, height, opusHead: head = opusHead() }) {
    Object.assign(this, { avcRecord, width, height, head });
    this.clusterTs = null;
  }

  header() {
    const ebml = el(0x1a45dfa3, [uint(0x4286, 1), uint(0x42f7, 1), uint(0x42f2, 4), uint(0x42f3, 8), str(0x4282, 'matroska'), uint(0x4287, 4), uint(0x4285, 2)]);
    const info = el(0x1549a966, [uint(0x2ad7b1, 1000000), str(0x4d80, 'TT Desk'), str(0x5741, 'TT Desk')]);
    const video = el(0xae, [uint(0xd7, 1), uint(0x73c5, 1), uint(0x83, 1), str(0x86, 'V_MPEG4/ISO/AVC'), el(0x63a2, this.avcRecord),
      el(0xe0, [uint(0xb0, this.width || 16), uint(0xba, this.height || 16)])]);
    const audio = el(0xae, [uint(0xd7, 2), uint(0x73c5, 2), uint(0x83, 2), str(0x86, 'A_OPUS'), el(0x63a2, this.head),
      uint(0x56bb, 80000000), el(0xe1, [float(0xb5, 48000), uint(0x9f, this.head[9] || 2)])]);
    const tracks = el(0x1654ae6b, [video, audio]);
    return Buffer.concat([ebml, idBytes(0x18538067), UNKNOWN, info, tracks]);
  }

  cluster(ts) {
    this.clusterTs = ts;
    return Buffer.concat([idBytes(0x1f43b675), UNKNOWN, uint(0xe7, ts)]);
  }

  block(track, ts, key, data) {
    const out = [];
    const t = Math.max(0, Math.round(ts));
    if (this.clusterTs === null || (track === 1 && key) || t - this.clusterTs > 20000 || t - this.clusterTs < -30000) out.push(this.cluster(t));
    const head = Buffer.alloc(4);
    head[0] = 0x80 | track; // track number as a 1-byte vint
    head.writeInt16BE(t - this.clusterTs, 1);
    head[3] = key || track === 2 ? 0x80 : 0;
    out.push(el(0xa3, [head, data]));
    return Buffer.concat(out);
  }

  video(ts, key, avcc) {
    return this.block(1, ts, key, avcc);
  }

  audio(ts, opusPacket) {
    return this.block(2, ts, true, opusPacket);
  }
}

module.exports = { MkvWriter, opusHead, OPUS_SILENCE, OPUS_FRAME_MS, vintSize };
