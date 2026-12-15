// scrcpy 5.0.1 wire protocol helpers (control messages, device messages, codec strings).
// Byte layouts follow scrcpy's own serialization tests (app/tests/test_control_msg_serialize.c).

export const SCRCPY_VERSION = '5.0.1';

export const MSG = {
  INJECT_KEYCODE: 0,
  INJECT_TEXT: 1,
  INJECT_TOUCH_EVENT: 2,
  INJECT_SCROLL_EVENT: 3,
  BACK_OR_SCREEN_ON: 4,
  EXPAND_NOTIFICATION_PANEL: 5,
  EXPAND_SETTINGS_PANEL: 6,
  COLLAPSE_PANELS: 7,
  GET_CLIPBOARD: 8,
  SET_CLIPBOARD: 9,
  SET_DISPLAY_POWER: 10,
  ROTATE_DEVICE: 11,
  UHID_CREATE: 12,
  UHID_INPUT: 13,
  UHID_DESTROY: 14,
  OPEN_HARD_KEYBOARD_SETTINGS: 15,
  START_APP: 16,
  RESET_VIDEO: 17,
  CAMERA_SET_TORCH: 18,
  CAMERA_ZOOM_IN: 19,
  CAMERA_ZOOM_OUT: 20,
  RESIZE_DISPLAY: 21,
  SCAN_FILE: 22,
};

export const ACTION = { DOWN: 0, UP: 1, MOVE: 2, HOVER_MOVE: 7 };
export const BUTTON = { PRIMARY: 1, SECONDARY: 2, TERTIARY: 4, BACK: 8, FORWARD: 16 };
export const META = {
  SHIFT_ON: 0x1, SHIFT_LEFT_ON: 0x40,
  ALT_ON: 0x2, ALT_LEFT_ON: 0x10,
  CTRL_ON: 0x1000, CTRL_LEFT_ON: 0x2000,
  META_ON: 0x10000, META_LEFT_ON: 0x20000,
  CAPS_LOCK_ON: 0x100000,
};

// Special pointer ids (u64 values -1, -2)
export const POINTER_ID_MOUSE = 0xffffffffffffffffn;
export const POINTER_ID_GENERIC_FINGER = 0xfffffffffffffffen;

const enc = new TextEncoder();

function u16FixedPoint(f) {
  // [0, 1] -> u16, 1.0 maps to 0xffff
  if (f >= 1) return 0xffff;
  if (f <= 0) return 0;
  return Math.min(0xffff, Math.floor(f * 0x10000));
}

function i16FixedPoint(f) {
  // [-1, 1] -> i16 ; 1.0 maps to 0x7fff, -1.0 to 0x8000
  if (f >= 1) return 0x7fff;
  if (f <= -1) return -0x8000;
  let v = Math.trunc(f * 0x8000);
  if (v > 0x7fff) v = 0x7fff;
  return v;
}

function writePosition(dv, off, x, y, w, h) {
  dv.setInt32(off, Math.round(x));
  dv.setInt32(off + 4, Math.round(y));
  dv.setUint16(off + 8, w);
  dv.setUint16(off + 10, h);
}

export function injectKeycode(action, keycode, repeat = 0, metaState = 0) {
  const buf = new Uint8Array(14);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.INJECT_KEYCODE);
  dv.setUint8(1, action);
  dv.setUint32(2, keycode >>> 0);
  dv.setUint32(6, repeat >>> 0);
  dv.setUint32(10, metaState >>> 0);
  return buf;
}

export function injectText(text) {
  let bytes = enc.encode(text);
  if (bytes.length > 300) bytes = bytes.slice(0, 300);
  const buf = new Uint8Array(5 + bytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.INJECT_TEXT);
  dv.setUint32(1, bytes.length);
  buf.set(bytes, 5);
  return buf;
}

export function injectTouch(action, pointerId, x, y, screenW, screenH, pressure = 1, actionButton = 0, buttons = 0) {
  const buf = new Uint8Array(32);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.INJECT_TOUCH_EVENT);
  dv.setUint8(1, action);
  dv.setBigUint64(2, BigInt.asUintN(64, BigInt(pointerId)));
  writePosition(dv, 10, x, y, screenW, screenH);
  dv.setUint16(22, u16FixedPoint(pressure));
  dv.setUint32(24, actionButton >>> 0);
  dv.setUint32(28, buttons >>> 0);
  return buf;
}

