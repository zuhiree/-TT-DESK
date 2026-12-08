// Right-click menu for apps (desktop, drawer, taskbar)
import { state, emit } from '../store.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { dd } from '../bridge.js';
import { contextMenu, confirmDialog } from './toast.js';
import { openApp, forceStop, uninstall } from '../controller.js';

export async function togglePin(listName, pkg) {
  const list = [...(state.settings[listName] || [])];
  const i = list.indexOf(pkg);
  if (i >= 0) list.splice(i, 1);
  else list.push(pkg);
  state.settings = await dd.invoke('settings:set', { [listName]: list });
  emit('settings', state.settings);
}

export function appContextMenu(x, y, app) {
  const d = state.device || {};
  const inTaskbar = (state.settings.pinnedTaskbar || []).includes(app.pkg);
  const onDesktop = (state.settings.pinnedDesktop || []).includes(app.pkg);
  const inList = (state.settings.drawerPinned || []).includes(app.pkg);
  contextMenu(x, y, [
    d.canWindows ? { label: t('openWindow'), icon: icon('screen', 16), action: () => openApp(app.pkg, 'window') } : null,
    d.canWindows ? { label: t('restartWindow'), icon: icon('refresh', 16), action: () => openApp(app.pkg, 'restart') } : null,
    { label: t('openMain'), icon: icon('phone', 16), action: () => openApp(app.pkg, 'main') },
    state.tools && state.tools.scrcpy ? { label: t('openNative'), icon: icon('monitor', 16), action: () => openApp(app.pkg, 'native') } : null,
    { separator: true },
    { label: inTaskbar ? t('unpinTaskbar') : t('pinTaskbar'), icon: icon('pin', 16), action: () => togglePin('pinnedTaskbar', app.pkg) },
    { label: onDesktop ? t('removeDesktop') : t('addDesktop'), icon: icon('monitor', 16), action: () => togglePin('pinnedDesktop', app.pkg) },
    { label: inList ? t('unpinList') : t('pinList'), icon: icon('star', 16), action: () => togglePin('drawerPinned', app.pkg) },
    {
      label: t('setIcon'),
      icon: icon('pencil', 16),
      action: async () => {
        const url = await dd.invoke('apps:set-icon', app.pkg).catch(() => null);
        if (url) {
          app.icon = url;
          emit('app-icon', { pkg: app.pkg, url });
        }
      },
    },
    { separator: true },
    { label: t('forceStop'), icon: icon('power', 16), action: () => forceStop(app) },
    !app.system ? {
      label: t('uninstall'),
      icon: icon('trash', 16),
      danger: true,
      action: async () => {
        if (await confirmDialog(t('confirmUninstall', app.name), { okLabel: t('uninstall').replace('…', ''), danger: true })) uninstall(app);
      },
    } : null,
  ]);
}
