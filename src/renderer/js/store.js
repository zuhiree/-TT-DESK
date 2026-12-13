// Tiny shared state + event bus
const listeners = new Map();

export const state = {
  settings: {},
  profiles: {},
  tools: null,
  info: null, // app:info
  skinActive: null, // active skin + skin wallpaper from the main process (skins:active)
  skinTrial: null, // the skin being tried in a live preview (resolved theme), or null
  devices: [],
  serial: null,
  device: null, // device info of the selected device
  battery: null,
  apps: [],
  appsLoading: false,
  notifications: [],
  dismissed: new Set(),
  media: null,
  audioOn: false,
  screenOff: false,
  demo: false,
};

export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}

export function emit(event, payload) {
  const set = listeners.get(event);
  if (set) for (const fn of [...set]) {
    try {
      fn(payload);
    } catch (e) {
      console.error(event, e);
    }
  }
}

export function appByPkg(pkg) {
  return state.apps.find((a) => a.pkg === pkg) || null;
}