export function injectScroll(x, y, screenW, screenH, hscroll, vscroll, buttons = 0) {
  const buf = new Uint8Array(21);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.INJECT_SCROLL_EVENT);
  writePosition(dv, 1, x, y, screenW, screenH);
  // values are in [-16, 16], encoded as i16 fixed point of value/16
  const clamp = (v) => Math.max(-16, Math.min(16, v));
  dv.setInt16(13, i16FixedPoint(clamp(hscroll) / 16));
  dv.setInt16(15, i16FixedPoint(clamp(vscroll) / 16));
  dv.setUint32(17, buttons >>> 0);
  return buf;
}

export function backOrScreenOn(action) {
  return new Uint8Array([MSG.BACK_OR_SCREEN_ON, action]);
}

export function simple(type) {
  return new Uint8Array([type]);
}

export function getClipboard(copyKey = 0) {
  return new Uint8Array([MSG.GET_CLIPBOARD, copyKey]);
}

export function setClipboard(sequence, text, paste) {
  const bytes = enc.encode(text);
  const buf = new Uint8Array(14 + bytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.SET_CLIPBOARD);
  dv.setBigUint64(1, BigInt(sequence));
  dv.setUint8(9, paste ? 1 : 0);
  dv.setUint32(10, bytes.length);
  buf.set(bytes, 14);
  return buf;
}

export function setDisplayPower(on) {
  return new Uint8Array([MSG.SET_DISPLAY_POWER, on ? 1 : 0]);
}

export function startApp(name) {
  let bytes = enc.encode(name);
  if (bytes.length > 255) bytes = bytes.slice(0, 255);
  const buf = new Uint8Array(2 + bytes.length);
  buf[0] = MSG.START_APP;
  buf[1] = bytes.length;
  buf.set(bytes, 2);
  return buf;
}

// UHID: a virtual HID device on the device (scrcpy test_serialize_uhid_create / _input / _destroy)
export function uhidCreate(id, vendorId, productId, name, reportDesc) {
  let nameBytes = enc.encode(name || '');
  if (nameBytes.length > 127) nameBytes = nameBytes.slice(0, 127);
  const desc = reportDesc instanceof Uint8Array ? reportDesc : Uint8Array.from(reportDesc || []);
  const buf = new Uint8Array(8 + nameBytes.length + 2 + desc.length);
  const dv = new DataView(buf.buffer);
  buf[0] = MSG.UHID_CREATE;
  dv.setUint16(1, id);
  dv.setUint16(3, vendorId);
  dv.setUint16(5, productId);
  buf[7] = nameBytes.length;
  buf.set(nameBytes, 8);
  dv.setUint16(8 + nameBytes.length, desc.length);
  buf.set(desc, 10 + nameBytes.length);
  return buf;
}

export function uhidInput(id, data) {
  const d = data instanceof Uint8Array ? data : Uint8Array.from(data || []);
  const buf = new Uint8Array(5 + d.length);
  const dv = new DataView(buf.buffer);
  buf[0] = MSG.UHID_INPUT;
  dv.setUint16(1, id);
  dv.setUint16(3, d.length);
  buf.set(d, 5);
  return buf;
}

export function uhidDestroy(id) {
  const buf = new Uint8Array(3);
  buf[0] = MSG.UHID_DESTROY;
  new DataView(buf.buffer).setUint16(1, id);
  return buf;
}

export function resizeDisplay(width, height) {
  const buf = new Uint8Array(5);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.RESIZE_DISPLAY);
  dv.setUint16(1, width);
  dv.setUint16(3, height);
  return buf;
}

export function scanFile(path) {
  const bytes = enc.encode(path);
  const buf = new Uint8Array(5 + bytes.length);
  const dv = new DataView(buf.buffer);
  dv.setUint8(0, MSG.SCAN_FILE);
  dv.setUint32(1, bytes.length);
  buf.set(bytes, 5);
  return buf;
}

// ---------------------------------------------------------------------------
// Device messages (device -> computer, on the control socket)

export const DEVICE_MSG = { CLIPBOARD: 0, ACK_CLIPBOARD: 1, UHID_OUTPUT: 2 };

export class DeviceMessageParser {
  constructor() {
    this.buf = new Uint8Array(0);
    this.dec = new TextDecoder();
  }

  // Appends bytes and returns the list of complete messages
  push(chunk) {
    const merged = new Uint8Array(this.buf.length + chunk.length);
    merged.set(this.buf, 0);
    merged.set(chunk, this.buf.length);
    this.buf = merged;
    const out = [];
    for (;;) {
      const r = this.parseOne();
      if (!r) break;
      out.push(r.msg);
      this.buf = this.buf.slice(r.size);
    }
    return out;
  }

