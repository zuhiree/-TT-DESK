// TT Desk Gaming A3b: virtual controller report (src/renderer/js/gaming/hidpad.js), checked against scrcpy 5.0.1's layout
import test from 'node:test';
import assert from 'node:assert';
import * as H from '../src/renderer/js/gaming/hidpad.js';
import * as G from '../src/renderer/js/gaming/gamepads.js';

const arr = (u8) => Array.from(u8);
function snap({ pressed = [], values = {}, axes = [0, 0, 0, 0] } = {}) {
  return G.snapshot({
    id: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)', index: 0, mapping: 'standard', connected: true,
    buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
    axes,
  });
}

test('descriptor is scrcpy\'s gamepad descriptor (Xbox 360 identity)', () => {
  // copied from scrcpy v5.0.1 app/src/hid/hid_gamepad.c SC_HID_GAMEPAD_REPORT_DESC
  const SCRCPY = [5, 1, 9, 5, 161, 1, 161, 0, 5, 1, 9, 48, 9, 49, 9, 51, 9, 52, 21, 0, 39, 255, 255, 0, 0, 117, 16, 149, 4, 129, 2, 5, 1, 9, 50, 9, 53, 21, 0, 38, 255, 127, 117, 16, 149, 2, 129, 2, 5, 9, 25, 1, 41, 16, 21, 0, 37, 1, 149, 16, 117, 1, 129, 2, 5, 1, 9, 57, 21, 1, 37, 8, 117, 4, 149, 1, 129, 66, 192, 192];
  assert.deepStrictEqual(arr(H.REPORT_DESC), SCRCPY);
  assert.deepStrictEqual([H.VENDOR_ID, H.PRODUCT_ID, H.NAME], [0x045e, 0x028e, 'Microsoft X-Box 360 Pad']);
});

test('neutral report: sticks centred at 0x8000, triggers and buttons 0, hat 0', () => {
  assert.deepStrictEqual(arr(H.neutralReport()), [0x00, 0x80, 0x00, 0x80, 0x00, 0x80, 0x00, 0x80, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepStrictEqual(arr(H.report(snap())), arr(H.neutralReport()));
});

test('sticks and triggers are scaled like scrcpy (little-endian)', () => {
  const r = H.report(snap({ axes: [-1, 1, 0.5, -0.5], values: { 6: 1, 7: 0.5 } }));
  const dv = new DataView(r.buffer);
  assert.strictEqual(dv.getUint16(0, true), 1); // -32767 + 0x8000
  assert.strictEqual(dv.getUint16(2, true), 65535); // 32767 + 0x8000
  assert.strictEqual(dv.getUint16(4, true), 16384 + 0x8000);
  assert.strictEqual(dv.getUint16(6, true), 0x8000 - 16383); // Math.round(-16383.5) = -16383
  assert.strictEqual(dv.getUint16(8, true), 32767);
  assert.strictEqual(dv.getUint16(10, true), 16384);
});

test('buttons use scrcpy\'s bits', () => {
  const bits = (pressed) => new DataView(H.report(snap({ pressed })).buffer).getUint16(12, true);
  assert.strictEqual(bits([0]), 0x0001); // A / ✕
  assert.strictEqual(bits([1]), 0x0002); // B / ○
  assert.strictEqual(bits([2]), 0x0008); // X / □
  assert.strictEqual(bits([3]), 0x0010); // Y / △
  assert.strictEqual(bits([4, 5]), 0x00c0); // shoulders
  assert.strictEqual(bits([8, 9]), 0x0c00); // back, start
  assert.strictEqual(bits([10, 11]), 0x6000); // stick presses
  assert.strictEqual(bits([16]), 0x1000); // guide
  assert.strictEqual(bits([6, 7]), 0); // triggers are axes, not buttons
});

test('D-pad becomes the hat switch (1 = up, clockwise, 8 = up-left)', () => {
  const hat = (pressed) => H.report(snap({ pressed }))[14];
  assert.deepStrictEqual([hat([12]), hat([12, 15]), hat([15]), hat([13, 15]), hat([13]), hat([13, 14]), hat([14]), hat([12, 14]), hat([])], [1, 2, 3, 4, 5, 6, 7, 8, 0]);
});

test('ids 3..10, then none', () => {
  const used = new Set();
  const ids = [];
  for (let i = 0; i < 9; i++) {
    const id = H.freeId(used);
    ids.push(id);
    if (id != null) used.add(id);
  }
  assert.deepStrictEqual(ids, [3, 4, 5, 6, 7, 8, 9, 10, null]);
  used.delete(5);
  assert.strictEqual(H.freeId(used), 5);
  assert.strictEqual(H.sameReport(H.neutralReport(), H.neutralReport()), true);
  assert.strictEqual(H.sameReport(H.neutralReport(), H.report(snap({ pressed: [0] }))), false);
});
