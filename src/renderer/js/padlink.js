// TT Desk Gaming A3b — sends the computer's game controllers to the Android device as real controllers.
// For each standard-layout controller, the window's scrcpy session creates a virtual HID gamepad on the device
// (UHID_CREATE, the same Xbox 360-compatible device as scrcpy's --gamepad=uhid) and TT Desk sends its state
// (UHID_INPUT) whenever it changes. One window holds the controllers at a time. On Android 15+ scrcpy ties
// the virtual controllers to that window's display; on older versions they act on the focused app.
import { state, emit } from './store.js';
import { dd } from './bridge.js';
import * as Proto from './protocol.js';
import * as G from './gaming/gamepads.js';
import * as H from './gaming/hidpad.js';

const link = {
  view: null, // StreamView that holds the controllers
  attachedAt: 0,
  slots: new Map(), // controller key -> { hidId, name, last }
  raf: 0,
};
// serial -> { supported: true|false|null, failed: bool }
const support = new Map();

const keyOf = (p) => `${p.index}|${p.id}`;

export function readPads() {
  try {
    return G.listGamepads(navigator.getGamepads ? navigator.getGamepads() : []);
  } catch {
    return [];
  }
}

export function attachedView() {
  return link.view && !link.view.closed ? link.view : null;
}

export function attachedFor(view) {
  return !!view && link.view === view && !view.closed;
}

// Seconds since the controllers were sent to this view (to tell a failed hand-over from a normal session end)
export function justAttached(view, ms = 3000) {
  return link.view === view && Date.now() - link.attachedAt < ms;
}

export function status() {
  const v = attachedView();
  return {
    view: v,
    windowName: v ? v.name : null,
    pads: v ? [...link.slots.values()].map((s) => ({ name: s.name, hidId: s.hidId })) : [],
  };
}

// ------------------------------------------------------------------ device support

export function supportOf(serial) {
  return support.get(serial) || { supported: null, failed: false };
}

export async function checkDevice(serial, force = false) {
  if (!serial) return { supported: null, failed: false };
  const cur = support.get(serial);
  if (cur && cur.supported !== null && !force) return cur;
  let supported = null;
  try {
    supported = (await dd.invoke('device:uhid', serial)).supported;
  } catch {
    supported = null;
  }
  // "Check again" (force) clears an earlier failed hand-over so the user can try once more
  const failed = !force && cur ? cur.failed : false;
  const next = { supported: failed ? false : supported, failed };
  support.set(serial, next);
  emit('padlink');
  return next;
}

// Called when a window's session ended right after the controllers were sent to it
export function markFailed(serial) {
  support.set(serial, { supported: false, failed: true });
  emit('padlink');
}

// ------------------------------------------------------------------ attach / detach

// Result: 'ok' | 'no-controller' | 'non-standard' | 'unsupported' | 'unknown' | 'not-ready'
export async function attach(view) {
  if (!view || view.closed) return 'not-ready';
  const pads = readPads();
  if (!pads.length) return 'no-controller';
  if (!pads.some((p) => p.standard)) return 'non-standard';
  if (!view.ready) return 'not-ready';
  const sup = await checkDevice(view.serial);
  if (sup.supported === false) return 'unsupported';
  if (sup.supported !== true) return 'unknown';
  if (link.view === view) return 'ok';
  detach();
  link.view = view;
  link.attachedAt = Date.now();
  link.slots.clear();
  frame();
  emit('padlink');
  return 'ok';
}

// Removes the virtual controllers from the device (unless the session is already gone)
export function detach({ sessionGone = false } = {}) {
  const view = link.view;
  if (!view) return;
  if (link.raf) cancelAnimationFrame(link.raf);
  link.raf = 0;
  if (!sessionGone && !view.closed) for (const s of link.slots.values()) view.send(Proto.uhidDestroy(s.hidId));
  link.view = null;
  link.slots.clear();
  emit('padlink');
}

// A window closed: its session takes the virtual controllers with it (scrcpy closes them on exit)
export function release(view) {
  if (link.view === view) detach({ sessionGone: true });
}

export async function toggle(view) {
  if (attachedFor(view)) {
    detach();
    return 'off';
  }
  return attach(view);
}

// ------------------------------------------------------------------ the loop

function frame() {
  link.raf = 0;
  const view = link.view;
  if (!view) return;
  if (view.closed) {
    detach({ sessionGone: true });
    return;
  }
  if (document.hidden) {
    // nothing is read while hidden; the visibilitychange handler released every button
    link.raf = requestAnimationFrame(frame);
    return;
  }
  const pads = readPads().filter((p) => p.standard);
  const seen = new Set();
  let changed = false;
  const used = new Set([...link.slots.values()].map((s) => s.hidId));
  for (const p of pads) {
    const key = keyOf(p);
    seen.add(key);
    let s = link.slots.get(key);
    if (!s) {
      const hidId = H.freeId(used);
      if (hidId == null) continue; // more than 8 controllers
      used.add(hidId);
      view.send(Proto.uhidCreate(hidId, H.VENDOR_ID, H.PRODUCT_ID, H.NAME, H.REPORT_DESC));
      s = { hidId, name: p.name, last: null };
      link.slots.set(key, s);
      changed = true;
    }
    const rep = H.report(p);
    if (!H.sameReport(rep, s.last)) {
      view.send(Proto.uhidInput(s.hidId, rep));
      s.last = rep;
    }
  }
  for (const [key, s] of link.slots) {
    if (!seen.has(key)) {
      view.send(Proto.uhidDestroy(s.hidId));
      link.slots.delete(key);
      changed = true;
    }
  }
  if (changed) emit('padlink');
  link.raf = requestAnimationFrame(frame);
}

// While TT Desk is hidden the browser stops reporting controllers: release everything on the device so no
// button stays held, and pick up again when visible.
document.addEventListener('visibilitychange', () => {
  const view = attachedView();
  if (!view) return;
  if (document.hidden) {
    const neutral = H.neutralReport();
    for (const s of link.slots.values()) {
      view.send(Proto.uhidInput(s.hidId, neutral));
      s.last = neutral;
    }
  } else if (!link.raf) {
    frame();
  }
});

// Controller plugged in or out on the computer: window buttons show or hide
window.addEventListener('gamepadconnected', () => emit('padlink'));
window.addEventListener('gamepaddisconnected', () => emit('padlink'));

export function hasControllers() {
  return readPads().length > 0;
}

export function deviceSupportKnown() {
  return state.serial ? supportOf(state.serial) : { supported: null, failed: false };
}