  parseOne() {
    const b = this.buf;
    if (b.length < 1) return null;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    switch (b[0]) {
      case DEVICE_MSG.CLIPBOARD: {
        if (b.length < 5) return null;
        const len = dv.getUint32(1);
        if (b.length < 5 + len) return null;
        return { size: 5 + len, msg: { type: 'clipboard', text: this.dec.decode(b.subarray(5, 5 + len)) } };
      }
      case DEVICE_MSG.ACK_CLIPBOARD: {
        if (b.length < 9) return null;
        return { size: 9, msg: { type: 'ack-clipboard', sequence: dv.getBigUint64(1) } };
      }
      case DEVICE_MSG.UHID_OUTPUT: {
        if (b.length < 5) return null;
        const size = dv.getUint16(3);
        if (b.length < 5 + size) return null;
        return { size: 5 + size, msg: { type: 'uhid-output', id: dv.getUint16(1) } };
      }
      default:
        // Unknown message: drop everything to resync (should not happen with the pinned server version)
        return { size: b.length, msg: { type: 'unknown', code: b[0] } };
    }
  }
}

// ---------------------------------------------------------------------------
// Codec strings for WebCodecs, derived from the config packet (Annex B)

function* nalUnits(data) {
  let i = 0;
  const n = data.length;
  const starts = [];
  while (i + 3 <= n) {
    if (data[i] === 0 && data[i + 1] === 0 && (data[i + 2] === 1 || (data[i + 2] === 0 && i + 3 < n && data[i + 3] === 1))) {
      const len = data[i + 2] === 1 ? 3 : 4;
      starts.push({ at: i, payload: i + len });
      i += len;
    } else {
      i++;
    }
  }
  for (let k = 0; k < starts.length; k++) {
    const end = k + 1 < starts.length ? starts[k + 1].at : n;
    yield data.subarray(starts[k].payload, end);
  }
}

const hex2 = (v) => v.toString(16).padStart(2, '0').toUpperCase();

export function h264CodecString(config) {
  for (const nal of nalUnits(config)) {
    if ((nal[0] & 0x1f) === 7 && nal.length >= 4) {
      return `avc1.${hex2(nal[1])}${hex2(nal[2])}${hex2(nal[3])}`;
    }
  }
  return 'avc1.42E01F'; // baseline fallback
}

function removeEmulationPrevention(nal) {
  const out = [];
  for (let i = 0; i < nal.length; i++) {
    if (i >= 2 && nal[i] === 3 && nal[i - 1] === 0 && nal[i - 2] === 0) continue;
    out.push(nal[i]);
  }
  return Uint8Array.from(out);
}

class BitReader {
  constructor(bytes) { this.b = bytes; this.pos = 0; }
  bits(n) {
    let v = 0;
    for (let i = 0; i < n; i++) {
      const byte = this.b[this.pos >> 3] ?? 0;
      v = v * 2 + ((byte >> (7 - (this.pos & 7))) & 1);
      this.pos++;
    }
    return v;
  }
}

export function h265CodecString(config) {
  for (const raw of nalUnits(config)) {
    const type = (raw[0] >> 1) & 0x3f;
    if (type !== 33) continue; // SPS
    const nal = removeEmulationPrevention(raw.subarray(2)); // skip 2-byte NAL header
    const r = new BitReader(nal);
    r.bits(4); // sps_video_parameter_set_id
    r.bits(3); // sps_max_sub_layers_minus1
    r.bits(1); // temporal_id_nesting
    const profileSpace = r.bits(2);
    const tier = r.bits(1);
    const profileIdc = r.bits(5);
    const compat = r.bits(32);
    const constraint = [];
    for (let i = 0; i < 6; i++) constraint.push(r.bits(8));
    const level = r.bits(8);
    // compatibility flags are written in reverse bit order
    let rev = 0;
    for (let i = 0; i < 32; i++) rev = rev * 2 + Math.floor(compat / 2 ** i) % 2;
    const spaceChar = ['', 'A', 'B', 'C'][profileSpace];
    while (constraint.length && constraint[constraint.length - 1] === 0) constraint.pop();
    const cons = constraint.map((c) => c.toString(16).toUpperCase()).join('.');
    return `hvc1.${spaceChar}${profileIdc}.${rev.toString(16).toUpperCase()}.${tier ? 'H' : 'L'}${level}${cons ? '.' + cons : ''}`;
  }
  return 'hvc1.1.6.L93.B0';
}
