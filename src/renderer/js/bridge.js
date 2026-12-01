// Access to the main process. Falls back to a built-in demo device when running outside Electron
// (or when the user picks "demo mode"), so the interface can be explored without a phone.
import { createMock } from './mock.js';

let real = window.dd || null;
let mock = null;
let useMock = !real;

export function isDemo() {
  return useMock;
}

export function enableDemo() {
  useMock = true;
}

function api() {
  if (useMock) {
    if (!mock) mock = createMock();
    return mock;
  }
  return real;
}

export const dd = {
  invoke: (channel, ...args) => api().invoke(channel, ...args),
  control: (id, bytes) => api().control(id, bytes),
  on: (channel, cb) => {
    // subscribe to both so switching to demo mode keeps working
    const offs = [];
    if (real) offs.push(real.on(channel, cb));
    if (!mock) mock = createMock();
    offs.push(mock.on(channel, cb));
    return () => offs.forEach((f) => f());
  },
  pathForFile: (file) => (real ? real.pathForFile(file) : ''),
  get platform() {
    return real ? real.platform : (navigator.platform.toLowerCase().includes('mac') ? 'darwin' : 'win32');
  },
};
