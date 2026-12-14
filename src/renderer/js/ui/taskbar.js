// Taskbar: device controls, app launcher, pinned & running apps, audio, notifications, battery, clock.
import { state, on, emit, appByPkg } from '../store.js';
import { t, getLang } from '../i18n.js';
import { icon, appIconHtml, fallbackIcon, escapeHtml } from '../icons.js';
import { dd } from '../bridge.js';
import { toggleDrawer } from './drawer.js';
import { appContextMenu } from './appmenu.js';
import { contextMenu, toast } from './toast.js';
import * as C from '../controller.js';
import { supportButton } from './support.js';

let bar;
let notifPanel;
let devicePop;

export function initTaskbar(root, wm) {
  bar = root;
  bar.innerHTML = `
    <div class="tb-left">
      <button class="tb-btn tb-device" title="${t('switchDevice')}">${icon('phone', 18)}<span class="tb-device-name"></span></button>
      <div class="tb-group glass-chip">
        <button class="tb-btn" data-k="back" title="${t('back')}">${icon('back', 18)}</button>
        <button class="tb-btn" data-k="home" title="${t('home')}">${icon('home', 17)}</button>
        <button class="tb-btn" data-k="recents" title="${t('recents')}">${icon('recents', 16)}</button>
      </div>
      <div class="tb-group glass-chip">
        <button class="tb-btn tb-screen" title="${t('screenOff')}">${icon('power', 17)}</button>
        <button class="tb-btn" data-k="volDown" title="${t('volDown')}">${icon('volDown', 18)}</button>
        <button class="tb-btn" data-k="volUp" title="${t('volUp')}">${icon('volUp', 18)}</button>
      </div>
    </div>
    <div class="tb-center">
      <button class="tb-start" title="${t('apps')}">${icon('grid', 20)}</button>
      <button class="tb-start tb-gaming" title="${t('gamingCenter')}">${icon('gamepad', 22)}</button>
      <div class="tb-apps"></div>
    </div>
    <div class="tb-right">
      <button class="tb-btn glass-chip tb-audio" title="${t('audioOff')}">${icon('speakerOff', 18)}</button>
      <button class="tb-btn glass-chip tb-bell" title="${t('notifications')}">${icon('bell', 18)}<span class="badge"></span></button>
      <div class="tb-battery glass-chip" title=""><span class="bat-ico"></span><span class="bat-txt">--%</span></div>
      <button class="tb-btn glass-chip tb-settings" title="${t('settings')}">${icon('gear', 18)}</button>
      <div class="tb-clock glass-chip"><div class="tb-time"></div><div class="tb-date"></div></div>
      <button class="tb-btn glass-chip tb-fs" title="${t('fullscreen')}">${icon('expand', 17)}</button>
    </div>`;
  bar.querySelector('.tb-right').prepend(supportButton('chip'));
  bar.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => C.deviceKey(b.dataset.k)));
  bar.querySelector('.tb-screen').onclick = () => C.toggleScreen();
  bar.querySelector('.tb-start').onclick = () => toggleDrawer();
  bar.querySelector('.tb-gaming').onclick = () => import('./gaming.js').then((m) => m.openGamingCenter());
  bar.querySelector('.tb-audio').onclick = () => C.toggleAudio();
  bar.querySelector('.tb-bell').onclick = () => toggleNotifications();
  bar.querySelector('.tb-settings').onclick = () => import('./settings.js').then((m) => m.openSettings('general'));
  bar.querySelector('.tb-fs').onclick = () => dd.invoke('window:fullscreen').catch(() => {});
  bar.querySelector('.tb-device').onclick = (e) => toggleDevicePop(e.currentTarget);
  dd.on('window:fullscreen', (fs) => (bar.querySelector('.tb-fs').innerHTML = icon(fs ? 'shrink' : 'expand', 17)));

  setInterval(tickClock, 5000);
  tickClock();
  on('windows-changed', () => renderApps(wm));
  on('settings', () => renderApps(wm));
  on('apps', () => renderApps(wm));
  on('app-icon', () => renderApps(wm));
  on('battery', renderBattery);
  on('notifications', renderBadge);
  on('audio', (v) => {
    const b = bar.querySelector('.tb-audio');
    b.innerHTML = icon(v ? 'speaker' : 'speakerOff', 18);
    b.classList.toggle('on', v);
    b.title = v ? t('audioOn') : t('audioOff');
  });
  on('screen-power', (onState) => {
    const b = bar.querySelector('.tb-screen');
    b.classList.toggle('on', !onState);
    b.title = onState ? t('screenOff') : t('screenOn');
  });
  on('device-selected', (d) => {
    bar.querySelector('.tb-device-name').textContent = d.model || '';
    const ab = bar.querySelector('.tb-audio');
    ab.disabled = !d.canAudio;
    if (!d.canAudio) ab.title = t('audioUnsupported');
    renderApps(wm);
  });
}

