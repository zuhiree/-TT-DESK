// TT Desk Gaming — the virtual game controller created on the Android device (A3b).
// Same HID device as scrcpy's own "--gamepad=uhid" mode (scrcpy 5.0.1, app/src/hid/hid_gamepad.c and
// app/src/uhid/gamepad_uhid.c, Apache-2.0): an Xbox 360-compatible pad, so Android maps its buttons with the
// key layout it already has for that controller. Pure data and functions only.

// Shown to Android as "Microsoft X-Box 360 Pad" (USB 045e:028e), like scrcpy does
export const VENDOR_ID = 0x045e;
export const PRODUCT_ID = 0x028e;
export const NAME = 'Microsoft X-Box 360 Pad';

// UHID ids used by scrcpy for gamepads: 3..10 (1 and 2 are its keyboard and mouse)
export const FIRST_ID = 3;
export const MAX_PADS = 8;

// HID report descriptor (byte-for-byte scrcpy's SC_HID_GAMEPAD_REPORT_DESC)
export const REPORT_DESC = Uint8Array.from([
  0x05, 0x01, 0x09, 0x05, // Usage Page (Generic Desktop), Usage (Gamepad)
  0xa1, 0x01, // Collection (Application)
  0xa1, 0x00, // Collection (Physical)
  0x05, 0x01, 0x09, 0x30, 0x09, 0x31, 0x09, 0x33, 0x09, 0x34, // X, Y (left stick), Rx, Ry (right stick)
  0x15, 0x00, 0x27, 0xff, 0xff, 0x00, 0x00, // Logical 0..65535
  0x75, 0x10, 0x95, 0x04, 0x81, 0x02, // 4 x 16 bits, Input (Data, Var, Abs)
  0x05, 0x01, 0x09, 0x32, 0x09, 0x35, // Z, Rz (L2, R2 triggers)
  0x15, 0x00, 0x26, 0xff, 0x7f, // Logical 0..32767
  0x75, 0x10, 0x95, 0x02, 0x81, 0x02, // 2 x 16 bits
  0x05, 0x09, 0x19, 0x01, 0x29, 0x10, // Buttons 1..16
  0x15, 0x00, 0x25, 0x01, 0x95, 0x10, 0x75, 0x01, 0x81, 0x02, // 16 x 1 bit
  0x05, 0x01, 0x09, 0x39, // Hat switch
  0x15, 0x01, 0x25, 0x08, 0x75, 0x04, 0x95, 0x01, 0x81, 0x42, // 1..8, 4 bits, Null state
  0xc0, // End Collection
  0xc0, // End Collection
]);

export const REPORT_SIZE = 15;

// W3C standard-layout button index -> bit in the 16-bit button field (scrcpy's mapping)
const BUTTON_BITS = {
  0: 0x0001, // south (A / ✕)
  1: 0x0002, // east (B / ○)
  2: 0x0008, // west (X / □)
  3: 0x0010, // north (Y / △)
  4: 0x0040, // left shoulder
  5: 0x0080, // right shoulder
  8: 0x0400, // back / select
  9: 0x0800, // start
  10: 0x2000, // left stick press
  11: 0x4000, // right stick press
  16: 0x1000, // guide / home
};

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, Number.isFinite(v) ? v : 0));
const pressed = (b) => !!b && (b.pressed || b.value >= 0.5);

// [-1, 1] -> [0, 65535] with 0 at 0x8000 (scrcpy: SDL's -32768..32767 + 0x8000)
export function axisValue(v) {
  return Math.round(clamp(v, -1, 1) * 32767) + 0x8000;
}

export function triggerValue(v) {
  return Math.round(clamp(v, 0, 1) * 32767);
}

// D-pad -> hat switch: 0 = centred, 1 = up, then clockwise to 8 = up-left
export function hatValue(up, down, left, right) {
  if (up) return left ? 8 : right ? 2 : 1;
  if (down) return left ? 6 : right ? 4 : 5;
  if (left) return 7;
  if (right) return 3;
  return 0;
}

// 15-byte input report from a standard-layout controller snapshot (gaming/gamepads.js snapshot())
export function report(snap) {
  const out = new Uint8Array(REPORT_SIZE);
  const dv = new DataView(out.buffer);
  const b = (snap && snap.buttons) || [];
  const a = (snap && snap.axes) || [];
  dv.setUint16(0, axisValue(a[0]), true);
  dv.setUint16(2, axisValue(a[1]), true);
  dv.setUint16(4, axisValue(a[2]), true);
  dv.setUint16(6, axisValue(a[3]), true);
  dv.setUint16(8, triggerValue(b[6] ? b[6].value : 0), true);
  dv.setUint16(10, triggerValue(b[7] ? b[7].value : 0), true);
  let bits = 0;
  for (const [i, bit] of Object.entries(BUTTON_BITS)) if (pressed(b[+i])) bits |= bit;
  dv.setUint16(12, bits, true);
  out[14] = hatValue(pressed(b[12]), pressed(b[13]), pressed(b[14]), pressed(b[15]));
  return out;
}

// Nothing pressed, sticks centred
export function neutralReport() {
  return report({ buttons: [], axes: [0, 0, 0, 0] });
}

// Lowest free UHID id, or null when all 8 are in use
export function freeId(used) {
  for (let id = FIRST_ID; id < FIRST_ID + MAX_PADS; id++) if (!used.has(id)) return id;
  return null;
}

export function sameReport(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}
