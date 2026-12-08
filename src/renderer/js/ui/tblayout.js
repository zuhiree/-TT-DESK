// Taskbar layout: which item sits in which zone, in what order, and where the taskbar is.
// Pure functions (no DOM) so they can be tested; taskbar.js draws the result.
//
// Zones: start | center | end. On a vertical taskbar they run top → middle → bottom. In the Mac-style
// "dock" layout the center zone is the dock and start/end move to a thin bar at the top of the screen.
export const TB_ITEMS = ['device', 'nav', 'keys', 'start', 'apps', 'support', 'audio', 'bell', 'battery', 'settings', 'clock', 'fullscreen'];
// The app launcher and the open apps are always reachable
export const TB_LOCKED = ['start', 'apps'];
export const TB_ZONES = ['start', 'center', 'end'];
export const TB_POSITIONS = ['bottom', 'top', 'left', 'right'];
export const TB_DEFAULT = Object.freeze({
  start: ['device', 'nav', 'keys'],
  center: ['start', 'apps'],
  end: ['support', 'audio', 'bell', 'battery', 'settings', 'clock', 'fullscreen'],
  hidden: [],
});

function defaultZone(id) {
  return TB_ZONES.find((z) => TB_DEFAULT[z].includes(id)) || 'end';
}

// Every known item exactly once, in a zone or hidden; unknown ids are dropped, missing ones go back
// to their default zone, locked items are never hidden.
export function normalizeItems(cfg) {
  const src = cfg && typeof cfg === 'object' ? cfg : TB_DEFAULT;
  const seen = new Set();
  const out = { start: [], center: [], end: [], hidden: [] };
  for (const zone of [...TB_ZONES, 'hidden']) {
    const list = Array.isArray(src[zone]) ? src[zone] : [];
    for (const id of list) {
      if (!TB_ITEMS.includes(id) || seen.has(id)) continue;
      if (zone === 'hidden' && TB_LOCKED.includes(id)) continue;
      seen.add(id);
      out[zone].push(id);
    }
  }
  for (const id of TB_ITEMS) {
    if (seen.has(id)) continue;
    const z = defaultZone(id);
    const at = TB_DEFAULT[z].indexOf(id);
    // put it back next to a default neighbour when one is there, else at the end of its zone
    const after = TB_DEFAULT[z].slice(0, at).reverse().find((x) => out[z].includes(x));
    const before = TB_DEFAULT[z].slice(at + 1).find((x) => out[z].includes(x));
    if (after) out[z].splice(out[z].indexOf(after) + 1, 0, id);
    else if (before) out[z].splice(out[z].indexOf(before), 0, id);
    else out[z].push(id);
  }
  return out;
}

export function isDefault(cfg) {
  const n = normalizeItems(cfg);
  return [...TB_ZONES, 'hidden'].every((z) => n[z].join() === TB_DEFAULT[z].join());
}

// Moves an item to a zone at an index (index counted without the item itself)
export function moveItem(cfg, id, zone, index) {
  const n = normalizeItems(cfg);
  if (!TB_ITEMS.includes(id) || !TB_ZONES.includes(zone)) return n;
  for (const z of [...TB_ZONES, 'hidden']) n[z] = n[z].filter((x) => x !== id);
  const i = Math.max(0, Math.min(n[zone].length, Number.isInteger(index) ? index : n[zone].length));
  n[zone].splice(i, 0, id);
  return n;
}

export function hideItem(cfg, id) {
  const n = normalizeItems(cfg);
  if (TB_LOCKED.includes(id) || !TB_ITEMS.includes(id)) return n;
  for (const z of TB_ZONES) n[z] = n[z].filter((x) => x !== id);
  if (!n.hidden.includes(id)) n.hidden.push(id);
  return n;
}

export function showItem(cfg, id) {
  const n = normalizeItems(cfg);
  if (!n.hidden.includes(id)) return n;
  n.hidden = n.hidden.filter((x) => x !== id);
  n[defaultZone(id)].push(id);
  return n;
}

// The user's choice wins ("auto" follows the skin), then the skin's, then bottom
export function effectivePosition(userPos, skinPos) {
  if (TB_POSITIONS.includes(userPos)) return userPos;
  return TB_POSITIONS.includes(skinPos) ? skinPos : 'bottom';
}

// The Mac-style split (top bar + dock) only makes sense with the dock at the bottom
export function useDock(skinLayout, position) {
  return skinLayout === 'dock' && position === 'bottom';
}

// Where an item dragged to (x, y) lands: the zone under the pointer and the index among its items.
// zones: [{ zone, rect, items: [{ id, rect }] }], vertical: the taskbar runs top to bottom
export function dropTarget(zones, x, y, vertical, rtl = false) {
  let best = null;
  for (const z of zones) {
    const r = z.rect;
    const dx = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
    const dy = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0;
    const d = Math.hypot(dx, dy);
    if (!best || d < best.d) best = { d, z };
  }
  if (!best) return null;
  const { z } = best;
  let index = z.items.length;
  for (let i = 0; i < z.items.length; i++) {
    const r = z.items[i].rect;
    const mid = vertical ? r.top + r.height / 2 : r.left + r.width / 2;
    const p = vertical ? y : x;
    const before = vertical || !rtl ? p < mid : p > mid;
    if (before) {
      index = i;
      break;
    }
  }
  return { zone: z.zone, index };
}