function tickClock() {
  const d = new Date();
  const loc = getLang() === 'ar' ? 'ar' : undefined;
  bar.querySelector('.tb-time').textContent = d.toLocaleTimeString(loc, { hour: 'numeric', minute: '2-digit' });
  bar.querySelector('.tb-date').textContent = d.toLocaleDateString(loc, { weekday: 'short', month: 'numeric', day: 'numeric' });
}

function renderBattery(b) {
  const el = bar.querySelector('.tb-battery');
  if (!b || b.level == null) return;
  const lvl = Math.max(0, Math.min(100, b.level));
  const col = lvl <= 15 ? '#ff5d5d' : lvl <= 30 ? '#ffb547' : '#4ade80';
  el.querySelector('.bat-ico').innerHTML = `<svg width="26" height="14" viewBox="0 0 26 14"><rect x="0.8" y="0.8" width="21.4" height="12.4" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/><rect x="23" y="4.5" width="2.2" height="5" rx="1" fill="currentColor"/><rect x="2.6" y="2.6" width="${(17.8 * lvl) / 100}" height="8.8" rx="1.6" fill="${col}"/>${b.charging ? '<path d="M12.5 2.5L8.5 7.6h3l-1 3.9 4-5.1h-3z" fill="#fff" stroke="#123" stroke-width=".5"/>' : ''}</svg>`;
  el.querySelector('.bat-txt').textContent = `${lvl}%`;
  el.title = t('battery', lvl) + (b.charging ? ` · ${t('charging')}` : '');
}

function renderBadge(list) {
  const b = bar.querySelector('.tb-bell .badge');
  const n = list.filter((x) => !x.ongoing).length;
  b.textContent = n > 99 ? '99+' : n || '';
  b.style.display = n ? '' : 'none';
  if (notifPanel && notifPanel.classList.contains('open')) renderNotifications();
}

function renderApps(wm) {
  const host = bar.querySelector('.tb-apps');
  if (!state.serial) {
    host.innerHTML = '';
    return;
  }
  const pinned = (state.settings.pinnedTaskbar || []).filter((p) => appByPkg(p));
  const streamWins = wm.windows.filter((w) => !w.closed);
  const items = [];
  for (const pkg of pinned) items.push({ pkg, app: appByPkg(pkg), wins: streamWins.filter((w) => w.pkg === pkg) });
  for (const w of streamWins) {
    if (w.pkg && pinned.includes(w.pkg)) continue;
    items.push({ pkg: w.pkg, app: w.pkg ? appByPkg(w.pkg) : null, wins: [w] });
  }
  host.innerHTML = '';
  for (const it of items) {
    const b = document.createElement('button');
    const running = it.wins.length > 0;
    const focused = it.wins.some((w) => w === wm.focused && !w.minimized);
    b.className = `tb-app${running ? ' running' : ''}${focused ? ' focused' : ''}`;
    const title = it.app ? it.app.name : it.wins[0].title;
    b.title = title;
    b.innerHTML = `<div class="tb-app-ico">${it.app ? appIconHtml(it.app) : it.wins[0].iconHtml || fallbackIcon('__mirror__')}</div><i class="dot"></i>`;
    b.onclick = () => {
      if (!running) return C.openApp(it.pkg);
      const w = it.wins[0];
      if (w === wm.focused && !w.minimized) wm.minimize(w);
      else wm.focus(w);
    };
    b.oncontextmenu = (e) => {
      e.preventDefault();
      if (it.app) appContextMenu(e.clientX, e.clientY, it.app);
      else contextMenu(e.clientX, e.clientY, [{ label: t('close'), icon: icon('close', 16), action: () => it.wins.forEach((w) => wm.close(w)) }]);
    };
    host.appendChild(b);
  }
}

// ------------------------------------------------------------------ notifications panel
function timeAgo(ms) {
  if (!ms) return '';
  const s = Math.max(0, (Date.now() - ms) / 1000);
  const rtf = new Intl.RelativeTimeFormat(getLang(), { numeric: 'auto', style: 'short' });
  if (s < 60) return rtf.format(-Math.round(s), 'second');
  if (s < 3600) return rtf.format(-Math.round(s / 60), 'minute');
  if (s < 86400) return rtf.format(-Math.round(s / 3600), 'hour');
  return rtf.format(-Math.round(s / 86400), 'day');
}

export function toggleNotifications(force) {
  if (!notifPanel) {
    notifPanel = document.createElement('div');
    notifPanel.className = 'side-panel glass';
    document.getElementById('app').appendChild(notifPanel);
  }
  const open = force ?? !notifPanel.classList.contains('open');
  notifPanel.classList.toggle('open', open);
  if (open) {
    renderNotifications();
    C.pollNotifications();
  }
}

