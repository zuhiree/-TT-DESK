// TT Desk Gaming — game controllers connected to the computer (Gamepad API). Pure functions only: the
// Controller Center UI feeds it plain snapshots, so everything here can be unit-tested without hardware.

// Chromium names a controller in one of these ways:
//   "Xbox 360 Controller (XInput STANDARD GAMEPAD Vendor: 045e Product: 028e)"   (Windows / Linux)
//   "045e-028e-Xbox Wireless Controller"                                          (macOS)
//   "Wireless Controller (STANDARD GAMEPAD)"                                      (no IDs)
export function parseGamepadId(id) {
  const s = String(id || '').trim();
  let m = s.match(/^(.*?)\s*\((?:[^()]*?\s)?Vendor:\s*([0-9a-f]{4})\s+Product:\s*([0-9a-f]{4})\)\s*$/i);
  if (m) return { name: cleanName(m[1]), vendorId: m[2].toLowerCase(), productId: m[3].toLowerCase() };
  m = s.match(/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-(.+)$/i);
  if (m) return { name: cleanName(m[3]), vendorId: m[1].toLowerCase().padStart(4, '0'), productId: m[2].toLowerCase().padStart(4, '0') };
  return { name: cleanName(s.replace(/\s*\((?:XInput )?STANDARD GAMEPAD\)\s*$/i, '')), vendorId: null, productId: null };
}

function cleanName(n) {
  return String(n).replace(/\s*\((?:XInput )?STANDARD GAMEPAD\)\s*$/i, '').replace(/\s{2,}/g, ' ').trim() || 'Game controller';
}

// USB vendor IDs of common controller makers. layout = how the four face buttons are labelled.
export const VENDORS = Object.freeze({
  '045e': { brand: 'Microsoft (Xbox)', layout: 'xbox' },
  '054c': { brand: 'Sony (PlayStation)', layout: 'playstation' },
  '057e': { brand: 'Nintendo', layout: 'nintendo' },
  '046d': { brand: 'Logitech', layout: 'xbox' },
  '2dc8': { brand: '8BitDo', layout: 'generic' },
  '28de': { brand: 'Valve', layout: 'xbox' },
  '1532': { brand: 'Razer', layout: 'xbox' },
  '0f0d': { brand: 'HORI', layout: 'generic' },
  '20d6': { brand: 'PowerA', layout: 'xbox' },
  '0e6f': { brand: 'PDP', layout: 'xbox' },
  '18d1': { brand: 'Google', layout: 'xbox' },
  '1038': { brand: 'SteelSeries', layout: 'xbox' },
});

// Without a vendor ID, the name is the only hint
export function layoutOf({ vendorId, name }) {
  if (vendorId && VENDORS[vendorId]) return VENDORS[vendorId].layout;
  const n = String(name || '').toLowerCase();
  if (/xbox|xinput/.test(n)) return 'xbox';
  if (/dualsense|dualshock|playstation|ps[345]\b|wireless controller/.test(n)) return 'playstation';
  if (/nintendo|switch|joy-?con|pro controller/.test(n)) return 'nintendo';
  return 'generic';
}

export function brandOf(vendorId) {
  return vendorId && VENDORS[vendorId] ? VENDORS[vendorId].brand : null;
}

// The W3C "standard" gamepad layout: 17 buttons and 4 axes, in this order.
export const STANDARD_BUTTONS = Object.freeze([
  'south', 'east', 'west', 'north', 'lb', 'rb', 'lt', 'rt', 'select', 'start', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home',
]);
export const STANDARD_AXES = Object.freeze(['lx', 'ly', 'rx', 'ry']);

