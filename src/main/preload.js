'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const INVOKE = new Set([
  'tools:detect', 'tools:download', 'tools:choose',
  'devices:list', 'device:info', 'device:foreground', 'device:battery', 'device:caps', 'device:notifications', 'device:media', 'device:key',
  'device:tcpip', 'device:connect', 'device:pair', 'device:disconnect', 'device:open-url',
  'apps:list', 'apps:force-stop', 'apps:uninstall', 'apps:launch-main', 'apps:set-icon',
  'files:push', 'session:start', 'session:stop', 'native:open', 'games:scan', 'emu:launch', 'device:uhid', 'drives:list', 'drives:scan', 'drives:forget', 'transfer:start', 'transfer:cancel', 'transfer:cleanup', 'transfer:list',
  'keys:status', 'keys:list', 'keys:save', 'keys:remove',
  'perf:read', 'live:tool', 'live:check', 'live:start', 'live:stop', 'live:status', 'live:log',
  'settings:get', 'settings:set', 'profiles:get', 'profiles:set', 'wallpaper:choose',
  'clipboard:read', 'clipboard:write', 'window:fullscreen', 'shell:external', 'app:info',
]);
const EVENTS = new Set(['session:event', 'apps:icon', 'tools:progress', 'window:fullscreen', 'app:update', 'transfer:event', 'live:event']);

contextBridge.exposeInMainWorld('dd', {
  async invoke(channel, ...args) {
    if (!INVOKE.has(channel)) throw new Error('blocked channel ' + channel);
    const r = await ipcRenderer.invoke(channel, ...args);
    if (!r.ok) throw new Error(r.error);
    return r.value;
  },
  control(id, bytes) {
    ipcRenderer.send('session:control', id, bytes);
  },
  on(channel, cb) {
    if (!EVENTS.has(channel)) throw new Error('blocked event ' + channel);
    const fn = (_e, payload) => cb(payload);
    ipcRenderer.on(channel, fn);
    return () => ipcRenderer.removeListener(channel, fn);
  },
  pathForFile(file) {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },
  platform: process.platform,
});