function renderNotifications() {
  const list = state.notifications;
  notifPanel.innerHTML = `
    <div class="sp-head"><h3>${t('notifications')}</h3>
      <button class="icon-btn" data-a="refresh" title="${t('refresh')}">${icon('refresh', 16)}</button>
      <button class="icon-btn" data-a="clear" title="${t('clearAll')}">${icon('trash', 16)}</button>
      <button class="icon-btn" data-a="close" title="${t('close')}">${icon('close', 16)}</button></div>
    <div class="sp-list">${list.length ? '' : `<div class="sp-empty">${icon('bell', 34)}<p>${t('noNotifications')}</p></div>`}</div>`;
  const host = notifPanel.querySelector('.sp-list');
  for (const n of list) {
    const app = appByPkg(n.pkg) || { pkg: n.pkg, name: n.pkg.split('.').pop() };
    const card = document.createElement('div');
    card.className = 'notif';
    card.innerHTML = `<div class="notif-ico">${appIconHtml(app)}</div>
      <div class="notif-body"><div class="notif-top"><span class="notif-app">${escapeHtml(app.name)}</span><span class="notif-time">${escapeHtml(timeAgo(n.when))}</span></div>
      <div class="notif-title">${escapeHtml(n.title)}</div><div class="notif-text">${escapeHtml(n.text)}</div></div>
      <button class="notif-x" title="${t('close')}">${icon('close', 14)}</button>`;
    card.onclick = (e) => {
      if (e.target.closest('.notif-x')) {
        state.dismissed.add(n.key + '|' + n.when);
        state.notifications = state.notifications.filter((x) => x !== n);
        emit('notifications', state.notifications);
        return;
      }
      toggleNotifications(false);
      C.openApp(n.pkg);
    };
    host.appendChild(card);
  }
  notifPanel.querySelector('[data-a=refresh]').onclick = () => C.pollNotifications();
  notifPanel.querySelector('[data-a=close]').onclick = () => toggleNotifications(false);
  notifPanel.querySelector('[data-a=clear]').onclick = () => {
    for (const n of state.notifications) state.dismissed.add(n.key + '|' + n.when);
    state.notifications = [];
    emit('notifications', []);
  };
}

// ------------------------------------------------------------------ device popup
function toggleDevicePop(anchor) {
  if (devicePop) {
    devicePop.remove();
    devicePop = null;
    return;
  }
  const d = state.device || {};
  const b = state.battery || {};
  const cur = state.devices.find((x) => x.serial === state.serial) || {};
  devicePop = document.createElement('div');
  devicePop.className = 'device-pop glass';
  devicePop.innerHTML = `
    <div class="dp-head">${icon(d.isTv ? 'monitor' : 'phone', 28)}<div><b>${escapeHtml((d.manufacturer || '') + ' ' + (d.model || ''))}</b>
      <span>Android ${escapeHtml(d.android || '?')} · ${escapeHtml(cur.transport === 'wifi' ? 'Wi-Fi' : 'USB')}${b.level != null ? ' · ' + b.level + '%' : ''}</span></div></div>
    <button class="dp-item" data-a="mirror">${icon('phone', 16)}<span>${t('phoneScreen')}</span></button>
    ${cur.transport === 'usb' ? `<button class="dp-item" data-a="wifi">${icon('wifi', 16)}<span>${t('toWifi')}</span></button>` : ''}
    <button class="dp-item" data-a="refresh">${icon('refresh', 16)}<span>${t('refresh')} · ${t('apps')}</span></button>
    <button class="dp-item" data-a="switch">${icon('usb', 16)}<span>${t('switchDevice')}</span></button>
    ${cur.transport === 'wifi' ? `<button class="dp-item danger" data-a="disconnect">${icon('unplug', 16)}<span>${t('disconnect')}</span></button>` : ''}`;
  document.getElementById('app').appendChild(devicePop);
  const r = anchor.getBoundingClientRect();
  devicePop.style.left = (getLang() === 'ar' ? Math.max(8, r.right - 280) : r.left) + 'px';
  devicePop.style.bottom = window.innerHeight - r.top + 10 + 'px';
  devicePop.querySelectorAll('[data-a]').forEach((btn) => (btn.onclick = async () => {
    const a = btn.dataset.a;
    devicePop.remove();
    devicePop = null;
    if (a === 'mirror') C.openMirror();
    else if (a === 'refresh') C.loadApps(true);
    else if (a === 'switch') emit('show-connect');
    else if (a === 'disconnect') {
      await dd.invoke('device:disconnect', state.serial).catch(() => {});
      C.deselectDevice();
      emit('show-connect');
    } else if (a === 'wifi') {
      try {
        const r2 = await dd.invoke('device:tcpip', state.serial);
        toast(t('toWifiDone', r2.serial), 'ok', 6000);
        await C.refreshDevices();
        await C.selectDevice(r2.serial);
      } catch (e) {
        toast(e.message, 'error');
      }
    }
  }));
  setTimeout(() => {
    const close = (e) => {
      if (devicePop && !devicePop.contains(e.target) && !anchor.contains(e.target)) {
        devicePop.remove();
        devicePop = null;
      }
      if (!devicePop) window.removeEventListener('pointerdown', close, true);
    };
    window.addEventListener('pointerdown', close, true);
  }, 0);
}
