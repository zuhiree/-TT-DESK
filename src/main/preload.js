'use strict';
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const INVOKE = new Set([
  'tools:detect', 'tools:download', 'tools:choose',
  'devices:list', 'device:info', 'device:foreground', 'device:battery', 'device:power', 'device:set-power', 'device:notifications', 'device:media', 'device:key',
  'device:tcpip', 'device:connect', 'device:pair', 'device:disconnect', 'device:open-url',
  'apps:list', 'apps:force-stop', 'apps:uninstall', 'apps:launch-main', 'apps:set-icon', 'apps:icon-data',
  'files:push', 'session:start', 'session:stop', 'native:open',
  'settings:get', 'settings:set', 'profiles:get', 'profiles:set', 'wallpaper:choose',
  'clipboard:read', 'clipboard:write', 'window:fullscreen', 'shell:external', 'app:info',
  'skins:catalog', 'skins:installed', 'skins:install', 'skins:install-file', 'skins:apply', 'skins:apply-wallpaper', 'skins:default',
  'skins:restore', 'skins:remove', 'skins:details', 'skins:active', 'skins:sources', 'skins:add-source', 'skins:remove-source',
  'skins:preview-start', 'skins:preview-end',
]);
const EVENTS = new Set(['session:event', 'apps:icon', 'tools:progress', 'window:fullscreen', 'app:update', 'skins:progress']);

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
