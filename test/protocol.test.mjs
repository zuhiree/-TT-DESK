// Byte-exact checks against scrcpy 5.0.1's own serialization tests (app/tests/test_control_msg_serialize.c)
import test from 'node:test';
import assert from 'node:assert';
import * as P from '../src/renderer/js/protocol.js';

const arr = (u8) => Array.from(u8);

test('inject keycode', () => {
  const b = P.injectKeycode(1, 66, 5, P.META.SHIFT_ON | P.META.SHIFT_LEFT_ON);
  assert.deepStrictEqual(arr(b), [0, 0x01, 0, 0, 0, 0x42, 0, 0, 0, 5, 0, 0, 0, 0x41]);
});

test('inject text', () => {
  const b = P.injectText('hello, world!');
  assert.deepStrictEqual(arr(b), [1, 0, 0, 0, 0x0d, ...Buffer.from('hello, world!')]);
  assert.strictEqual(P.injectText('a'.repeat(500)).length, 305);
});

test('inject touch event', () => {
  const b = P.injectTouch(0, 0x1234567887654321n, 100, 200, 1080, 1920, 1.0, 1, 1);
  assert.deepStrictEqual(arr(b), [
    2, 0x00,
    0x12, 0x34, 0x56, 0x78, 0x87, 0x65, 0x43, 0x21,
    0, 0, 0, 0x64, 0, 0, 0, 0xc8,
    0x04, 0x38, 0x07, 0x80,
    0xff, 0xff,
    0, 0, 0, 1,
    0, 0, 0, 1,
  ]);
  const mouse = P.injectTouch(0, P.POINTER_ID_MOUSE, 1, 1, 10, 10);
  assert.deepStrictEqual(arr(mouse.subarray(2, 10)), [0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]);
  const finger = P.injectTouch(0, 3, 1, 1, 10, 10, 0.5);
  assert.deepStrictEqual(arr(finger.subarray(2, 10)), [0, 0, 0, 0, 0, 0, 0, 3]);
  assert.deepStrictEqual(arr(finger.subarray(22, 24)), [0x80, 0x00]);
});

test('inject scroll event', () => {
  const b = P.injectScroll(260, 1026, 1080, 1920, 16, -16, 1);
  assert.deepStrictEqual(arr(b), [3, 0, 0, 1, 4, 0, 0, 4, 2, 0x04, 0x38, 0x07, 0x80, 0x7f, 0xff, 0x80, 0x00, 0, 0, 0, 1]);
});

test('set clipboard', () => {
  const b = P.setClipboard(0x0102030405060708n, 'hello, world!', true);
  assert.deepStrictEqual(arr(b), [9, 1, 2, 3, 4, 5, 6, 7, 8, 1, 0, 0, 0, 0x0d, ...Buffer.from('hello, world!')]);
});

test('misc messages', () => {
  assert.deepStrictEqual(arr(P.backOrScreenOn(1)), [4, 1]);
  assert.deepStrictEqual(arr(P.setDisplayPower(true)), [10, 1]);
  assert.deepStrictEqual(arr(P.getClipboard(2)), [8, 2]);
  assert.deepStrictEqual(arr(P.startApp('firefox')), [16, 7, ...Buffer.from('firefox')]);
  assert.deepStrictEqual(arr(P.resizeDisplay(1920, 1080)), [21, 1920 >> 8, 1920 & 0xff, 1080 >> 8, 1080 & 0xff]);
  assert.deepStrictEqual(arr(P.scanFile('/sdcard/Download')), [22, 0, 0, 0, 0x10, ...Buffer.from('/sdcard/Download')]);
  assert.deepStrictEqual(arr(P.simple(P.MSG.EXPAND_NOTIFICATION_PANEL)), [5]);
});

test('device message parser handles split chunks', () => {
  const p = new P.DeviceMessageParser();
  const msg = [0, 0, 0, 0, 3, ...Buffer.from('abc'), 1, 0, 0, 0, 0, 0, 0, 0, 9];
  assert.deepStrictEqual(p.push(Uint8Array.from(msg.slice(0, 4))), []);
  const r = p.push(Uint8Array.from(msg.slice(4)));
  assert.strictEqual(r.length, 2);
  assert.deepStrictEqual(r[0], { type: 'clipboard', text: 'abc' });
  assert.strictEqual(r[1].sequence, 9n);
});

test('codec strings', () => {
  const sps264 = Uint8Array.from([0, 0, 0, 1, 0x67, 0x64, 0x00, 0x28, 0xac, 0, 0, 0, 1, 0x68, 0xee]);
  assert.strictEqual(P.h264CodecString(sps264), 'avc1.640028');
  // HEVC SPS (Main profile, level 4.1 = 123), taken from a real encoder
  const sps265 = Uint8Array.from([0, 0, 0, 1, 0x42, 0x01, 0x01, 0x01, 0x60, 0x00, 0x00, 0x03, 0x00, 0x90, 0x00, 0x00, 0x03, 0x00, 0x00, 0x03, 0x00, 0x7b, 0xa0]);
  assert.strictEqual(P.h265CodecString(sps265), 'hvc1.1.6.L123.90');
});

// TT Desk Gaming A3b: UHID messages (scrcpy test_serialize_uhid_create / _input / _destroy)
test('uhid create', () => {
  const b = P.uhidCreate(42, 0x1234, 0x5678, 'ABC', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
  assert.deepStrictEqual(arr(b), [12, 0, 42, 0x12, 0x34, 0x56, 0x78, 3, 65, 66, 67, 0, 11, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
});

test('uhid input', () => {
  assert.deepStrictEqual(arr(P.uhidInput(42, Uint8Array.from([1, 2, 3, 4, 5]))), [13, 0, 42, 0, 5, 1, 2, 3, 4, 5]);
});

test('uhid destroy', () => {
  assert.deepStrictEqual(arr(P.uhidDestroy(42)), [14, 0, 42]);
});
