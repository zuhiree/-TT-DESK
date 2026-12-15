// TT Desk Gaming: controllers connected to the computer (src/renderer/js/gaming/gamepads.js)
import test from 'node:test';
import assert from 'node:assert';
import * as G from '../src/renderer/js/gaming/gamepads.js';

// A fake Gamepad object as Chromium would return it
function pad({ id = 'Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)', index = 0, mapping = 'standard', buttons = 17, axes = 4, pressed = [], values = {}, axisValues = [], actuator = { type: 'dual-rumble', effects: ['dual-rumble', 'trigger-rumble'] } } = {}) {
  return {
    id, index, mapping, connected: true, timestamp: 1234,
    buttons: Array.from({ length: buttons }, (_, i) => ({ pressed: pressed.includes(i), value: values[i] ?? (pressed.includes(i) ? 1 : 0) })),
    axes: Array.from({ length: axes }, (_, i) => axisValues[i] ?? 0),
    vibrationActuator: actuator,
  };
}

test('controller names and USB IDs from Windows/Linux, macOS and ID-less strings', () => {
  assert.deepStrictEqual(G.parseGamepadId('Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)'), { name: 'Xbox 360 Controller', vendorId: '045e', productId: '028e' });
  assert.deepStrictEqual(G.parseGamepadId('Microsoft X-Box 360 pad (STANDARD GAMEPAD Vendor: 045e Product: 028e)'), { name: 'Microsoft X-Box 360 pad', vendorId: '045e', productId: '028e' });
  assert.deepStrictEqual(G.parseGamepadId('Wireless Controller (Vendor: 054c Product: 09cc)'), { name: 'Wireless Controller', vendorId: '054c', productId: '09cc' });
  assert.deepStrictEqual(G.parseGamepadId('54c-ce6-DualSense Wireless Controller'), { name: 'DualSense Wireless Controller', vendorId: '054c', productId: '0ce6' });
  assert.deepStrictEqual(G.parseGamepadId('Pro Controller (STANDARD GAMEPAD)'), { name: 'Pro Controller', vendorId: null, productId: null });
  assert.deepStrictEqual(G.parseGamepadId(''), { name: 'Game controller', vendorId: null, productId: null });
});

test('layout and maker from the vendor ID, else from the name', () => {
  assert.strictEqual(G.layoutOf({ vendorId: '054c' }), 'playstation');
  assert.strictEqual(G.layoutOf({ vendorId: '057e' }), 'nintendo');
  assert.strictEqual(G.layoutOf({ vendorId: null, name: 'DualSense Wireless Controller' }), 'playstation');
  assert.strictEqual(G.layoutOf({ vendorId: null, name: 'Xbox Wireless Controller' }), 'xbox');
  assert.strictEqual(G.layoutOf({ vendorId: 'ffff', name: 'USB Gamepad' }), 'generic');
  assert.strictEqual(G.brandOf('045e'), 'Microsoft (Xbox)');
  assert.strictEqual(G.brandOf('abcd'), null);
});

test('button labels follow the controller family; extra and non-standard buttons are numbered', () => {
  assert.deepStrictEqual([0, 1, 2, 3].map((i) => G.buttonLabel('xbox', i)), ['A', 'B', 'X', 'Y']);
  assert.deepStrictEqual([0, 1, 2, 3, 6, 9, 16].map((i) => G.buttonLabel('playstation', i)), ['✕', '○', '□', '△', 'L2', 'Options', 'PS']);
  assert.deepStrictEqual([0, 1].map((i) => G.buttonLabel('nintendo', i)), ['B', 'A']);
  assert.strictEqual(G.buttonLabel('xbox', 12), '↑');
  assert.strictEqual(G.buttonLabel('playstation', 17), '18'); // DualSense touchpad press in Chromium
  assert.strictEqual(G.buttonLabel('xbox', 0, false), '1');
  assert.strictEqual(G.buttonId(4), 'lb');
  assert.strictEqual(G.buttonId(4, false), 'b4');
});

test('vibration support from effects (newer Chromium) or type (older)', () => {
  assert.deepStrictEqual(G.rumbleSupport({ effects: ['dual-rumble', 'trigger-rumble'] }), { dual: true, trigger: true });
  assert.deepStrictEqual(G.rumbleSupport({ type: 'dual-rumble' }), { dual: true, trigger: false });
  assert.deepStrictEqual(G.rumbleSupport({ effects: [] }), { dual: false, trigger: false });
  assert.deepStrictEqual(G.rumbleSupport(null), { dual: false, trigger: false });
});

test('snapshot and list: nulls skipped, values clamped, maker filled in', () => {
  const list = G.listGamepads([null, pad({ index: 1, pressed: [0], values: { 7: 1.4 }, axisValues: [0.5, -2] }), null, null]);
  assert.strictEqual(list.length, 1);
  const s = list[0];
  assert.strictEqual(s.index, 1);
  assert.strictEqual(s.brand, 'Microsoft (Xbox)');
  assert.strictEqual(s.layout, 'xbox');
  assert.strictEqual(s.standard, true);
  assert.strictEqual(s.buttons[0].pressed, true);
  assert.strictEqual(s.buttons[7].value, 1);
  assert.deepStrictEqual(s.axes, [0.5, -1, 0, 0]);
  assert.deepStrictEqual(s.rumble, { dual: true, trigger: true });
  assert.strictEqual(G.listGamepads([{ ...pad(), connected: false }]).length, 0);
});

test('stick dead zone and resting drift', () => {
  assert.strictEqual(G.stick(0.05, 0.05).active, false);
  assert.strictEqual(G.stick(0.3, 0).active, true);
  assert.deepStrictEqual(G.restingOffCentre(G.snapshot(pad({ axisValues: [0.2, 0, 0, 0.01] }))), ['left']);
  assert.deepStrictEqual(G.restingOffCentre(G.snapshot(pad({ axisValues: [0.2, 0, 0, 0], pressed: [0] }))), []); // being used
  assert.deepStrictEqual(G.restingOffCentre(G.snapshot(pad({ mapping: '', axisValues: [0.9] }))), []); // unknown layout
});

test('button test: every button, both triggers and four directions of each stick', () => {
  const t = G.createTest(17, 4, true);
  for (let i = 0; i < 17; i++) G.recordTest(t, G.snapshot(pad({ pressed: [i] })));
  let p = G.testProgress(t);
  assert.strictEqual(p.buttonsTested, 17);
  assert.strictEqual(p.done, false); // sticks not moved yet
  for (const [x, y] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) G.recordTest(t, G.snapshot(pad({ axisValues: [x, y, x, y] })));
  G.recordTest(t, G.snapshot(pad({ values: { 6: 1, 7: 0.97 } })));
  p = G.testProgress(t);
  assert.deepStrictEqual(p.stickDirs, { left: ['up', 'down', 'left', 'right'], right: ['up', 'down', 'left', 'right'] });
  assert.deepStrictEqual(p.triggersFull, { lt: true, rt: true });
  assert.strictEqual(p.done, true);
});

test('button test on a non-standard controller counts raw axes', () => {
  const t = G.createTest(12, 6, false);
  G.recordTest(t, G.snapshot(pad({ mapping: '', buttons: 12, axes: 6, pressed: [3], axisValues: [0, 0, 0.9, 0, 0, -1] })));
  const p = G.testProgress(t);
  assert.strictEqual(p.buttonsTested, 1);
  assert.strictEqual(p.axesMoved, 2);
  assert.strictEqual(p.sticks, null);
});