const LABELS = {
  xbox: { south: 'A', east: 'B', west: 'X', north: 'Y', lb: 'LB', rb: 'RB', lt: 'LT', rt: 'RT', select: 'View', start: 'Menu', ls: 'LS', rs: 'RS', home: 'Xbox' },
  playstation: { south: '✕', east: '○', west: '□', north: '△', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', select: 'Create', start: 'Options', ls: 'L3', rs: 'R3', home: 'PS' },
  // standard index 0 is the bottom button, which Nintendo labels B
  nintendo: { south: 'B', east: 'A', west: 'Y', north: 'X', lb: 'L', rb: 'R', lt: 'ZL', rt: 'ZR', select: '−', start: '+', ls: 'LS', rs: 'RS', home: 'Home' },
  generic: { south: 'A', east: 'B', west: 'X', north: 'Y', lb: 'L1', rb: 'R1', lt: 'L2', rt: 'R2', select: 'Select', start: 'Start', ls: 'L3', rs: 'R3', home: 'Home' },
};
const DPAD = { up: '↑', down: '↓', left: '←', right: '→' };

// Label for a button index. Non-standard controllers and extra buttons (e.g. the DualSense touchpad) get a number.
export function buttonLabel(layout, index, standard = true) {
  const id = standard ? STANDARD_BUTTONS[index] : null;
  if (!id) return `${index + 1}`;
  return DPAD[id] || (LABELS[layout] || LABELS.generic)[id];
}

export function buttonId(index, standard = true) {
  return (standard && STANDARD_BUTTONS[index]) || `b${index}`;
}

// Vibration the controller reports. Chromium lists effects (Chrome 126+); older builds only give a type.
export function rumbleSupport(actuator) {
  if (!actuator) return { dual: false, trigger: false };
  const effects = Array.isArray(actuator.effects) ? actuator.effects : actuator.type ? [actuator.type] : [];
  return { dual: effects.includes('dual-rumble'), trigger: effects.includes('trigger-rumble') };
}

// Plain, copyable picture of a Gamepad object
export function snapshot(gp) {
  if (!gp) return null;
  const parsed = parseGamepadId(gp.id);
  const standard = gp.mapping === 'standard';
  return {
    index: gp.index,
    id: String(gp.id || ''),
    connected: gp.connected !== false,
    name: parsed.name,
    vendorId: parsed.vendorId,
    productId: parsed.productId,
    brand: brandOf(parsed.vendorId),
    layout: layoutOf(parsed),
    standard,
    buttons: Array.from(gp.buttons || [], (b) => ({ pressed: !!(b && b.pressed), value: clamp01(b && typeof b.value === 'number' ? b.value : b && b.pressed ? 1 : 0) })),
    axes: Array.from(gp.axes || [], (a) => (Number.isFinite(a) ? Math.max(-1, Math.min(1, a)) : 0)),
    timestamp: gp.timestamp || 0,
    rumble: rumbleSupport(gp.vibrationActuator),
  };
}

function clamp01(v) {
  return Math.max(0, Math.min(1, Number.isFinite(v) ? v : 0));
}

// Stick position with a radial dead zone: inside it the stick counts as centred.
export function stick(x, y, deadzone = 0.12) {
  const mag = Math.min(1, Math.hypot(x || 0, y || 0));
  return { x: x || 0, y: y || 0, magnitude: mag, active: mag > deadzone };
}

// A stick that rests away from the centre may drift: only judged while nothing else is pressed.
export function restingOffCentre(snap, deadzone = 0.12) {
  if (!snap || !snap.standard || snap.buttons.some((b) => b.pressed)) return [];
  const out = [];
  if (stick(snap.axes[0], snap.axes[1]).magnitude > deadzone) out.push('left');
  if (stick(snap.axes[2], snap.axes[3]).magnitude > deadzone) out.push('right');
  return out;
}

// ------------------------------------------------------------------ button test

const DIRS = ['up', 'down', 'left', 'right'];

// Remembers which buttons were pressed and how far each stick moved, for one controller.
export function createTest(buttonCount, axisCount, standard = true) {
  return { buttonCount, axisCount, standard, buttons: new Set(), sticks: { left: new Set(), right: new Set() }, axes: new Set(), triggers: { lt: 0, rt: 0 } };
}

function stickDirs(x, y) {
  const out = [];
  if (y <= -0.85) out.push('up');
  if (y >= 0.85) out.push('down');
  if (x <= -0.85) out.push('left');
  if (x >= 0.85) out.push('right');
  return out;
}

export function recordTest(test, snap) {
  if (!test || !snap) return test;
  snap.buttons.forEach((b, i) => {
    if (b.pressed || b.value >= 0.5) test.buttons.add(i);
  });
  if (test.standard) {
    stickDirs(snap.axes[0] || 0, snap.axes[1] || 0).forEach((d) => test.sticks.left.add(d));
    stickDirs(snap.axes[2] || 0, snap.axes[3] || 0).forEach((d) => test.sticks.right.add(d));
    test.triggers.lt = Math.max(test.triggers.lt, (snap.buttons[6] || {}).value || 0);
    test.triggers.rt = Math.max(test.triggers.rt, (snap.buttons[7] || {}).value || 0);
  } else {
    snap.axes.forEach((a, i) => {
      if (Math.abs(a) >= 0.85) test.axes.add(i);
    });
  }
  return test;
}

export function testProgress(test) {
  if (!test) return null;
  const sticks = test.standard ? { left: test.sticks.left.size === 4, right: test.sticks.right.size === 4 } : null;
  const done = test.buttons.size >= test.buttonCount && (!test.standard || (sticks.left && sticks.right));
  return {
    buttonsTested: test.buttons.size,
    buttonCount: test.buttonCount,
    sticks,
    stickDirs: test.standard ? { left: DIRS.filter((d) => test.sticks.left.has(d)), right: DIRS.filter((d) => test.sticks.right.has(d)) } : null,
    axesMoved: test.standard ? null : test.axes.size,
    triggersFull: test.standard ? { lt: test.triggers.lt >= 0.95, rt: test.triggers.rt >= 0.95 } : null,
    done,
  };
}

// Connected controllers from navigator.getGamepads() (array with null holes in Chromium)
export function listGamepads(raw) {
  return Array.from(raw || []).filter((g) => g && g.connected !== false).map(snapshot);
}
